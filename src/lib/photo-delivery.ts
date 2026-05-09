import { mkdirSync } from "node:fs";
import { readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import sharp from "sharp";

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);
const DEFAULT_DATABASE_PATH = path.join(process.cwd(), "data", "metadata.sqlite");
const DEFAULT_DERIVATIVE_ROOT = path.join(process.cwd(), "data", "derivatives");
const DEFAULT_DERIVATIVE_MAX_WORKERS = 2;
const DEFAULT_DERIVATIVE_MAX_QUEUE = 32;
const DEFAULT_DERIVATIVE_CACHE_MAX_BYTES = 512 * 1024 * 1024;
const MAX_DERIVATIVE_MAX_WORKERS = 16;
const MAX_DERIVATIVE_MAX_QUEUE = 1024;
const MAX_DERIVATIVE_CACHE_MAX_BYTES = 1024 * 1024 * 1024 * 1024;
const inFlightDerivativeWork = new Map<string, Promise<PhotoDerivativePayload>>();
const derivativeWorkQueue: Array<() => void> = [];
let activeDerivativeWorkers = 0;

export type PhotoDerivativeKind = "thumbnail" | "display";

export type PhotoDeliveryOptions = {
  mediaRoot: string;
  sourcePath: string;
  databasePath?: string;
  derivativeRoot?: string;
};

export type PhotoDerivativeOptions = PhotoDeliveryOptions & {
  kind: PhotoDerivativeKind;
};

export type PhotoPayload = {
  contentType: "image/jpeg";
  buffer: Buffer;
  sourcePath: string;
};

export type PhotoDerivativePayload = PhotoPayload & {
  derivativePath: string;
  kind: PhotoDerivativeKind;
};

function readPositiveIntegerEnv(envName: string, fallback: number, maxValue: number): number {
  const raw = process.env[envName]?.trim();
  if (!raw) {
    return fallback;
  }

  const value = Number(raw);
  if (!Number.isFinite(value) || value < 1) {
    return fallback;
  }

  return Math.min(Math.trunc(value), maxValue);
}

function derivativeMaxWorkers(): number {
  return readPositiveIntegerEnv("JAMA_DERIVATIVE_MAX_WORKERS", DEFAULT_DERIVATIVE_MAX_WORKERS, MAX_DERIVATIVE_MAX_WORKERS);
}

function derivativeMaxQueue(): number {
  return readPositiveIntegerEnv("JAMA_DERIVATIVE_MAX_QUEUE", DEFAULT_DERIVATIVE_MAX_QUEUE, MAX_DERIVATIVE_MAX_QUEUE);
}

function derivativeCacheMaxBytes(): number {
  return readPositiveIntegerEnv(
    "JAMA_DERIVATIVE_CACHE_MAX_BYTES",
    DEFAULT_DERIVATIVE_CACHE_MAX_BYTES,
    MAX_DERIVATIVE_CACHE_MAX_BYTES
  );
}

function pumpDerivativeWorkQueue(): void {
  const maxWorkers = derivativeMaxWorkers();
  while (activeDerivativeWorkers < maxWorkers && derivativeWorkQueue.length > 0) {
    const next = derivativeWorkQueue.shift();
    if (!next) {
      break;
    }
    next();
  }
}

function runBoundedDerivativeWork<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const runTask = () => {
      activeDerivativeWorkers += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeDerivativeWorkers -= 1;
          pumpDerivativeWorkQueue();
        });
    };

    if (activeDerivativeWorkers < derivativeMaxWorkers()) {
      runTask();
      return;
    }

    if (derivativeWorkQueue.length >= derivativeMaxQueue()) {
      reject(new Error("Derivative generation backpressure active: queue is full."));
      return;
    }

    derivativeWorkQueue.push(runTask);
  });
}

function isStorageUnavailableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "EACCES" || error.code === "EPERM")
  );
}

