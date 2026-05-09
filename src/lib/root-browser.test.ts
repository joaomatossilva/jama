import { mkdtemp, mkdir, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";

import { browseFolder } from "./root-browser";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs.length = 0;
});

async function createMediaRoot(): Promise<string> {
  const base = await mkdtemp(path.join(os.tmpdir(), "jama-root-"));
  tempDirs.push(base);
  return base;
}

async function createCacheDbPath(): Promise<string> {
  const base = await mkdtemp(path.join(os.tmpdir(), "jama-cache-"));
  tempDirs.push(base);
  return path.join(base, "cache.sqlite");
}

describe("browseFolder", () => {
  it("discovers direct child folders and supported media, then persists the result", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();

    await mkdir(path.join(root, "B-folder", "nested"), { recursive: true });
    await mkdir(path.join(root, "A-folder"));
    await writeFile(path.join(root, "a.jpg"), "x");
    await writeFile(path.join(root, "b.mp4"), "x");
    await writeFile(path.join(root, "notes.txt"), "x");
    await writeFile(path.join(root, "B-folder", "nested.jpg"), "x");

    const entries = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath
    });

    expect(entries.folders.map((folder) => folder.name)).toEqual(["A-folder", "B-folder"]);
    expect(entries.media.map((media) => media.name).sort()).toEqual(["a.jpg", "b.mp4", "notes.txt"]);
    expect(entries.media.filter((media) => !media.isPreviewable).map((media) => media.name)).toEqual(["notes.txt"]);
    expect(entries.nextCursor).toBeNull();
    expect(entries.media.every((media) => media.path.startsWith(root))).toBe(true);
  });

  it("serves cached folder contents when reopening a previously discovered folder", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();

    await mkdir(path.join(root, "cached-folder"));
    await writeFile(path.join(root, "cached.jpg"), "x");

    const firstOpen = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath
    });
    expect(firstOpen.folders.map((folder) => folder.name)).toEqual(["cached-folder"]);
    expect(firstOpen.media.map((media) => media.name)).toEqual(["cached.jpg"]);

    await rm(path.join(root, "cached-folder"), { recursive: true, force: true });
    await rm(path.join(root, "cached.jpg"), { force: true });

    const secondOpen = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath
    });
    expect(secondOpen.folders.map((folder) => folder.name)).toEqual(["cached-folder"]);
    expect(secondOpen.media.map((media) => media.name)).toEqual(["cached.jpg"]);
  });

  it("discovers a child folder only when that child is opened", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();
    const childFolder = path.join(root, "events");

    await mkdir(childFolder);
    await writeFile(path.join(childFolder, "inside.jpg"), "x");

    const rootEntries = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath
    });
    expect(rootEntries.media).toEqual([]);

    const childEntries = await browseFolder({
      mediaRoot: root,
      folderPath: childFolder,
      databasePath: dbPath
    });
    expect(childEntries.media.map((media) => media.name)).toEqual(["inside.jpg"]);
  });

  it("shows empty folders and folders with only unsupported items in normal browsing", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();

    await mkdir(path.join(root, "empty-folder"));
    await mkdir(path.join(root, "unsupported-only"));
    await writeFile(path.join(root, "unsupported-only", "notes.txt"), "x");

    const entries = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath
    });

    expect(entries.folders.map((folder) => folder.name)).toEqual(["empty-folder", "unsupported-only"]);
    expect(entries.media).toEqual([]);
  });

  it("rejects opening folders outside the configured root", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();
    const outsideFolder = path.resolve(root, "..");

    await expect(
      browseFolder({
        mediaRoot: root,
        folderPath: outsideFolder,
        databasePath: dbPath
      })
    ).rejects.toThrowError(/outside MEDIA_ROOT/i);
  });

  it("keeps folders separate while loading media with cursor pagination newest-first", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();

    await mkdir(path.join(root, "A-folder"));
    await mkdir(path.join(root, "B-folder"));

    const oldest = path.join(root, "oldest.jpg");
    const newest = path.join(root, "newest.jpg");
    const unsupported = path.join(root, "notes.txt");

    await writeFile(oldest, "x");
    await writeFile(newest, "x");
    await writeFile(unsupported, "x");

    await utimes(oldest, new Date("2020-01-01T00:00:00.000Z"), new Date("2020-01-01T00:00:00.000Z"));
    await utimes(unsupported, new Date("2020-01-02T00:00:00.000Z"), new Date("2020-01-02T00:00:00.000Z"));
    await utimes(newest, new Date("2020-01-03T00:00:00.000Z"), new Date("2020-01-03T00:00:00.000Z"));

    const firstPage = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath,
      pageSize: 2
    });

    expect(firstPage.folders.map((folder) => folder.name)).toEqual(["A-folder", "B-folder"]);
    expect(firstPage.media.map((media) => media.name)).toEqual(["newest.jpg", "notes.txt"]);
    expect(firstPage.media.map((media) => media.isPreviewable)).toEqual([true, false]);
    expect(firstPage.nextCursor).toBeTruthy();

    const secondPage = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath,
      pageSize: 2,
      cursor: firstPage.nextCursor ?? undefined
    });

    expect(secondPage.media.map((media) => media.name)).toEqual(["oldest.jpg"]);
    expect(secondPage.nextCursor).toBeNull();
  });

  it("refreshes a folder on demand and marks missing direct children without deleting history", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();
    const staleFolder = path.join(root, "stale-folder");
    const staleMedia = path.join(root, "stale.jpg");

    await mkdir(staleFolder);
    await writeFile(staleMedia, "x");

    const initial = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath
    });
    expect(initial.folders.map((folder) => folder.name)).toEqual(["stale-folder"]);
    expect(initial.media.map((media) => media.name)).toEqual(["stale.jpg"]);

    await rm(staleFolder, { recursive: true, force: true });
    await rm(staleMedia, { force: true });
    await writeFile(path.join(root, "fresh.jpg"), "x");

    const refreshed = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath,
      refresh: true
    });

    expect(refreshed.folders).toEqual([]);
    expect(refreshed.media.map((media) => media.name)).toEqual(["fresh.jpg"]);

    const db = new DatabaseSync(dbPath);
    try {
      const staleFolderRow = db.prepare("SELECT is_missing FROM folders WHERE path = ?").get(staleFolder);
      const staleMediaRow = db.prepare("SELECT is_missing FROM media WHERE path = ?").get(staleMedia);
      expect(Number(staleFolderRow?.is_missing)).toBe(1);
      expect(Number(staleMediaRow?.is_missing)).toBe(1);
    } finally {
      db.close();
    }
  });

  it("prevents duplicate refresh work for the same folder scope", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();

    await writeFile(path.join(root, "one.jpg"), "x");

    const firstRefresh = browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath,
      refresh: true
    });
    const secondRefresh = browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath,
      refresh: true
    });

    const [firstResult, secondResult] = await Promise.allSettled([firstRefresh, secondRefresh]);
    expect(firstResult.status).toBe("fulfilled");
    expect(secondResult.status).toBe("rejected");
    expect(secondResult.status === "rejected" ? String(secondResult.reason) : "").toMatch(/already running/i);
  });

  it("falls back to cached metadata in degraded read-only mode when media root is unavailable", async () => {
    const root = await createMediaRoot();
    const dbPath = await createCacheDbPath();
    await writeFile(path.join(root, "cached.jpg"), "x");

    const initial = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath
    });
    expect(initial.mode).toBe("normal");
    expect(initial.media.map((item) => item.name)).toEqual(["cached.jpg"]);

    await rm(root, { recursive: true, force: true });

    const degraded = await browseFolder({
      mediaRoot: root,
      folderPath: root,
      databasePath: dbPath
    });
    expect(degraded.mode).toBe("degraded-read-only");
    expect(degraded.media.map((item) => item.name)).toEqual(["cached.jpg"]);

    await expect(
      browseFolder({
        mediaRoot: root,
        folderPath: root,
        databasePath: dbPath,
        refresh: true
      })
    ).rejects.toThrowError(/degraded read-only mode/i);
  });
});
