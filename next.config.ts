import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These resolve their binaries with their own dynamic require()s, which Next's bundler can't
  // statically analyze. Keeping them external (a plain node_modules require at runtime, not
  // bundled) lets the combined-video render step actually build.
  serverExternalPackages: ["@ffmpeg-installer/ffmpeg", "@napi-rs/canvas"],
};

export default nextConfig;
