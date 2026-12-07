import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Trip screens are rendered client-side behind Firebase auth and stream live from
    // Firestore, so there is no meaningful static shell to validate for every segment.
    // Only segments that explicitly export `instant` are validated.
    instantInsights: { validationLevel: "manual-warning" },
  },
  cacheComponents: true,
  partialPrefetching: true,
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
