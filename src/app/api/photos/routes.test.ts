import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import sharp from "sharp";

import { GET as getDerivative } from "./derivative/route";
import { GET as getOriginal } from "./original/route";
import { GET as getVideo } from "../videos/original/route";

const tempDirs: string[] = [];
const previousMediaRoot = process.env.MEDIA_ROOT;

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs.length = 0;
  if (previousMediaRoot === undefined) {
    delete process.env.MEDIA_ROOT;
  } else {
    process.env.MEDIA_ROOT = previousMediaRoot;
  }
});

async function createTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

describe("photo routes", () => {
  it("serves validated original photos through app endpoints", async () => {
    const mediaRoot = await createTempDir("jama-route-root-");
    process.env.MEDIA_ROOT = mediaRoot;
    const photoPath = path.join(mediaRoot, "album", "photo.jpg");
    await mkdir(path.dirname(photoPath), { recursive: true });
    await writeFile(
      photoPath,
      await sharp({
        create: {
          width: 8,
          height: 8,
          channels: 3,
          background: { r: 0, g: 255, b: 0 }
        }
      })
        .jpeg()
        .toBuffer()
    );

    const response = await getOriginal(
      new Request("http://localhost/api/photos/original?path=album/photo.jpg")
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/jpeg");
  });

  it("rejects invalid paths and serves generated derivatives through app endpoints", async () => {
    const mediaRoot = await createTempDir("jama-route-root-");
    process.env.MEDIA_ROOT = mediaRoot;
    const photoPath = path.join(mediaRoot, "photo.jpg");
    await writeFile(
      photoPath,
      await sharp({
        create: {
          width: 8,
          height: 8,
          channels: 3,
          background: { r: 255, g: 0, b: 0 }
        }
      })
        .jpeg()
        .toBuffer()
    );

    const invalidResponse = await getDerivative(
      new Request("http://localhost/api/photos/derivative?path=../secrets.jpg&kind=thumbnail")
    );
    expect(invalidResponse.status).toBe(400);

    const validResponse = await getDerivative(
      new Request("http://localhost/api/photos/derivative?path=photo.jpg&kind=thumbnail")
    );
    expect(validResponse.status).toBe(200);
    expect(validResponse.headers.get("content-type")).toContain("image/jpeg");
  });

  it("streams supported videos through validated endpoints with range support", async () => {
    const mediaRoot = await createTempDir("jama-route-root-");
    process.env.MEDIA_ROOT = mediaRoot;
    const videoPath = path.join(mediaRoot, "clip.mp4");
    const videoBytes = Buffer.from("0123456789abcdef", "utf8");
    await writeFile(videoPath, videoBytes);

    const fullResponse = await getVideo(
      new Request("http://localhost/api/videos/original?path=clip.mp4")
    );
    expect(fullResponse.status).toBe(200);
    expect(fullResponse.headers.get("accept-ranges")).toBe("bytes");
    expect(fullResponse.headers.get("content-length")).toBe(String(videoBytes.length));

    const rangedResponse = await getVideo(
      new Request("http://localhost/api/videos/original?path=clip.mp4", {
        headers: { range: "bytes=5-9" }
      })
    );
    expect(rangedResponse.status).toBe(206);
    expect(rangedResponse.headers.get("content-range")).toBe(`bytes 5-9/${videoBytes.length}`);
    expect(Buffer.from(await rangedResponse.arrayBuffer()).toString("utf8")).toBe("56789");

    const invalidResponse = await getVideo(
      new Request("http://localhost/api/videos/original?path=../secrets.mp4")
    );
    expect(invalidResponse.status).toBe(400);
  });

  it("serves cached derivatives in degraded mode and fails original media access explicitly", async () => {
    const mediaRoot = await createTempDir("jama-route-root-");
    process.env.MEDIA_ROOT = mediaRoot;

    const photoPath = path.join(mediaRoot, "photo.jpg");
    await writeFile(
      photoPath,
      await sharp({
        create: {
          width: 12,
          height: 12,
          channels: 3,
          background: { r: 120, g: 20, b: 90 }
        }
      })
        .jpeg()
        .toBuffer()
    );
    const videoPath = path.join(mediaRoot, "clip.mp4");
    await writeFile(videoPath, Buffer.from("0123456789", "utf8"));

    const warmDerivative = await getDerivative(
      new Request("http://localhost/api/photos/derivative?path=photo.jpg&kind=thumbnail")
    );
    expect(warmDerivative.status).toBe(200);

    await rm(mediaRoot, { recursive: true, force: true });

    const degradedDerivative = await getDerivative(
      new Request("http://localhost/api/photos/derivative?path=photo.jpg&kind=thumbnail")
    );
    expect(degradedDerivative.status).toBe(200);

    const degradedPhotoOriginal = await getOriginal(
      new Request("http://localhost/api/photos/original?path=photo.jpg")
    );
    expect(degradedPhotoOriginal.status).toBe(503);

    const degradedVideoOriginal = await getVideo(
      new Request("http://localhost/api/videos/original?path=clip.mp4")
    );
    expect(degradedVideoOriginal.status).toBe(503);
  });
});
