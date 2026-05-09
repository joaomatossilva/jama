import { statSync } from "node:fs";
import path from "node:path";

export type MediaRootEnv = {
  MEDIA_ROOT?: string;
};

function buildError(message: string): Error {
  return new Error(`[Jama config] ${message}`);
}

export function resolveConfiguredMediaRoot(env: MediaRootEnv | NodeJS.ProcessEnv = process.env): string {
  const configured = env.MEDIA_ROOT?.trim();
  if (!configured) {
    throw buildError("MEDIA_ROOT is required.");
  }

  if (!path.isAbsolute(configured)) {
    throw buildError(`MEDIA_ROOT must be an absolute path. Received: ${configured}`);
  }

  const resolved = path.resolve(configured);
  if (resolved === path.parse(resolved).root) {
    throw buildError(`MEDIA_ROOT is unsafe. Filesystem root is not allowed: ${resolved}`);
  }

  return resolved;
}

export function resolveMediaRoot(env: MediaRootEnv | NodeJS.ProcessEnv = process.env): string {
  const resolved = resolveConfiguredMediaRoot(env);

  let stats;
  try {
    stats = statSync(resolved);
  } catch {
    throw buildError(`MEDIA_ROOT does not exist: ${resolved}`);
  }

  if (!stats.isDirectory()) {
    throw buildError(`MEDIA_ROOT must point to a directory: ${resolved}`);
  }

  return resolved;
}
