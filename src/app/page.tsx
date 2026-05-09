import path from "node:path";
import Link from "next/link";

import { resolveMediaRoot } from "@/lib/media-root";
import { browseFolder } from "@/lib/root-browser";

export const dynamic = "force-dynamic";

type HomePageSearchParams = {
  folder?: string | string[];
};

export default async function HomePage({
  searchParams
}: {
  searchParams?: HomePageSearchParams | Promise<HomePageSearchParams>;
}) {
  const resolvedSearchParams = await Promise.resolve(searchParams ?? {});
  const rawFolder = Array.isArray(resolvedSearchParams.folder)
    ? resolvedSearchParams.folder[0]
    : resolvedSearchParams.folder;

  const mediaRoot = resolveMediaRoot();
  const relativeFolder = rawFolder?.trim();
  const currentFolder = relativeFolder ? path.resolve(mediaRoot, relativeFolder) : mediaRoot;
  const entries = await browseFolder({
    mediaRoot,
    folderPath: currentFolder
  });
  const rootLabel = path.basename(mediaRoot) || mediaRoot;
  const currentLabel = path.basename(currentFolder) || currentFolder;

  return (
    <main>
      <h1>Jama</h1>
      <p>Configured media root: {rootLabel}</p>
      <p>{mediaRoot}</p>
      <p>
        Current folder: {currentLabel} ({currentFolder})
      </p>
      {currentFolder !== mediaRoot ? <Link href="/">Back to root</Link> : null}

      <section>
        <h2>Folders</h2>
        {entries.folders.length === 0 ? (
          <p>No folders found in this folder.</p>
        ) : (
          <ul>
            {entries.folders.map((folder) => (
              <li key={folder.path}>
                <Link href={`/?folder=${encodeURIComponent(path.relative(mediaRoot, folder.path).replaceAll("\\", "/"))}`}>
                  {folder.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Media</h2>
        {entries.media.length === 0 ? (
          <p>No supported media found in this root.</p>
        ) : (
          <ul>
            {entries.media.map((media) => (
              <li key={media.path}>{media.name}</li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