function ensurePhotoPath(mediaRoot: string, sourcePath: string): string {
  const resolvedRoot = path.resolve(mediaRoot);
  const resolvedSource = path.resolve(sourcePath);
  const relative = path.relative(resolvedRoot, resolvedSource);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Source path is outside MEDIA_ROOT: ${resolvedSource}`);
  }

  const extension = path.extname(resolvedSource).toLowerCase();
  if (!PHOTO_EXTENSIONS.has(extension)) {
    throw new Error(`Unsupported photo format: ${extension || resolvedSource}`);
  }

  return resolvedSource;
}

function ensureDerivativeTable(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS derivatives (
      source_path TEXT NOT NULL,
      kind TEXT NOT NULL,
      derivative_path TEXT NOT NULL,
      source_mtime_ms INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      byte_size INTEGER NOT NULL DEFAULT 0,
      last_accessed_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (source_path, kind)
    );
  `);

  const columns = db.prepare("PRAGMA table_info(derivatives)").all();
  const hasByteSize = columns.some((column) => String(column.name) === "byte_size");
  if (!hasByteSize) {
    db.exec("ALTER TABLE derivatives ADD COLUMN byte_size INTEGER NOT NULL DEFAULT 0;");
  }
  const hasLastAccessedAt = columns.some((column) => String(column.name) === "last_accessed_at");
  if (!hasLastAccessedAt) {
    db.exec("ALTER TABLE derivatives ADD COLUMN last_accessed_at TEXT NOT NULL DEFAULT '';");
  }
}

function derivativeWidth(kind: PhotoDerivativeKind): number {
  return kind === "thumbnail" ? 320 : 1600;
}

function derivativeTargetPath(derivativeRoot: string, sourcePath: string, sourceMtimeMs: number, kind: PhotoDerivativeKind): string {
  const hash = createHash("sha256")
    .update(`${sourcePath}:${sourceMtimeMs}:${kind}`)
    .digest("hex");
  return path.join(derivativeRoot, kind, `${hash}.jpg`);
}

function touchDerivativeAccess(db: DatabaseSync, sourcePath: string, kind: PhotoDerivativeKind): void {
  db.prepare("UPDATE derivatives SET last_accessed_at = ? WHERE source_path = ? AND kind = ?").run(
    new Date().toISOString(),
    sourcePath,
    kind
  );
}

async function enforceDerivativeCacheLimit(db: DatabaseSync, maxBytes: number): Promise<void> {
  if (maxBytes < 1) {
    return;
  }

  const totalRow = db.prepare("SELECT COALESCE(SUM(byte_size), 0) AS total_bytes FROM derivatives").get();
  let totalBytes = Number(totalRow?.total_bytes ?? 0);
  if (totalBytes <= maxBytes) {
    return;
  }

  const lruRows = db
    .prepare(
      `
        SELECT source_path, kind, derivative_path, byte_size
        FROM derivatives
        ORDER BY last_accessed_at ASC, updated_at ASC
      `
    )
    .all();
  for (const row of lruRows) {
    if (totalBytes <= maxBytes) {
      break;
    }

    const derivativePath = String(row.derivative_path);
    const byteSize = Number(row.byte_size ?? 0);
    await rm(derivativePath, { force: true });
    db.prepare("DELETE FROM derivatives WHERE source_path = ? AND kind = ?").run(String(row.source_path), String(row.kind));
    totalBytes = Math.max(0, totalBytes - Math.max(0, byteSize));
  }
}

