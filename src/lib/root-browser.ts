import { readdir } from "node:fs/promises";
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
};

export type RootEntries = {
  folders: RootFolderEntry[];
  media: RootMediaEntry[];
};

const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "metadata.sqlite");

type BrowseFolderOptions = {
  mediaRoot: string;
  folderPath?: string;
  databasePath?: string;
};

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
      is_supported INTEGER NOT NULL
    );
  `);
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

function readCachedEntries(db: DatabaseSync, targetFolder: string): RootEntries {
  const folderRows = db
    .prepare("SELECT name, path FROM folders WHERE parent_path = ? ORDER BY name COLLATE NOCASE ASC")
    .all(targetFolder);
  const mediaRows = db
    .prepare("SELECT name, path FROM media WHERE parent_path = ? AND is_supported = 1 ORDER BY name COLLATE NOCASE ASC")
    .all(targetFolder);

  const folders = folderRows.map((row) => ({
    name: String(row.name),
    path: String(row.path)
  }));
  const media = mediaRows.map((row) => ({
    name: String(row.name),
    path: String(row.path)
  }));

  return { folders, media };
}

async function discoverAndCache(db: DatabaseSync, mediaRoot: string, targetFolder: string): Promise<RootEntries> {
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
    db.prepare(
      `
        INSERT INTO media(path, parent_path, name, extension, is_supported)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(path) DO UPDATE SET
          parent_path = excluded.parent_path,
          name = excluded.name,
          extension = excluded.extension,
          is_supported = excluded.is_supported
      `
    ).run(entryPath, targetFolder, entry.name, extension, isSupported);
  }

  return readCachedEntries(db, targetFolder);
}

export async function browseFolder(options: BrowseFolderOptions): Promise<RootEntries> {
  const targetFolder = resolveTargetFolder(options.mediaRoot, options.folderPath ?? options.mediaRoot);
  const db = initDb(options.databasePath ?? DEFAULT_DB_PATH);

  try {
    const folderRow = db
      .prepare("SELECT is_scanned FROM folders WHERE path = ?")
      .get(targetFolder);

    if (folderRow && Number(folderRow.is_scanned) === 1) {
      return readCachedEntries(db, targetFolder);
    }

    return await discoverAndCache(db, options.mediaRoot, targetFolder);
  } finally {
    db.close();
  }
}

export async function listRootEntries(mediaRoot: string): Promise<RootEntries> {
  return browseFolder({ mediaRoot, folderPath: mediaRoot });
}
