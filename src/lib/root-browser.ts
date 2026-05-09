import { readdir } from "node:fs/promises";
import path from "node:path";

const SUPPORTED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".avif",
  ".mp4",
  ".mov",
  ".m4v",
  ".webm",
  ".mkv"
]);

export type RootFolderEntry = {
  name: string;
  path: string;
};

export type RootMediaEntry = {
  name: string;
  path: string;
};

export type RootEntries = {
  folders: RootFolderEntry[];
  media: RootMediaEntry[];
};

export async function listRootEntries(mediaRoot: string): Promise<RootEntries> {
  const dirents = await readdir(mediaRoot, { withFileTypes: true });
  const folders = dirents
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      path: path.join(mediaRoot, entry.name)
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const media = dirents
    .filter((entry) => entry.isFile() && SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => ({
      name: entry.name,
      path: path.join(mediaRoot, entry.name)
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { folders, media };
}
