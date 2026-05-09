import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const browseFolderMock = vi.fn();

vi.mock("@/lib/media-root", () => ({
  resolveConfiguredMediaRoot: () => "C:\\media-root"
}));

vi.mock("@/lib/root-browser", () => ({
  browseFolder: (options: unknown) => browseFolderMock(options)
}));

vi.mock("@/lib/lightbox-scope", () => ({
  buildLightboxScope: () => null
}));

import HomePage from "./page";

describe("HomePage shell", () => {
  beforeEach(() => {
    browseFolderMock.mockResolvedValue({
      folders: [],
      media: [],
      nextCursor: null,
      mode: "normal"
    });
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
});
