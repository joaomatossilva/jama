import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { listRootEntries } from "./root-browser";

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

describe("listRootEntries", () => {
  it("returns folders and media separately with folder-first semantics", async () => {
    const root = await createMediaRoot();

    await mkdir(path.join(root, "B-folder"));
    await mkdir(path.join(root, "A-folder"));
    await writeFile(path.join(root, "a.jpg"), "x");
    await writeFile(path.join(root, "b.mp4"), "x");
    await writeFile(path.join(root, "notes.txt"), "x");

    const entries = await listRootEntries(root);

    expect(entries.folders.map((folder) => folder.name)).toEqual(["A-folder", "B-folder"]);
    expect(entries.media.map((media) => media.name)).toEqual(["a.jpg", "b.mp4"]);
    expect(entries.media.every((media) => media.path.startsWith(root))).toBe(true);
  });
});
