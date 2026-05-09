import { mkdtemp, mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { resolveConfiguredMediaRoot, resolveMediaRoot } from "./media-root";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs.length = 0;
});

async function createTempDir(name: string): Promise<string> {
  const base = await mkdtemp(path.join(os.tmpdir(), "jama-"));
  const dir = path.join(base, name);
  await mkdir(dir, { recursive: true });
  tempDirs.push(base);
  return dir;
}

describe("resolveMediaRoot", () => {
  it("rejects missing MEDIA_ROOT", () => {
    expect(() => resolveMediaRoot({})).toThrowError(/MEDIA_ROOT/);
  });

  it("rejects a relative MEDIA_ROOT path", () => {
    expect(() => resolveMediaRoot({ MEDIA_ROOT: "media" })).toThrowError(/absolute/i);
  });

  it("rejects filesystem root as unsafe", () => {
    const root = path.parse(process.cwd()).root;
    expect(() => resolveMediaRoot({ MEDIA_ROOT: root })).toThrowError(/unsafe/i);
  });

  it("rejects non-existent directory", () => {
    const missing = path.resolve(process.cwd(), "does-not-exist");
    expect(() => resolveMediaRoot({ MEDIA_ROOT: missing })).toThrowError(/does not exist/i);
  });

  it("accepts a valid absolute existing directory", async () => {
    const mediaRoot = await createTempDir("media-root");
    expect(resolveMediaRoot({ MEDIA_ROOT: mediaRoot })).toBe(path.resolve(mediaRoot));
  });

  it("returns configured absolute root even when currently unavailable", async () => {
    const mediaRoot = await createTempDir("media-root");
    await rm(path.dirname(mediaRoot), { recursive: true, force: true });
    expect(resolveConfiguredMediaRoot({ MEDIA_ROOT: mediaRoot })).toBe(path.resolve(mediaRoot));
  });
});
