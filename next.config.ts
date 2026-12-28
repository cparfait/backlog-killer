import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  images: {
    // Seuls les avatars passent par l'optimiseur ; les jaquettes sont
    // chargées directement depuis le CDN Steam.
    remotePatterns: [
      "avatars.steamstatic.com",
      "avatars.akamai.steamstatic.com",
      "avatars.fastly.steamstatic.com",
      "avatars.cloudflare.steamstatic.com",
    ].map((hostname) => ({ protocol: "https" as const, hostname, search: "" })),
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Données personnelles : jamais dans un cache partagé.
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
