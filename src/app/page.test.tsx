import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const browseFolderMock = vi.fn();
const buildLightboxScopeMock = vi.fn();

vi.mock("@/lib/media-root", () => ({
  resolveConfiguredMediaRoot: () => "C:\\media-root"
}));

vi.mock("@/lib/root-browser", () => ({
  browseFolder: (options: unknown) => browseFolderMock(options)
}));

vi.mock("@/lib/lightbox-scope", () => ({
  buildLightboxScope: (...args: unknown[]) => buildLightboxScopeMock(...args)
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn()
  })
}));

import HomePage from "./page";

describe("HomePage shell", () => {
  beforeEach(() => {
    browseFolderMock.mockReset();
    buildLightboxScopeMock.mockReset();
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [],
      nextCursor: null,
      mode: "normal"
    });
    buildLightboxScopeMock.mockReturnValue(null);
  });

  it("renders with mobile-first dark shell classes", async () => {
    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));

    expect(markup).toContain("min-h-screen");
    expect(markup).toContain("bg-zinc-950");
    expect(markup).toContain("text-zinc-100");
    expect(markup).toContain("px-4");
    expect(markup).toContain("sm:px-6");
    expect(markup).toContain("lg:px-8");
  });

  it("renders browse regions with responsive phone-to-desktop layout classes", async () => {
    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));

    expect(markup).toContain("grid");
    expect(markup).toContain("gap-6");
    expect(markup).toContain("lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]");
    expect(markup).toContain("space-y-6");
  });

  it("applies cohesive visual baseline classes for typography spacing and cards", async () => {
    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));

    expect(markup).toContain("tracking-tight");
    expect(markup).toContain("text-zinc-300");
    expect(markup).toContain("rounded-xl");
    expect(markup).toContain("border-zinc-800");
    expect(markup).toContain("bg-zinc-900/60");
  });

  it("restores folder-scoped paging from URL cursor while keeping folder rows separate from media stream", async () => {
    browseFolderMock
      .mockResolvedValueOnce({
        folders: [{ name: "Trips", path: "C:\\media-root\\Trips" }],
        media: [{ name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true }],
        nextCursor: "cursor-page-2",
        mode: "normal"
      })
      .mockResolvedValueOnce({
        folders: [{ name: "Trips", path: "C:\\media-root\\Trips" }],
        media: [{ name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true }],
        nextCursor: null,
        mode: "normal"
      });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: { cursor: "cursor-page-2" } }));

    expect(browseFolderMock).toHaveBeenCalledTimes(2);
    expect(browseFolderMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        mediaRoot: "C:\\media-root",
        folderPath: "C:\\media-root",
        cursor: undefined
      })
    );
    expect(browseFolderMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        mediaRoot: "C:\\media-root",
        folderPath: "C:\\media-root",
        cursor: "cursor-page-2"
      })
    );

    expect(markup).toContain("<h2 class=\"text-lg font-medium\">Folders</h2>");
    expect(markup).toContain(">Trips</a>");
    expect(markup).toContain("<h2 class=\"text-lg font-medium\">Media</h2>");
    expect(markup).toContain("a.jpg");
    expect(markup).toContain("b.jpg");
  });

  it("renders load-more as an infinite-scroll sentinel that advances URL paging cursor", async () => {
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [{ name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true }],
      nextCursor: "cursor-next",
      mode: "normal"
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));

    expect(markup).toContain("data-infinite-scroll=\"true\"");
    expect(markup).toContain("href=\"/?cursor=cursor-next\"");
  });

  it("renders photos and videos in one responsive card grid with consistent card containers", async () => {
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [
        { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
        { name: "clip.mp4", path: "C:\\media-root\\clip.mp4", isPreviewable: true }
      ],
      nextCursor: null,
      mode: "normal"
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));
    const cardMatches = markup.match(/data-media-card=\"true\"/g) ?? [];

    expect(markup).toContain("grid-cols-1");
    expect(markup).toContain("sm:grid-cols-2");
    expect(markup).toContain("xl:grid-cols-3");
    expect(cardMatches).toHaveLength(2);
    expect(markup).toContain("a.jpg");
    expect(markup).toContain("clip.mp4");
  });

  it("opens previewable media in the dedicated fullscreen lightbox route", async () => {
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [{ name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true }],
      nextCursor: null,
      mode: "normal"
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));

    expect(markup).toContain("href=\"/lightbox?lightbox=a.jpg\"");
  });

  it("lazy-loads media surfaces so initial page payload stays light", async () => {
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [
        { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
        { name: "clip.mp4", path: "C:\\media-root\\clip.mp4", isPreviewable: true }
      ],
      nextCursor: null,
      mode: "normal"
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));

    expect(markup).toContain("loading=\"lazy\"");
    expect(markup).toContain("<video");
    expect(markup).toContain("preload=\"none\"");
  });

  it("renders video cards with explicit play affordance and media-type badge", async () => {
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [{ name: "clip.mp4", path: "C:\\media-root\\clip.mp4", isPreviewable: true }],
      nextCursor: null,
      mode: "normal"
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));

    expect(markup).toContain("data-video-badge=\"true\"");
    expect(markup).toContain("Video");
    expect(markup).toContain("Play");
  });

  it("advances lightbox navigation across folder boundaries by carrying the next server cursor", async () => {
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [
        { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
        { name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true }
      ],
      nextCursor: "cursor-next-page",
      mode: "normal"
    });
    buildLightboxScopeMock.mockReturnValue({
      items: [
        { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
        { name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true }
      ],
      current: { name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true },
      previous: { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
      next: null
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: { lightbox: "b.jpg" } }));

    expect(markup).toContain("href=\"/?cursor=cursor-next-page&amp;lightbox=b.jpg\">Next</a>");
  });

  it("renders a bounded virtualized thumbnail rail for large lightbox folder scopes", async () => {
    const items = Array.from({ length: 20 }, (_, index) => ({
      name: `m${index}.jpg`,
      path: `C:\\media-root\\m${index}.jpg`,
      isPreviewable: true
    }));
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: items,
      nextCursor: null,
      mode: "normal"
    });
    buildLightboxScopeMock.mockReturnValue({
      items,
      current: items[10],
      previous: items[9],
      next: items[11]
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: { lightbox: "m10.jpg" } }));
    const thumbLinkMatches = markup.match(/data-lightbox-thumb-link=\"true\"/g) ?? [];

    expect(markup).toContain("data-lightbox-thumbnail-rail=\"true\"");
    expect(thumbLinkMatches).toHaveLength(9);
    expect(markup).toContain("data-lightbox-thumb-current=\"true\"");
  });

  it("uses thumbnail links to jump lightbox focus to another media item in the same viewer state", async () => {
    const items = [
      { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
      { name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true },
      { name: "c.jpg", path: "C:\\media-root\\c.jpg", isPreviewable: true }
    ];
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: items,
      nextCursor: null,
      mode: "normal"
    });
    buildLightboxScopeMock.mockReturnValue({
      items,
      current: items[1],
      previous: items[0],
      next: items[2]
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: { lightbox: "b.jpg" } }));

    expect(markup).toContain("data-lightbox-thumb-link=\"true\"");
    expect(markup).toContain("href=\"/?lightbox=a.jpg\"");
    expect(markup).toContain("href=\"/?lightbox=c.jpg\"");
  });

  it("extends thumbnail rail navigation folder-wide by exposing a cursor-driven load-more jump", async () => {
    const items = [
      { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
      { name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true }
    ];
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: items,
      nextCursor: "cursor-next-page",
      mode: "normal"
    });
    buildLightboxScopeMock.mockReturnValue({
      items,
      current: items[1],
      previous: items[0],
      next: null
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: { lightbox: "b.jpg" } }));

    expect(markup).toContain("data-lightbox-thumbnail-virtual-end=\"true\"");
    expect(markup).toContain("href=\"/?cursor=cursor-next-page&amp;lightbox=b.jpg\"");
  });

  it("renders desktop keyboard and touch-friendly lightbox controls with explicit targets", async () => {
    const items = [
      { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
      { name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true },
      { name: "c.jpg", path: "C:\\media-root\\c.jpg", isPreviewable: true }
    ];
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: items,
      nextCursor: null,
      mode: "normal"
    });
    buildLightboxScopeMock.mockReturnValue({
      items,
      current: items[1],
      previous: items[0],
      next: items[2]
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: { lightbox: "b.jpg" } }));

    expect(markup).toContain("data-lightbox-gesture-nav=\"true\"");
    expect(markup).toContain("data-lightbox-control=\"previous\"");
    expect(markup).toContain("aria-keyshortcuts=\"ArrowLeft\"");
    expect(markup).toContain("data-lightbox-control=\"next\"");
    expect(markup).toContain("aria-keyshortcuts=\"ArrowRight\"");
    expect(markup).toContain("Swipe left or right on touch devices, or use arrow keys on desktop.");
  });

  it("uses reduced-motion-safe classes for lightbox interactions", async () => {
    const items = [
      { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
      { name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true }
    ];
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: items,
      nextCursor: null,
      mode: "normal"
    });
    buildLightboxScopeMock.mockReturnValue({
      items,
      current: items[0],
      previous: null,
      next: items[1]
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: { lightbox: "a.jpg" } }));

    expect(markup).toContain("motion-safe:transition");
    expect(markup).toContain("motion-reduce:transition-none");
  });

  it("keeps degraded read-only state visible and explains refresh limits clearly", async () => {
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [{ name: "cached.jpg", path: "C:\\media-root\\cached.jpg", isPreviewable: true }],
      nextCursor: null,
      mode: "degraded-read-only"
    });

    const markup = renderToStaticMarkup(await HomePage({ searchParams: {} }));

    expect(markup).toContain("data-read-only-banner=\"true\"");
    expect(markup).toContain("Degraded read-only mode: serving cached metadata and derivatives.");
    expect(markup).toContain("Refresh requests are disabled while Jama is in degraded read-only mode.");
  });
});
