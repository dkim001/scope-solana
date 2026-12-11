import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Reuse visited and prefetched pages in the client cache, so switching between the
  // top-level tabs is instant instead of re-fetching every time (Next's default for
  // dynamic pages is 0s). Data still revalidates on the server per each loader's cacheLife.
  experimental: {
    staleTimes: { dynamic: 120, static: 300 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
