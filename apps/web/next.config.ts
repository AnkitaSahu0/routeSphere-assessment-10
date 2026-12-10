import type { NextConfig } from "next";
const apiOrigin = (process.env.ROUTESPHERE_API_ORIGIN ?? "").replace(/\/+$/, "");
const config: NextConfig = {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_API_CONFIGURED: apiOrigin ? "true" : "false" },
  async rewrites() {
    if (!apiOrigin) return [];
    return [
      { source: "/health", destination: `${apiOrigin}/health` },
      { source: "/ready", destination: `${apiOrigin}/ready` },
      { source: "/openapi.json", destination: `${apiOrigin}/openapi.json` },
      { source: "/docs/:path*", destination: `${apiOrigin}/docs/:path*` },
      { source: "/metrics", destination: `${apiOrigin}/metrics` },
      { source: "/v1/:path*", destination: `${apiOrigin}/v1/:path*` },
    ];
  },
};
export default config;
