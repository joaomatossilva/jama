import { mkdirSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import sharp from "sharp";

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);
const DEFAULT_DATABASE_PATH = path.join(process.cwd(), "data", "metadata.sqlite");
const DEFAULT_DERIVATIVE_ROOT = path.join(process.cwd(), "data", "derivatives");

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
      updated_at TEXT NOT NULL,
      PRIMARY KEY (source_path, kind)
    );
  `);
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
        INSERT INTO derivatives(source_path, kind, derivative_path, source_mtime_ms, mime_type, width, height, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(source_path, kind) DO UPDATE SET
          derivative_path = excluded.derivative_path,
          source_mtime_ms = excluded.source_mtime_ms,
          mime_type = excluded.mime_type,
          width = excluded.width,
          height = excluded.height,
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
      new Date().toISOString()
    );

    return {
      kind: options.kind,
      sourcePath,
      derivativePath,
      contentType: "image/jpeg",
      buffer: derivativeBuffer
    };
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
