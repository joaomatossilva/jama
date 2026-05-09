import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import sharp from "sharp";

import { getOriginalPhoto, getPhotoDerivative } from "./photo-delivery";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs.length = 0;
});

async function createTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

describe("getPhotoDerivative", () => {
  it("generates a cached thumbnail on demand and persists derivative metadata", async () => {
    const mediaRoot = await createTempDir("jama-photo-root-");
    const derivativeRoot = await createTempDir("jama-derivative-root-");
    const metadataRoot = await createTempDir("jama-metadata-root-");
    const dbPath = path.join(metadataRoot, "metadata.sqlite");
    const sourcePath = path.join(mediaRoot, "portrait.jpg");

    const orientedPhoto = await sharp({
      create: {
        width: 12,
        height: 24,
        channels: 3,
        background: { r: 250, g: 10, b: 10 }
      }
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    await writeFile(sourcePath, orientedPhoto);

    const first = await getPhotoDerivative({
      mediaRoot,
      sourcePath,
      kind: "thumbnail",
      derivativeRoot,
      databasePath: dbPath
    });
    const second = await getPhotoDerivative({
      mediaRoot,
      sourcePath,
      kind: "thumbnail",
      derivativeRoot,
      databasePath: dbPath
    });

    expect(first.contentType).toBe("image/jpeg");
    expect(first.buffer.length).toBeGreaterThan(0);
    expect(second.derivativePath).toBe(first.derivativePath);
    const firstMetadata = await sharp(first.buffer).metadata();
    expect(firstMetadata.width).toBeGreaterThan(firstMetadata.height ?? 0);

    const db = new DatabaseSync(dbPath);
    try {
      const row = db
        .prepare("SELECT source_path, kind, derivative_path FROM derivatives WHERE source_path = ? AND kind = ?")
        .get(sourcePath, "thumbnail");
      expect(String(row?.source_path)).toBe(sourcePath);
      expect(String(row?.kind)).toBe("thumbnail");
      expect(String(row?.derivative_path)).toBe(first.derivativePath);
    } finally {
      db.close();
    }
  });

  it("serves cached derivatives in degraded mode and fails original-photo reads explicitly", async () => {
    const mediaRoot = await createTempDir("jama-photo-root-");
    const derivativeRoot = await createTempDir("jama-derivative-root-");
    const metadataRoot = await createTempDir("jama-metadata-root-");
    const dbPath = path.join(metadataRoot, "metadata.sqlite");
    const sourcePath = path.join(mediaRoot, "portrait.jpg");

    await writeFile(
      sourcePath,
      await sharp({
        create: {
          width: 16,
          height: 16,
          channels: 3,
          background: { r: 40, g: 40, b: 220 }
        }
      })
        .jpeg()
        .toBuffer()
    );

    const cached = await getPhotoDerivative({
      mediaRoot,
      sourcePath,
      kind: "display",
      derivativeRoot,
      databasePath: dbPath
    });
    await rm(sourcePath, { force: true });

    const degraded = await getPhotoDerivative({
      mediaRoot,
      sourcePath,
      kind: "display",
      derivativeRoot,
      databasePath: dbPath
    });
    expect(degraded.derivativePath).toBe(cached.derivativePath);
    expect(degraded.buffer.length).toBeGreaterThan(0);

    await expect(
      getOriginalPhoto({
        mediaRoot,
        sourcePath
      })
    ).rejects.toThrowError(/degraded read-only mode/i);
  });
});
