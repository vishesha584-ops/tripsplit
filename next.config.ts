import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Where the browser may load from. Next.js needs inline scripts and styles for hydration, and
// Leaflet positions the map with inline styles; everything else is an explicit allow-list.
// Development adds eval (React dev tools) and the local Firebase emulator.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://apis.google.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.googleusercontent.com",
  "font-src 'self' data:",
  // Firebase (Firestore, Auth), place search, road routes and exchange rates.
  `connect-src 'self' https://*.googleapis.com wss://*.firebaseio.com https://photon.komoot.io https://routing.openstreetmap.de https://open.er-api.com${isDev ? " http://localhost:* ws://localhost:*" : ""}`,
  // Firebase Auth's sign-in helper frame (Google sign-in).
  "frame-src https://*.firebaseapp.com https://accounts.google.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), usb=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  experimental: {
    // Trip screens are rendered client-side behind Firebase auth and stream live from
    // Firestore, so there is no meaningful static shell to validate for every segment.
    // Only segments that explicitly export `instant` are validated.
    instantInsights: { validationLevel: "manual-warning" },
  },
  headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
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
