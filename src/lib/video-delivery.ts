import { open, stat } from "node:fs/promises";
import path from "node:path";

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".m4v", ".webm", ".mkv"]);

export type VideoDeliveryOptions = {
  mediaRoot: string;
  sourcePath: string;
  rangeHeader?: string | null;
};

export type VideoPayload = {
  status: 200 | 206;
  contentType: string;
  contentLength: number;
  totalSize: number;
  contentRange: string | null;
  buffer: Buffer;
};

function isStorageUnavailableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "EACCES" || error.code === "EPERM")
  );
}

function ensureVideoPath(mediaRoot: string, sourcePath: string): string {
  const resolvedRoot = path.resolve(mediaRoot);
  const resolvedSource = path.resolve(sourcePath);
  const relative = path.relative(resolvedRoot, resolvedSource);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Source path is outside MEDIA_ROOT: ${resolvedSource}`);
  }

  const extension = path.extname(resolvedSource).toLowerCase();
  if (!VIDEO_EXTENSIONS.has(extension)) {
    throw new Error(`Unsupported video format: ${extension || resolvedSource}`);
  }

  return resolvedSource;
}

function contentTypeForVideo(sourcePath: string): string {
  const extension = path.extname(sourcePath).toLowerCase();
  if (extension === ".mp4" || extension === ".m4v") {
    return "video/mp4";
  }
  if (extension === ".webm") {
    return "video/webm";
  }
  if (extension === ".mov") {
    return "video/quicktime";
  }
  return "video/x-matroska";
}

function parseRange(rangeHeader: string, totalSize: number): { start: number; end: number } {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    throw new Error(`Invalid range header: ${rangeHeader}`);
  }

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) {
    throw new Error(`Invalid range header: ${rangeHeader}`);
  }

  let start: number;
  let end: number;

  if (!rawStart) {
    const suffixLength = Number(rawEnd);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      throw new Error(`Invalid range header: ${rangeHeader}`);
    }
    start = Math.max(totalSize - suffixLength, 0);
    end = totalSize - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Number(rawEnd) : totalSize - 1;
  }

  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || start >= totalSize) {
    throw new Error(`Invalid range header: ${rangeHeader}`);
  }

  return { start, end: Math.min(end, totalSize - 1) };
}

async function readRange(sourcePath: string, start: number, end: number): Promise<Buffer> {
  let file;
  try {
    file = await open(sourcePath, "r");
  } catch (error) {
    if (isStorageUnavailableError(error)) {
      throw new Error("Original video unavailable in degraded read-only mode.");
    }
    throw error;
  }
  try {
    const length = end - start + 1;
    const buffer = Buffer.alloc(length);
    await file.read(buffer, 0, length, start);
    return buffer;
  } finally {
    await file.close();
  }
}

export async function getVideoOriginal(options: VideoDeliveryOptions): Promise<VideoPayload> {
  const sourcePath = ensureVideoPath(options.mediaRoot, options.sourcePath);
  let sourceStats;
  try {
    sourceStats = await stat(sourcePath);
  } catch (error) {
    if (isStorageUnavailableError(error)) {
      throw new Error("Original video unavailable in degraded read-only mode.");
    }
    throw error;
  }
  const totalSize = sourceStats.size;
  const contentType = contentTypeForVideo(sourcePath);
  const rangeHeader = options.rangeHeader?.trim();

  if (!rangeHeader) {
    return {
      status: 200,
      contentType,
      contentLength: totalSize,
      totalSize,
      contentRange: null,
      buffer: await readRange(sourcePath, 0, totalSize - 1)
    };
  }

  const { start, end } = parseRange(rangeHeader, totalSize);
  const contentLength = end - start + 1;
  return {
    status: 206,
    contentType,
    contentLength,
    totalSize,
    contentRange: `bytes ${start}-${end}/${totalSize}`,
    buffer: await readRange(sourcePath, start, end)
  };
}
