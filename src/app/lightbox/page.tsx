import path from "node:path";
import Link from "next/link";

import { LightboxGestureNav } from "../lightbox-gesture-nav";
import { buildLightboxScope } from "@/lib/lightbox-scope";
import { resolveConfiguredMediaRoot } from "@/lib/media-root";
import { browseFolder, type RootMediaEntry } from "@/lib/root-browser";

export const dynamic = "force-dynamic";
const MEDIA_PAGE_SIZE = 2;
const LIGHTBOX_THUMBNAIL_WINDOW_SIZE = 9;
const PHOTO_NAME_PATTERN = /\.(jpe?g|png|webp|gif|avif)$/i;
const VIDEO_NAME_PATTERN = /\.(mp4|mov|m4v|webm|mkv)$/i;

type LightboxPageSearchParams = {
  folder?: string | string[];
  cursor?: string | string[];
  lightbox?: string | string[];
};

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

export default async function LightboxPage({
  searchParams
}: {
  searchParams?: LightboxPageSearchParams | Promise<LightboxPageSearchParams>;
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

  const mediaRoot = resolveConfiguredMediaRoot();
  const relativeFolder = rawFolder?.trim();
  const targetCursor = rawCursor?.trim() || undefined;
  const lightboxPath = rawLightbox?.trim();
  const currentFolder = relativeFolder ? path.resolve(mediaRoot, relativeFolder) : mediaRoot;
  const relativeCurrentFolder = path.relative(mediaRoot, currentFolder).replaceAll("\\", "/");
  const currentFolderParam = relativeCurrentFolder ? relativeCurrentFolder : undefined;

  function buildHomeHref(params: { folder?: string; cursor?: string }): string {
    const query = new URLSearchParams();
    if (params.folder) {
      query.set("folder", params.folder);
    }
    if (params.cursor) {
      query.set("cursor", params.cursor);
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

  if (!lightboxPath) {
    return (
      <main className="fixed inset-0 flex items-center justify-center bg-zinc-950 text-zinc-100">
        <Link href={buildHomeHref({ folder: currentFolderParam, cursor: targetCursor })}>Back to gallery</Link>
      </main>
    );
  }

  const pages: Array<Awaited<ReturnType<typeof browseFolder>>> = [];
  let pageCursor: string | undefined = undefined;
  while (true) {
    const page = await browseFolder({
      mediaRoot,
      folderPath: currentFolder,
      cursor: pageCursor,
      pageSize: MEDIA_PAGE_SIZE
    });
    pages.push(page);

    if (!targetCursor || pageCursor === targetCursor || !page.nextCursor) {
      break;
    }

    pageCursor = page.nextCursor;
  }

  const firstPage = pages[0];
  const lastPage = pages[pages.length - 1];
  const entries = {
    ...firstPage,
    media: pages.flatMap((page) => page.media),
    nextCursor: lastPage.nextCursor
  };
  const lightboxScope = buildLightboxScope(entries.media, path.resolve(mediaRoot, lightboxPath));
  const lightboxThumbnailWindow = lightboxScope?.current
    ? buildLightboxThumbnailWindow(lightboxScope.items, lightboxScope.current.path, LIGHTBOX_THUMBNAIL_WINDOW_SIZE)
    : null;

  if (!lightboxScope?.current) {
    return (
      <main className="fixed inset-0 flex items-center justify-center bg-zinc-950 text-zinc-100" data-fullscreen-lightbox="true">
        <div className="space-y-3 text-center">
          <p>Requested media was not found in this folder scope.</p>
          <Link href={buildHomeHref({ folder: currentFolderParam, cursor: targetCursor })}>Back to gallery</Link>
        </div>
      </main>
    );
  }

  const lightboxPreviousHref = lightboxScope.previous
    ? buildLightboxHref({
        folder: currentFolderParam,
        cursor: targetCursor,
        lightbox: toRelativeMediaPath(lightboxScope.previous.path)
      })
    : undefined;
  const lightboxNextHref = lightboxScope.next
    ? buildLightboxHref({
        folder: currentFolderParam,
        cursor: targetCursor,
        lightbox: toRelativeMediaPath(lightboxScope.next.path)
      })
    : lightboxScope.current && entries.nextCursor
      ? buildLightboxHref({
          folder: currentFolderParam,
          cursor: entries.nextCursor,
          lightbox: toRelativeMediaPath(lightboxScope.current.path)
        })
      : undefined;

  return (
    <main
      data-fullscreen-lightbox="true"
      className="fixed inset-0 z-50 overflow-y-auto bg-zinc-950/95 px-4 py-6 text-zinc-100 sm:px-6 lg:px-8"
    >
      <LightboxGestureNav previousHref={lightboxPreviousHref} nextHref={lightboxNextHref}>
        <div className="mx-auto w-full max-w-6xl space-y-4">
          <header className="flex items-center justify-between gap-3">
            <h1 className="text-xl font-semibold">Lightbox</h1>
            <Link
              className="inline-flex min-h-10 items-center justify-center rounded-md border border-zinc-700 px-3 py-2 text-sm"
              href={buildHomeHref({ folder: currentFolderParam, cursor: targetCursor })}
            >
              Close
            </Link>
          </header>
          <p className="text-sm text-zinc-300">{lightboxScope.current.name}</p>
          <p className="text-sm text-zinc-300">Swipe left or right on touch devices, or use arrow keys on desktop.</p>
          {PHOTO_NAME_PATTERN.test(lightboxScope.current.name) ? (
            <img
              src={buildDerivativeSrc(toRelativeMediaPath(lightboxScope.current.path), "display")}
              alt={lightboxScope.current.name}
              width={1600}
              height={1000}
              className="max-h-[75vh] w-full rounded-lg object-contain motion-safe:transition motion-reduce:transition-none"
            />
          ) : null}
          {PHOTO_NAME_PATTERN.test(lightboxScope.current.name) ? (
            <p>
              <a href={buildOriginalSrc(toRelativeMediaPath(lightboxScope.current.path))}>Open original image</a>
            </p>
          ) : null}
          {VIDEO_NAME_PATTERN.test(lightboxScope.current.name) ? (
            <video controls preload="metadata" src={buildVideoSrc(toRelativeMediaPath(lightboxScope.current.path))} />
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
                        href={buildLightboxHref({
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
                      href={buildLightboxHref({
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
                className="inline-flex min-h-11 min-w-24 items-center justify-center rounded-md border border-zinc-700 px-3 py-2 text-sm"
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
                className="inline-flex min-h-11 min-w-24 items-center justify-center rounded-md border border-zinc-700 px-3 py-2 text-sm"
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
        </div>
      </LightboxGestureNav>
    </main>
  );
}
