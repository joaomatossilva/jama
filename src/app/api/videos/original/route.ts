import path from "node:path";

import { resolveConfiguredMediaRoot } from "../../../../lib/media-root";
import { getVideoOriginal } from "../../../../lib/video-delivery";

function toSourcePath(mediaRoot: string, relativePath: string): string {
  return path.resolve(mediaRoot, relativePath);
}

export async function GET(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    const relativePath = url.searchParams.get("path");
    if (!relativePath) {
      return new Response("Missing required query param: path", { status: 400 });
    }

    const mediaRoot = resolveConfiguredMediaRoot();
    const payload = await getVideoOriginal({
      mediaRoot,
      sourcePath: toSourcePath(mediaRoot, relativePath),
      rangeHeader: request.headers.get("range")
    });

    return new Response(new Uint8Array(payload.buffer), {
      status: payload.status,
      headers: {
        "Content-Type": payload.contentType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(payload.contentLength),
        ...(payload.contentRange ? { "Content-Range": payload.contentRange } : {})
      }
    });
  } catch (error) {
    if (error instanceof Error) {
      const status = /degraded read-only mode|unavailable/i.test(error.message) ? 503 : 400;
      return new Response(error.message, { status });
    }

    return new Response("Invalid request", { status: 400 });
  }
}
