import path from "node:path";
import Link from "next/link";

import { InfiniteScrollLink } from "./infinite-scroll-link";
import { LightboxGestureNav } from "./lightbox-gesture-nav";
import { buildLightboxScope } from "@/lib/lightbox-scope";
import { resolveConfiguredMediaRoot } from "@/lib/media-root";
import { browseFolder, type RootMediaEntry } from "@/lib/root-browser";

export const dynamic = "force-dynamic";
const MEDIA_PAGE_SIZE = 2;
const LIGHTBOX_THUMBNAIL_WINDOW_SIZE = 9;
const PHOTO_NAME_PATTERN = /\.(jpe?g|png|webp|gif|avif)$/i;
const VIDEO_NAME_PATTERN = /\.(mp4|mov|m4v|webm|mkv)$/i;

function buildLightboxThumbnailWindow(
  mediaItems: RootMediaEntry[],
  currentPath: string,
  windowSize: number
): { items: RootMediaEntry[]; beforeCount: number; afterCount: number } {
  const previewableItems = mediaItems.filter((item) => item.isPreviewable);
  const currentIndex = previewableItems.findIndex((item) => item.path === currentPath);

  if (currentIndex === -1) {
    return {
      items: previewableItems.slice(0, windowSize),
      beforeCount: 0,
      afterCount: Math.max(0, previewableItems.length - windowSize)
    };
  }

  const half = Math.floor(windowSize / 2);
  let start = Math.max(0, currentIndex - half);
  let end = Math.min(previewableItems.length, start + windowSize);
  start = Math.max(0, end - windowSize);

  return {
    items: previewableItems.slice(start, end),
    beforeCount: start,
    afterCount: previewableItems.length - end
  };
}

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
  const isDegradedReadOnly = entries.mode === "degraded-read-only";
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

  function buildLightboxHref(params: { folder?: string; cursor?: string; lightbox: string }): string {
    const query = new URLSearchParams();
    if (params.folder) {
      query.set("folder", params.folder);
    }
    if (params.cursor) {
      query.set("cursor", params.cursor);
    }
    query.set("lightbox", params.lightbox);

    return `/lightbox?${query.toString()}`;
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
  const lightboxThumbnailWindow = lightboxScope?.current
    ? buildLightboxThumbnailWindow(lightboxScope.items, lightboxScope.current.path, LIGHTBOX_THUMBNAIL_WINDOW_SIZE)
    : null;
  const lightboxPreviousHref = lightboxScope?.previous
    ? buildHref({
        folder: currentFolderParam,
        cursor: targetCursor,
        lightbox: toRelativeMediaPath(lightboxScope.previous.path)
      })
    : undefined;
  const lightboxNextHref = lightboxScope?.next
    ? buildHref({
        folder: currentFolderParam,
        cursor: targetCursor,
        lightbox: toRelativeMediaPath(lightboxScope.next.path)
      })
    : lightboxScope?.current && entries.nextCursor
      ? buildHref({
          folder: currentFolderParam,
          cursor: entries.nextCursor,
          lightbox: toRelativeMediaPath(lightboxScope.current.path)
        })
      : undefined;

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
              className="inline-flex min-h-10 min-w-32 items-center justify-center rounded-md border border-zinc-700 px-3 py-2 text-sm motion-safe:transition motion-reduce:transition-none"
              href={buildHref({
                folder: currentFolderParam,
                refresh: "1"
              })}
            >
              Refresh folder
            </Link>
          </p>
          {refreshNotice ? <p>{refreshNotice}</p> : null}
          {isDegradedReadOnly ? (
            <div
              data-read-only-banner="true"
              role="status"
              aria-live="polite"
              className="rounded-lg border border-amber-700/70 bg-amber-950/40 px-3 py-2 text-sm text-amber-200"
            >
              <p>Degraded read-only mode: serving cached metadata and derivatives.</p>
              <p>Refresh requests are disabled while Jama is in degraded read-only mode.</p>
            </div>
          ) : null}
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
                              href={buildLightboxHref({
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
            <LightboxGestureNav previousHref={lightboxPreviousHref} nextHref={lightboxNextHref}>
              <h2>Lightbox</h2>
              <p>{lightboxScope.current.name}</p>
              <p className="text-sm text-zinc-300">Swipe left or right on touch devices, or use arrow keys on desktop.</p>
              {PHOTO_NAME_PATTERN.test(lightboxScope.current.name) ? (
                <p>
                  <img
                    src={buildDerivativeSrc(toRelativeMediaPath(lightboxScope.current.path), "display")}
                    alt={lightboxScope.current.name}
                    width={600}
                    height={400}
                    className="rounded-lg motion-safe:transition motion-reduce:transition-none"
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
              {lightboxThumbnailWindow ? (
                <div data-lightbox-thumbnail-rail="true" className="overflow-x-auto">
                  <ul className="flex min-w-max items-center gap-2">
                    {lightboxThumbnailWindow.beforeCount > 0 ? (
                      <li data-lightbox-thumbnail-virtual-start="true" className="text-xs text-zinc-400">
                        +{lightboxThumbnailWindow.beforeCount} earlier
                      </li>
                    ) : null}
                    {lightboxThumbnailWindow.items.map((item) => {
                      const relativeThumbnailPath = toRelativeMediaPath(item.path);
                      const isCurrentThumb = item.path === lightboxScope.current?.path;

                      return (
                        <li key={item.path}>
                          <Link
                            data-lightbox-thumb-link="true"
                            data-lightbox-thumb-current={isCurrentThumb ? "true" : undefined}
                            className="inline-flex rounded-md ring-offset-1 motion-safe:transition motion-reduce:transition-none"
                            href={buildHref({
                              folder: currentFolderParam,
                              cursor: targetCursor,
                              lightbox: relativeThumbnailPath
                            })}
                          >
                            <img
                              src={buildDerivativeSrc(relativeThumbnailPath, "thumbnail")}
                              alt={item.name}
                              width={96}
                              height={64}
                              loading="lazy"
                              decoding="async"
                              className="h-16 w-24 rounded-md object-cover"
                            />
                          </Link>
                        </li>
                      );
                    })}
                    {entries.nextCursor ? (
                      <li>
                        <Link
                          data-lightbox-thumbnail-virtual-end="true"
                          href={buildHref({
                            folder: currentFolderParam,
                            cursor: entries.nextCursor,
                            lightbox: toRelativeMediaPath(lightboxScope.current.path)
                          })}
                        >
                          Load more
                        </Link>
                      </li>
                    ) : lightboxThumbnailWindow.afterCount > 0 ? (
                      <li data-lightbox-thumbnail-virtual-end="true" className="text-xs text-zinc-400">
                        +{lightboxThumbnailWindow.afterCount} later
                      </li>
                    ) : null}
                  </ul>
                </div>
              ) : null}
              <nav aria-label="Lightbox navigation" className="flex flex-wrap items-center gap-2">
                {lightboxPreviousHref ? (
                  <Link
                    data-lightbox-control="previous"
                    aria-keyshortcuts="ArrowLeft"
                    className="inline-flex min-h-11 min-w-24 items-center justify-center rounded-md border border-zinc-700 px-3 py-2 text-sm motion-safe:transition motion-reduce:transition-none"
                    href={lightboxPreviousHref}
                  >
                    Previous
                  </Link>
                ) : (
                  <span className="inline-flex min-h-11 min-w-24 items-center justify-center rounded-md border border-zinc-800 px-3 py-2 text-sm text-zinc-500">
                    Previous
                  </span>
                )}
                {lightboxNextHref ? (
                  <Link
                    data-lightbox-control="next"
                    aria-keyshortcuts="ArrowRight"
                    className="inline-flex min-h-11 min-w-24 items-center justify-center rounded-md border border-zinc-700 px-3 py-2 text-sm motion-safe:transition motion-reduce:transition-none"
                    href={lightboxNextHref}
                  >
                    Next
                  </Link>
                ) : (
                  <span className="inline-flex min-h-11 min-w-24 items-center justify-center rounded-md border border-zinc-800 px-3 py-2 text-sm text-zinc-500">
                    Next
                  </span>
                )}
              </nav>
            </LightboxGestureNav>
          </section>
        ) : null}
      </div>
    </main>
  );
}
