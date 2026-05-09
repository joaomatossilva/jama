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

  it("applies bounded derivative backpressure and deduplicates in-flight derivative work", async () => {
    const mediaRoot = await createTempDir("jama-photo-root-");
    const derivativeRoot = await createTempDir("jama-derivative-root-");
    const metadataRoot = await createTempDir("jama-metadata-root-");
    const dbPath = path.join(metadataRoot, "metadata.sqlite");
    const sourceA = path.join(mediaRoot, "a.jpg");
    const sourceB = path.join(mediaRoot, "b.jpg");
    const sourceC = path.join(mediaRoot, "c.jpg");

    const sourceBuffer = await sharp({
      create: {
        width: 1400,
        height: 1400,
        channels: 3,
        background: { r: 10, g: 200, b: 10 }
      }
    })
      .jpeg()
      .toBuffer();
    await writeFile(sourceA, sourceBuffer);
    await writeFile(sourceB, sourceBuffer);
    await writeFile(sourceC, sourceBuffer);

    const previousWorkers = process.env.JAMA_DERIVATIVE_MAX_WORKERS;
    const previousQueueLimit = process.env.JAMA_DERIVATIVE_MAX_QUEUE;
    process.env.JAMA_DERIVATIVE_MAX_WORKERS = "1";
    process.env.JAMA_DERIVATIVE_MAX_QUEUE = "1";
    try {
      const sameA1 = getPhotoDerivative({
        mediaRoot,
        sourcePath: sourceA,
        kind: "display",
        derivativeRoot,
        databasePath: dbPath
      });
      const sameA2 = getPhotoDerivative({
        mediaRoot,
        sourcePath: sourceA,
        kind: "display",
        derivativeRoot,
        databasePath: dbPath
      });
      const queuedB = getPhotoDerivative({
        mediaRoot,
        sourcePath: sourceB,
        kind: "display",
        derivativeRoot,
        databasePath: dbPath
      });
      const overflow = getPhotoDerivative({
        mediaRoot,
        sourcePath: sourceC,
        kind: "display",
        derivativeRoot,
        databasePath: dbPath
      });
      const [a1, a2, b, c] = await Promise.allSettled([sameA1, sameA2, queuedB, overflow]);

      expect(a1.status).toBe("fulfilled");
      expect(a2.status).toBe("fulfilled");
      expect(b.status).toBe("fulfilled");
      expect(c.status).toBe("rejected");
      expect(a1.status === "fulfilled" && a2.status === "fulfilled" ? a1.value.derivativePath : "").toBe(
        a2.status === "fulfilled" ? a2.value.derivativePath : ""
      );
      expect(c.status === "rejected" ? String(c.reason) : "").toMatch(/backpressure|queue/i);
    } finally {
      if (previousWorkers === undefined) {
        delete process.env.JAMA_DERIVATIVE_MAX_WORKERS;
      } else {
        process.env.JAMA_DERIVATIVE_MAX_WORKERS = previousWorkers;
      }
      if (previousQueueLimit === undefined) {
        delete process.env.JAMA_DERIVATIVE_MAX_QUEUE;
      } else {
        process.env.JAMA_DERIVATIVE_MAX_QUEUE = previousQueueLimit;
      }
    }
  });

  it("enforces derivative cache size limit with least-recently-used eviction", async () => {
    const mediaRoot = await createTempDir("jama-photo-root-");
    const derivativeRoot = await createTempDir("jama-derivative-root-");
    const metadataRoot = await createTempDir("jama-metadata-root-");
    const dbPath = path.join(metadataRoot, "metadata.sqlite");
    const sourceA = path.join(mediaRoot, "a.jpg");
    const sourceB = path.join(mediaRoot, "b.jpg");
    const sourceC = path.join(mediaRoot, "c.jpg");

    const sourceBuffer = await sharp({
      create: {
        width: 1800,
        height: 1800,
        channels: 3,
        background: { r: 200, g: 80, b: 20 }
      }
    })
      .jpeg({ quality: 95 })
      .toBuffer();
    await writeFile(sourceA, sourceBuffer);
    await writeFile(sourceB, sourceBuffer);
    await writeFile(sourceC, sourceBuffer);

    const previousMaxBytes = process.env.JAMA_DERIVATIVE_CACHE_MAX_BYTES;
    try {
      process.env.JAMA_DERIVATIVE_CACHE_MAX_BYTES = String(512 * 1024 * 1024);
      await getPhotoDerivative({ mediaRoot, sourcePath: sourceA, kind: "display", derivativeRoot, databasePath: dbPath });
      await getPhotoDerivative({ mediaRoot, sourcePath: sourceB, kind: "display", derivativeRoot, databasePath: dbPath });

      // Touch A so B becomes least-recently-used.
      await getPhotoDerivative({ mediaRoot, sourcePath: sourceA, kind: "display", derivativeRoot, databasePath: dbPath });

      const dbBefore = new DatabaseSync(dbPath);
      let totalBefore = 0;
      try {
        const sumRow = dbBefore.prepare("SELECT COALESCE(SUM(byte_size), 0) AS total FROM derivatives").get();
        totalBefore = Number(sumRow?.total ?? 0);
      } finally {
        dbBefore.close();
      }

      process.env.JAMA_DERIVATIVE_CACHE_MAX_BYTES = String(Math.max(1, totalBefore + 128));
      await getPhotoDerivative({ mediaRoot, sourcePath: sourceC, kind: "display", derivativeRoot, databasePath: dbPath });

      const dbAfter = new DatabaseSync(dbPath);
      try {
        const aRow = dbAfter.prepare("SELECT derivative_path FROM derivatives WHERE source_path = ? AND kind = ?").get(sourceA, "display");
        const bRow = dbAfter.prepare("SELECT derivative_path FROM derivatives WHERE source_path = ? AND kind = ?").get(sourceB, "display");
        const cRow = dbAfter.prepare("SELECT derivative_path FROM derivatives WHERE source_path = ? AND kind = ?").get(sourceC, "display");
        expect(aRow).toBeTruthy();
        expect(cRow).toBeTruthy();
        expect(bRow).toBeFalsy();
      } finally {
        dbAfter.close();
      }
    } finally {
      if (previousMaxBytes === undefined) {
        delete process.env.JAMA_DERIVATIVE_CACHE_MAX_BYTES;
      } else {
        process.env.JAMA_DERIVATIVE_CACHE_MAX_BYTES = previousMaxBytes;
      }
    }
  });
});
