import { describe, expect, it } from "vitest";

import { buildLightboxScope } from "./lightbox-scope";

describe("buildLightboxScope", () => {
  it("keeps lightbox navigation scoped to previewable media in the current result set", () => {
    const scope = buildLightboxScope(
      [
        { name: "a.jpg", path: "C:\\media\\a.jpg", isPreviewable: true },
        { name: "b.txt", path: "C:\\media\\b.txt", isPreviewable: false },
        { name: "c.jpg", path: "C:\\media\\c.jpg", isPreviewable: true },
        { name: "d.jpg", path: "C:\\media\\d.jpg", isPreviewable: true }
      ],
      "C:\\media\\c.jpg"
    );

    expect(scope.current?.path).toBe("C:\\media\\c.jpg");
    expect(scope.previous?.path).toBe("C:\\media\\a.jpg");
    expect(scope.next?.path).toBe("C:\\media\\d.jpg");
    expect(scope.items.map((item) => item.path)).toEqual(["C:\\media\\a.jpg", "C:\\media\\c.jpg", "C:\\media\\d.jpg"]);
  });
});
