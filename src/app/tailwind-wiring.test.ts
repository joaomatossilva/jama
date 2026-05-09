import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(process.cwd());

describe("Tailwind wiring", () => {
  it("wires global Tailwind styles into the root layout", async () => {
    const layoutPath = path.join(repoRoot, "src", "app", "layout.tsx");
    const globalsPath = path.join(repoRoot, "src", "app", "globals.css");
    const postcssConfigPath = path.join(repoRoot, "postcss.config.mjs");
    const tailwindConfigPath = path.join(repoRoot, "tailwind.config.ts");

    const [layout, globals, postcssConfig, tailwindConfig] = await Promise.all([
      readFile(layoutPath, "utf8"),
      readFile(globalsPath, "utf8"),
      readFile(postcssConfigPath, "utf8"),
      readFile(tailwindConfigPath, "utf8")
    ]);

    expect(layout).toContain('import "./globals.css";');
    expect(globals).toContain('@import "tailwindcss";');
    expect(postcssConfig).toContain("@tailwindcss/postcss");
    expect(tailwindConfig).toContain("content");
  });
});
