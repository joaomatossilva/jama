import path from "node:path";

import { resolveConfiguredMediaRoot } from "../../../../lib/media-root";
import { getOriginalPhoto } from "../../../../lib/photo-delivery";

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
    const payload = await getOriginalPhoto({
      mediaRoot,
      sourcePath: toSourcePath(mediaRoot, relativePath)
    });

    return new Response(new Uint8Array(payload.buffer), {
      status: 200,
      headers: {
        "Content-Type": payload.contentType,
        "Cache-Control": "private, no-store"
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
