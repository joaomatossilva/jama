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
});
