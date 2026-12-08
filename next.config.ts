import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Trip screens are rendered client-side behind Firebase auth and stream live from
    // Firestore, so there is no meaningful static shell to validate for every segment.
    // Only segments that explicitly export `instant` are validated.
    instantInsights: { validationLevel: "manual-warning" },
  },
  // Baseline security headers. A full CSP is left out on purpose: Firebase Auth,
  // map tiles and Leaflet's inline styles would need a broad allow-list anyway.
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), usb=()" },
        ],
      },
    ];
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
