import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";

const SUPPORTED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".avif",
  ".mp4",
  ".mov",
  ".m4v",
  ".webm",
  ".mkv"
]);

export type RootFolderEntry = {
  name: string;
  path: string;
};

export type RootMediaEntry = {
  name: string;
  path: string;
  isPreviewable: boolean;
};

export type RootEntries = {
  folders: RootFolderEntry[];
  media: RootMediaEntry[];
  nextCursor: string | null;
  mode: "normal" | "degraded-read-only";
};

const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "metadata.sqlite");

type BrowseFolderOptions = {
  mediaRoot: string;
  folderPath?: string;
  databasePath?: string;
  cursor?: string;
  pageSize?: number;
  refresh?: boolean;
};

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const refreshInFlight = new Set<string>();

function initDb(databasePath: string): DatabaseSync {
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS folders (
      path TEXT PRIMARY KEY,
      parent_path TEXT,
      name TEXT NOT NULL,
      is_scanned INTEGER NOT NULL DEFAULT 0,
      is_missing INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS media (
      path TEXT PRIMARY KEY,
      parent_path TEXT NOT NULL,
      name TEXT NOT NULL,
      extension TEXT NOT NULL,
      is_supported INTEGER NOT NULL,
      modified_ms INTEGER NOT NULL DEFAULT 0,
      is_missing INTEGER NOT NULL DEFAULT 0
    );
  `);

  const folderColumns = db.prepare("PRAGMA table_info(folders)").all();
  const hasFolderMissing = folderColumns.some((column) => String(column.name) === "is_missing");
  if (!hasFolderMissing) {
    db.exec("ALTER TABLE folders ADD COLUMN is_missing INTEGER NOT NULL DEFAULT 0;");
  }

  const mediaColumns = db.prepare("PRAGMA table_info(media)").all();
  const hasModifiedMs = mediaColumns.some((column) => String(column.name) === "modified_ms");
  if (!hasModifiedMs) {
    db.exec("ALTER TABLE media ADD COLUMN modified_ms INTEGER NOT NULL DEFAULT 0;");
  }
  const hasMediaMissing = mediaColumns.some((column) => String(column.name) === "is_missing");
  if (!hasMediaMissing) {
    db.exec("ALTER TABLE media ADD COLUMN is_missing INTEGER NOT NULL DEFAULT 0;");
  }

  return db;
}

function resolveTargetFolder(mediaRoot: string, folderPath: string): string {
  const root = path.resolve(mediaRoot);
  const target = path.resolve(folderPath);
  const relative = path.relative(root, target);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Folder path is outside MEDIA_ROOT: ${target}`);
  }

  return target;
}

function upsertFolder(
  db: DatabaseSync,
  targetPath: string,
  parentPath: string | null,
  isScanned: 0 | 1,
  isMissing: 0 | 1
): void {
  const name = path.basename(targetPath) || targetPath;
  db.prepare(
    `
      INSERT INTO folders(path, parent_path, name, is_scanned, is_missing)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET
        parent_path = excluded.parent_path,
        name = excluded.name,
        is_scanned = CASE
          WHEN excluded.is_scanned = 1 THEN 1
          ELSE folders.is_scanned
        END,
        is_missing = excluded.is_missing
    `
  ).run(targetPath, parentPath, name, isScanned, isMissing);
}

function toCursor(modifiedMs: number, mediaPath: string): string {
  return Buffer.from(JSON.stringify({ modifiedMs, mediaPath }), "utf8").toString("base64url");
}

function parseCursor(cursor: string): { modifiedMs: number; mediaPath: string } {
  const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
    modifiedMs?: number;
    mediaPath?: string;
  };

  if (typeof decoded.modifiedMs !== "number" || typeof decoded.mediaPath !== "string") {
    throw new Error(`Invalid cursor: ${cursor}`);
  }

  return {
    modifiedMs: decoded.modifiedMs,
    mediaPath: decoded.mediaPath
  };
}

function normalizePageSize(pageSize?: number): number {
  if (!pageSize || !Number.isFinite(pageSize)) {
    return DEFAULT_PAGE_SIZE;
  }

  const normalized = Math.trunc(pageSize);
  if (normalized < 1) {
    return 1;
  }

  if (normalized > MAX_PAGE_SIZE) {
    return MAX_PAGE_SIZE;
  }

  return normalized;
}

function isStorageUnavailableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "EACCES" || error.code === "EPERM")
  );
}

function readCachedEntries(
  db: DatabaseSync,
  targetFolder: string,
  options: BrowseFolderOptions,
  mode: "normal" | "degraded-read-only"
): RootEntries {
  const folderRows = db
    .prepare("SELECT name, path FROM folders WHERE parent_path = ? AND is_missing = 0 ORDER BY name COLLATE NOCASE ASC")
    .all(targetFolder);
  const folderEntries = folderRows.map((row) => ({
    name: String(row.name),
    path: String(row.path)
  }));

  const pageSize = normalizePageSize(options.pageSize);
  const cursor = options.cursor ? parseCursor(options.cursor) : null;
  const mediaQuery = cursor
    ? `
      SELECT name, path, is_supported, modified_ms
      FROM media
      WHERE parent_path = ?
        AND is_missing = 0
        AND (modified_ms < ? OR (modified_ms = ? AND path < ?))
      ORDER BY modified_ms DESC, path DESC
      LIMIT ?
    `
    : `
      SELECT name, path, is_supported, modified_ms
      FROM media
      WHERE parent_path = ?
        AND is_missing = 0
      ORDER BY modified_ms DESC, path DESC
      LIMIT ?
    `;
  const mediaQueryParams = cursor
    ? [targetFolder, cursor.modifiedMs, cursor.modifiedMs, cursor.mediaPath, pageSize + 1]
    : [targetFolder, pageSize + 1];
  const mediaRows = db.prepare(mediaQuery).all(...mediaQueryParams);
  const hasMoreMedia = mediaRows.length > pageSize;
  const visibleRows = hasMoreMedia ? mediaRows.slice(0, pageSize) : mediaRows;

  const media = visibleRows.map((row) => ({
    name: String(row.name),
    path: String(row.path),
    isPreviewable: Number(row.is_supported) === 1
  }));
  const nextCursor = hasMoreMedia
    ? toCursor(Number(visibleRows[visibleRows.length - 1].modified_ms), String(visibleRows[visibleRows.length - 1].path))
    : null;

  return { folders: folderEntries, media, nextCursor, mode };
}

