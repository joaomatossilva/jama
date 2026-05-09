import path from "node:path";

import { resolveMediaRoot } from "@/lib/media-root";
import { listRootEntries } from "@/lib/root-browser";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const mediaRoot = resolveMediaRoot();
  const entries = await listRootEntries(mediaRoot);
  const rootLabel = path.basename(mediaRoot) || mediaRoot;

  return (
    <main>
      <h1>Jama</h1>
      <p>Configured media root: {rootLabel}</p>
      <p>{mediaRoot}</p>

      <section>
        <h2>Folders</h2>
        {entries.folders.length === 0 ? (
          <p>No folders found in this root.</p>
        ) : (
          <ul>
            {entries.folders.map((folder) => (
              <li key={folder.path}>{folder.name}</li>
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
