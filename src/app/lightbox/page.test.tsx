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

import LightboxPage from "./page";

describe("Lightbox route", () => {
  beforeEach(() => {
    browseFolderMock.mockReset();
    buildLightboxScopeMock.mockReset();
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [
        { name: "a.jpg", path: "C:\\media-root\\a.jpg", isPreviewable: true },
        { name: "b.jpg", path: "C:\\media-root\\b.jpg", isPreviewable: true }
      ],
      nextCursor: null,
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
  });

  it("renders selected media as a fullscreen route instead of inline page content", async () => {
    const markup = renderToStaticMarkup(await LightboxPage({ searchParams: { lightbox: "b.jpg" } }));

    expect(markup).toContain("data-fullscreen-lightbox=\"true\"");
    expect(markup).toContain("fixed inset-0");
    expect(markup).toContain("b.jpg");
    expect(markup).toContain("/api/photos/derivative?path=b.jpg&amp;kind=display");
  });
});