async function discoverAndCache(
  db: DatabaseSync,
  mediaRoot: string,
  targetFolder: string,
  options: BrowseFolderOptions,
  markMissing: boolean
): Promise<RootEntries> {
  const root = path.resolve(mediaRoot);
  const parentPath = targetFolder === root ? path.dirname(root) : path.dirname(targetFolder);
  upsertFolder(db, targetFolder, parentPath, 1, 0);
  const seenFolderPaths: string[] = [];
  const seenMediaPaths: string[] = [];

  const dirents = await readdir(targetFolder, { withFileTypes: true });
  for (const entry of dirents) {
    const entryPath = path.join(targetFolder, entry.name);
    if (entry.isDirectory()) {
      seenFolderPaths.push(entryPath);
      upsertFolder(db, entryPath, targetFolder, 0, 0);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const extension = path.extname(entry.name).toLowerCase();
    const isSupported = SUPPORTED_EXTENSIONS.has(extension) ? 1 : 0;
    const details = await stat(entryPath);
    const modifiedMs = Math.trunc(details.mtimeMs);
    seenMediaPaths.push(entryPath);
    db.prepare(
      `
        INSERT INTO media(path, parent_path, name, extension, is_supported, modified_ms, is_missing)
        VALUES (?, ?, ?, ?, ?, ?, 0)
        ON CONFLICT(path) DO UPDATE SET
          parent_path = excluded.parent_path,
          name = excluded.name,
          extension = excluded.extension,
          is_supported = excluded.is_supported,
          modified_ms = excluded.modified_ms,
          is_missing = 0
      `
    ).run(entryPath, targetFolder, entry.name, extension, isSupported, modifiedMs);
  }

  if (markMissing) {
    if (seenFolderPaths.length === 0) {
      db.prepare("UPDATE folders SET is_missing = 1 WHERE parent_path = ?").run(targetFolder);
    } else {
      const folderPlaceholders = seenFolderPaths.map(() => "?").join(", ");
      db.prepare(`UPDATE folders SET is_missing = 1 WHERE parent_path = ? AND path NOT IN (${folderPlaceholders})`).run(
        targetFolder,
        ...seenFolderPaths
      );
    }

    if (seenMediaPaths.length === 0) {
      db.prepare("UPDATE media SET is_missing = 1 WHERE parent_path = ?").run(targetFolder);
    } else {
      const mediaPlaceholders = seenMediaPaths.map(() => "?").join(", ");
      db.prepare(`UPDATE media SET is_missing = 1 WHERE parent_path = ? AND path NOT IN (${mediaPlaceholders})`).run(
        targetFolder,
        ...seenMediaPaths
      );
    }
  }

  return readCachedEntries(db, targetFolder, options, "normal");
}

export async function browseFolder(options: BrowseFolderOptions): Promise<RootEntries> {
  const targetFolder = resolveTargetFolder(options.mediaRoot, options.folderPath ?? options.mediaRoot);
  const db = initDb(options.databasePath ?? DEFAULT_DB_PATH);

  try {
    if (options.refresh) {
      if (refreshInFlight.has(targetFolder)) {
        throw new Error(`Refresh already running for folder: ${targetFolder}`);
      }

      refreshInFlight.add(targetFolder);
      try {
        try {
          return await discoverAndCache(db, options.mediaRoot, targetFolder, options, true);
        } catch (error) {
          if (isStorageUnavailableError(error)) {
            throw new Error("Media root unavailable. Refresh is disabled in degraded read-only mode.");
          }
          throw error;
        }
      } finally {
        refreshInFlight.delete(targetFolder);
      }
    }

    const folderRow = db
      .prepare("SELECT is_scanned FROM folders WHERE path = ?")
      .get(targetFolder);

    if (folderRow && Number(folderRow.is_scanned) === 1) {
      try {
        await stat(targetFolder);
        return readCachedEntries(db, targetFolder, options, "normal");
      } catch (error) {
        if (isStorageUnavailableError(error)) {
          return readCachedEntries(db, targetFolder, options, "degraded-read-only");
        }
        throw error;
      }
    }

    try {
      return await discoverAndCache(db, options.mediaRoot, targetFolder, options, false);
    } catch (error) {
      if (isStorageUnavailableError(error) && folderRow && Number(folderRow.is_scanned) === 1) {
        return readCachedEntries(db, targetFolder, options, "degraded-read-only");
      }
      if (isStorageUnavailableError(error)) {
        throw new Error("Media root unavailable and folder is not cached.");
      }
      throw error;
    }
  } finally {
    db.close();
  }
}

export async function listRootEntries(mediaRoot: string): Promise<RootEntries> {
  return browseFolder({ mediaRoot, folderPath: mediaRoot });
}
