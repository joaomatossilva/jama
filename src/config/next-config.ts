import type { NextConfig } from "next";

import { resolveMediaRoot } from "../lib/media-root";

const mediaRoot = resolveMediaRoot();

const nextConfig: NextConfig = {
  env: {
    MEDIA_ROOT: mediaRoot
  }
};

export default nextConfig;
