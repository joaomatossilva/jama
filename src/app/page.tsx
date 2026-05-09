import path from "node:path";
import Link from "next/link";

import { InfiniteScrollLink } from "./infinite-scroll-link";
import { buildLightboxScope } from "@/lib/lightbox-scope";
import { resolveConfiguredMediaRoot } from "@/lib/media-root";
import { browseFolder } from "@/lib/root-browser";

export const dynamic = "force-dynamic";
const MEDIA_PAGE_SIZE = 2;
const PHOTO_NAME_PATTERN = /\.(jpe?g|png|webp|gif|avif)$/i;
const VIDEO_NAME_PATTERN = /\.(mp4|mov|m4v|webm|mkv)$/i;

type HomePageSearchParams = {
  folder?: string | string[];
  cursor?: string | string[];
  lightbox?: string | string[];
  refresh?: string | string[];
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
  const rawCursor = Array.isArray(resolvedSearchParams.cursor)
    ? resolvedSearchParams.cursor[0]
    : resolvedSearchParams.cursor;
  const rawLightbox = Array.isArray(resolvedSearchParams.lightbox)
    ? resolvedSearchParams.lightbox[0]
    : resolvedSearchParams.lightbox;
  const rawRefresh = Array.isArray(resolvedSearchParams.refresh)
    ? resolvedSearchParams.refresh[0]
    : resolvedSearchParams.refresh;

  const mediaRoot = resolveConfiguredMediaRoot();
  const relativeFolder = rawFolder?.trim();
  const targetCursor = rawCursor?.trim() || undefined;
  const currentFolder = relativeFolder ? path.resolve(mediaRoot, relativeFolder) : mediaRoot;
  let refreshNotice: string | null = null;

  async function loadPage(cursor: string | undefined, refresh: boolean): Promise<Awaited<ReturnType<typeof browseFolder>>> {
    try {
      const page = await browseFolder({
        mediaRoot,
        folderPath: currentFolder,
        cursor,
        pageSize: MEDIA_PAGE_SIZE,
        refresh
      });
      if (refresh) {
        refreshNotice = "Folder refreshed.";
      }
      return page;
    } catch (error) {
      if (refresh && error instanceof Error && /already running/i.test(error.message)) {
        refreshNotice = "Refresh already running for this folder.";
        return await browseFolder({
          mediaRoot,
          folderPath: currentFolder,
          cursor,
          pageSize: MEDIA_PAGE_SIZE
        });
      }
      if (refresh && error instanceof Error && /degraded read-only mode|unavailable/i.test(error.message)) {
        refreshNotice = "Refresh unavailable: Jama is in degraded read-only mode.";
        return await browseFolder({
          mediaRoot,
          folderPath: currentFolder,
          cursor,
          pageSize: MEDIA_PAGE_SIZE
        });
      }

      throw error;
    }
  }

  const pages: Array<Awaited<ReturnType<typeof browseFolder>>> = [];
  let pageCursor: string | undefined = undefined;
  let refreshRequested = rawRefresh === "1";
  while (true) {
    const page = await loadPage(pageCursor, refreshRequested);
    pages.push(page);

    if (!targetCursor || pageCursor === targetCursor || !page.nextCursor) {
      break;
    }

    pageCursor = page.nextCursor;
    refreshRequested = false;
  }

  const firstPage = pages[0];
  const lastPage = pages[pages.length - 1];
  const entries = {
    ...firstPage,
    media: pages.flatMap((page) => page.media),
    nextCursor: lastPage.nextCursor
  };
  const rootLabel = path.basename(mediaRoot) || mediaRoot;
  const currentLabel = path.basename(currentFolder) || currentFolder;
  const relativeCurrentFolder = path.relative(mediaRoot, currentFolder).replaceAll("\\", "/");
  const currentFolderParam = relativeCurrentFolder ? relativeCurrentFolder : undefined;

  function buildHref(params: { folder?: string; cursor?: string; lightbox?: string; refresh?: string }): string {
    const query = new URLSearchParams();
    if (params.folder) {
      query.set("folder", params.folder);
    }
    if (params.cursor) {
      query.set("cursor", params.cursor);
    }
    if (params.lightbox) {
      query.set("lightbox", params.lightbox);
    }
    if (params.refresh) {
      query.set("refresh", params.refresh);
    }

    const serialized = query.toString();
    return serialized ? `/?${serialized}` : "/";
  }

  function toRelativeMediaPath(absoluteMediaPath: string): string {
    return path.relative(mediaRoot, absoluteMediaPath).replaceAll("\\", "/");
  }

  function buildDerivativeSrc(relativeMediaPath: string, kind: "thumbnail" | "display"): string {
    return `/api/photos/derivative?path=${encodeURIComponent(relativeMediaPath)}&kind=${kind}`;
  }

  function buildOriginalSrc(relativeMediaPath: string): string {
    return `/api/photos/original?path=${encodeURIComponent(relativeMediaPath)}`;
  }

  function buildVideoSrc(relativeMediaPath: string): string {
    return `/api/videos/original?path=${encodeURIComponent(relativeMediaPath)}`;
  }

  const lightboxScope = rawLightbox
    ? buildLightboxScope(entries.media, path.resolve(mediaRoot, rawLightbox))
    : null;

  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-6 text-zinc-100 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Jama</h1>
          <p className="text-sm text-zinc-300">Configured media root: {rootLabel}</p>
          <p className="text-sm text-zinc-300">{mediaRoot}</p>
          <p className="text-sm text-zinc-300">
            Current folder: {currentLabel} ({currentFolder})
          </p>
          {currentFolder !== mediaRoot ? <Link href="/">Back to root</Link> : null}
          <p>
            <Link
              href={buildHref({
                folder: currentFolderParam,
                refresh: "1"
              })}
            >
              Refresh folder
            </Link>
          </p>
          {refreshNotice ? <p>{refreshNotice}</p> : null}
          {entries.mode === "degraded-read-only" ? <p>Degraded read-only mode: serving cached metadata and derivatives.</p> : null}
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5">
            <h2 className="text-lg font-medium">Folders</h2>
            {entries.folders.length === 0 ? (
              <p>No folders found in this folder.</p>
            ) : (
              <ul>
                {entries.folders.map((folder) => (
                  <li key={folder.path}>
                    <Link
                      href={buildHref({
                        folder: path.relative(mediaRoot, folder.path).replaceAll("\\", "/")
                      })}
                    >
                      {folder.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5">
            <h2 className="text-lg font-medium">Media</h2>
            {entries.media.length === 0 ? (
              <p>No media found in this folder.</p>
            ) : (
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {entries.media.map((media) => {
                  const isPhoto = PHOTO_NAME_PATTERN.test(media.name);
                  const isVideo = VIDEO_NAME_PATTERN.test(media.name);
                  const relativeMediaPath = toRelativeMediaPath(media.path);

                  return (
                    <li
                      key={media.path}
                      data-media-card="true"
                      className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/70"
                    >
                      <div className="space-y-3 p-3">
                        {isPhoto && media.isPreviewable ? (
                          <img
                            src={buildDerivativeSrc(relativeMediaPath, "thumbnail")}
                            alt={media.name}
                            width={480}
                            height={320}
                            loading="lazy"
                            decoding="async"
                            className="aspect-video w-full rounded-lg object-cover"
                          />
                        ) : null}
                        {isVideo && media.isPreviewable ? (
                          <div className="relative">
                            <video
                              src={buildVideoSrc(relativeMediaPath)}
                              preload="none"
                              controls
                              playsInline
                              className="aspect-video w-full rounded-lg border border-zinc-800 bg-zinc-900/70"
                            />
                            <span
                              data-video-badge="true"
                              className="absolute left-2 top-2 rounded-full border border-zinc-700 bg-zinc-950/80 px-2 py-0.5 text-xs text-zinc-100"
                            >
                              Video
                            </span>
                            <span className="pointer-events-none absolute bottom-2 right-2 rounded-full border border-zinc-700 bg-zinc-950/80 px-2 py-0.5 text-xs text-zinc-100">
                              Play
                            </span>
                          </div>
                        ) : null}
                        <p>{media.name}</p>
                        {media.isPreviewable ? (
                          <p>
                            <Link
                              href={buildHref({
                                folder: currentFolderParam,
                                cursor: targetCursor,
                                lightbox: relativeMediaPath
                              })}
                            >
                              Open
                            </Link>
                          </p>
                        ) : (
                          <p>(non-previewable)</p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {entries.nextCursor ? (
              <InfiniteScrollLink
                href={buildHref({
                  folder: currentFolderParam,
                  cursor: entries.nextCursor
                })}
              >
                Load more media
              </InfiniteScrollLink>
            ) : null}
          </section>
        </div>

        {lightboxScope?.current ? (
          <section>
            <h2>Lightbox</h2>
            <p>{lightboxScope.current.name}</p>
            {PHOTO_NAME_PATTERN.test(lightboxScope.current.name) ? (
              <p>
                <img
                  src={buildDerivativeSrc(toRelativeMediaPath(lightboxScope.current.path), "display")}
                  alt={lightboxScope.current.name}
                  width={600}
                  height={400}
                />
              </p>
            ) : null}
            {PHOTO_NAME_PATTERN.test(lightboxScope.current.name) ? (
              <p>
                <a href={buildOriginalSrc(toRelativeMediaPath(lightboxScope.current.path))}>Open original image</a>
              </p>
            ) : null}
            {VIDEO_NAME_PATTERN.test(lightboxScope.current.name) ? (
              <p>
                <video controls preload="metadata" src={buildVideoSrc(toRelativeMediaPath(lightboxScope.current.path))} />
              </p>
            ) : null}
            <p>
              {lightboxScope.previous ? (
                <Link
                  href={buildHref({
                     folder: currentFolderParam,
                     cursor: targetCursor,
                     lightbox: toRelativeMediaPath(lightboxScope.previous.path)
                   })}
                >
                  Previous
                </Link>
              ) : (
                "Previous"
              )}{" "}
              |{" "}
              {lightboxScope.next ? (
                <Link
                  href={buildHref({
                     folder: currentFolderParam,
                     cursor: targetCursor,
                     lightbox: toRelativeMediaPath(lightboxScope.next.path)
                   })}
                >
                  Next
                </Link>
              ) : lightboxScope.current && entries.nextCursor ? (
                <Link
                  href={buildHref({
                    folder: currentFolderParam,
                    cursor: entries.nextCursor,
                    lightbox: toRelativeMediaPath(lightboxScope.current.path)
                  })}
                >
                  Next
                </Link>
              ) : (
                "Next"
              )}
            </p>
          </section>
        ) : null}
      </div>
    </main>
  );
}
