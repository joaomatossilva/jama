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
};

const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "metadata.sqlite");

type BrowseFolderOptions = {
  mediaRoot: string;
  folderPath?: string;
  databasePath?: string;
  cursor?: string;
  pageSize?: number;
};

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

function initDb(databasePath: string): DatabaseSync {
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS folders (
      path TEXT PRIMARY KEY,
      parent_path TEXT,
      name TEXT NOT NULL,
      is_scanned INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS media (
      path TEXT PRIMARY KEY,
      parent_path TEXT NOT NULL,
      name TEXT NOT NULL,
      extension TEXT NOT NULL,
      is_supported INTEGER NOT NULL,
      modified_ms INTEGER NOT NULL DEFAULT 0
    );
  `);

  const mediaColumns = db.prepare("PRAGMA table_info(media)").all();
  const hasModifiedMs = mediaColumns.some((column) => String(column.name) === "modified_ms");
  if (!hasModifiedMs) {
    db.exec("ALTER TABLE media ADD COLUMN modified_ms INTEGER NOT NULL DEFAULT 0;");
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

function upsertFolder(db: DatabaseSync, targetPath: string, parentPath: string | null, isScanned: 0 | 1): void {
  const name = path.basename(targetPath) || targetPath;
  db.prepare(
    `
      INSERT INTO folders(path, parent_path, name, is_scanned)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET
        parent_path = excluded.parent_path,
        name = excluded.name,
        is_scanned = CASE
          WHEN excluded.is_scanned = 1 THEN 1
          ELSE folders.is_scanned
        END
    `
  ).run(targetPath, parentPath, name, isScanned);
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

function readCachedEntries(db: DatabaseSync, targetFolder: string, options: BrowseFolderOptions): RootEntries {
  const folderRows = db
    .prepare("SELECT name, path FROM folders WHERE parent_path = ? ORDER BY name COLLATE NOCASE ASC")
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
        AND (modified_ms < ? OR (modified_ms = ? AND path < ?))
      ORDER BY modified_ms DESC, path DESC
      LIMIT ?
    `
    : `
      SELECT name, path, is_supported, modified_ms
      FROM media
      WHERE parent_path = ?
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

  return { folders: folderEntries, media, nextCursor };
}

async function discoverAndCache(
  db: DatabaseSync,
  mediaRoot: string,
  targetFolder: string,
  options: BrowseFolderOptions
): Promise<RootEntries> {
  const root = path.resolve(mediaRoot);
  const parentPath = targetFolder === root ? path.dirname(root) : path.dirname(targetFolder);
  upsertFolder(db, targetFolder, parentPath, 1);

  const dirents = await readdir(targetFolder, { withFileTypes: true });
  for (const entry of dirents) {
    const entryPath = path.join(targetFolder, entry.name);
    if (entry.isDirectory()) {
      upsertFolder(db, entryPath, targetFolder, 0);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const extension = path.extname(entry.name).toLowerCase();
    const isSupported = SUPPORTED_EXTENSIONS.has(extension) ? 1 : 0;
    const details = await stat(entryPath);
    const modifiedMs = Math.trunc(details.mtimeMs);
    db.prepare(
      `
        INSERT INTO media(path, parent_path, name, extension, is_supported, modified_ms)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(path) DO UPDATE SET
          parent_path = excluded.parent_path,
          name = excluded.name,
          extension = excluded.extension,
          is_supported = excluded.is_supported,
          modified_ms = excluded.modified_ms
      `
    ).run(entryPath, targetFolder, entry.name, extension, isSupported, modifiedMs);
  }

  return readCachedEntries(db, targetFolder, options);
}

export async function browseFolder(options: BrowseFolderOptions): Promise<RootEntries> {
  const targetFolder = resolveTargetFolder(options.mediaRoot, options.folderPath ?? options.mediaRoot);
  const db = initDb(options.databasePath ?? DEFAULT_DB_PATH);

  try {
    const folderRow = db
      .prepare("SELECT is_scanned FROM folders WHERE path = ?")
      .get(targetFolder);

    if (folderRow && Number(folderRow.is_scanned) === 1) {
      return readCachedEntries(db, targetFolder, options);
    }

    return await discoverAndCache(db, options.mediaRoot, targetFolder, options);
  } finally {
    db.close();
  }
}

export async function listRootEntries(mediaRoot: string): Promise<RootEntries> {
  return browseFolder({ mediaRoot, folderPath: mediaRoot });
}