export async function getPhotoDerivative(options: PhotoDerivativeOptions): Promise<PhotoDerivativePayload> {
  const sourcePath = ensurePhotoPath(options.mediaRoot, options.sourcePath);
  const databasePath = options.databasePath ?? DEFAULT_DATABASE_PATH;
  const derivativeRoot = options.derivativeRoot ?? DEFAULT_DERIVATIVE_ROOT;

  mkdirSync(path.dirname(databasePath), { recursive: true });

  const db = new DatabaseSync(databasePath);
  ensureDerivativeTable(db);

  try {
    const row = db
      .prepare("SELECT derivative_path, source_mtime_ms FROM derivatives WHERE source_path = ? AND kind = ? LIMIT 1")
      .get(sourcePath, options.kind);

    let sourceMtimeMs: number;
    try {
      const sourceStats = await stat(sourcePath);
      sourceMtimeMs = Math.trunc(sourceStats.mtimeMs);
    } catch (error) {
      if (isStorageUnavailableError(error) && row) {
        const cachedPath = String(row.derivative_path);
        try {
          const cachedBuffer = await readFile(cachedPath);
          touchDerivativeAccess(db, sourcePath, options.kind);
          return {
            kind: options.kind,
            sourcePath,
            derivativePath: cachedPath,
            contentType: "image/jpeg",
            buffer: cachedBuffer
          };
        } catch {
          throw new Error("Media root unavailable and derivative is not cached.");
        }
      }
      if (isStorageUnavailableError(error)) {
        throw new Error("Media root unavailable and derivative is not cached.");
      }
      throw error;
    }

    const derivativePath = derivativeTargetPath(derivativeRoot, sourcePath, sourceMtimeMs, options.kind);
    mkdirSync(path.dirname(derivativePath), { recursive: true });

    if (row && String(row.derivative_path) === derivativePath && Number(row.source_mtime_ms) === sourceMtimeMs) {
      try {
        const existingBuffer = await readFile(derivativePath);
        touchDerivativeAccess(db, sourcePath, options.kind);
        return {
          kind: options.kind,
          sourcePath,
          derivativePath,
          contentType: "image/jpeg",
          buffer: existingBuffer
        };
      } catch {
        // Regenerate derivative when metadata exists but file is missing.
      }
    }

    const workKey = `${sourcePath}:${sourceMtimeMs}:${options.kind}`;
    const existingWork = inFlightDerivativeWork.get(workKey);
    if (existingWork) {
      return await existingWork;
    }

    const workPromise = runBoundedDerivativeWork(async () => {
      const width = derivativeWidth(options.kind);
      const derivativeBuffer = await sharp(sourcePath)
        .rotate()
        .resize({ width, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: options.kind === "thumbnail" ? 75 : 85 })
        .toBuffer();
      await writeFile(derivativePath, derivativeBuffer);

      const metadata = await sharp(derivativeBuffer).metadata();
      db.prepare(
        `
          INSERT INTO derivatives(
            source_path,
            kind,
            derivative_path,
            source_mtime_ms,
            mime_type,
            width,
            height,
            byte_size,
            last_accessed_at,
            updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(source_path, kind) DO UPDATE SET
            derivative_path = excluded.derivative_path,
            source_mtime_ms = excluded.source_mtime_ms,
            mime_type = excluded.mime_type,
            width = excluded.width,
            height = excluded.height,
            byte_size = excluded.byte_size,
            last_accessed_at = excluded.last_accessed_at,
            updated_at = excluded.updated_at
        `
      ).run(
        sourcePath,
        options.kind,
        derivativePath,
        sourceMtimeMs,
        "image/jpeg",
        metadata.width ?? 0,
        metadata.height ?? 0,
        derivativeBuffer.length,
        new Date().toISOString(),
        new Date().toISOString()
      );
      await enforceDerivativeCacheLimit(db, derivativeCacheMaxBytes());

      return {
        kind: options.kind,
        sourcePath,
        derivativePath,
        contentType: "image/jpeg" as const,
        buffer: derivativeBuffer
      };
    });
    inFlightDerivativeWork.set(workKey, workPromise);
    try {
      return await workPromise;
    } finally {
      if (inFlightDerivativeWork.get(workKey) === workPromise) {
        inFlightDerivativeWork.delete(workKey);
      }
    }
  } finally {
    db.close();
  }
}

export async function getOriginalPhoto(options: PhotoDeliveryOptions): Promise<PhotoPayload> {
  const sourcePath = ensurePhotoPath(options.mediaRoot, options.sourcePath);
  let buffer: Buffer;
  try {
    buffer = await readFile(sourcePath);
  } catch (error) {
    if (isStorageUnavailableError(error)) {
      throw new Error("Original photo unavailable in degraded read-only mode.");
    }
    throw error;
  }
  return {
    sourcePath,
    contentType: "image/jpeg",
    buffer
  };
}
