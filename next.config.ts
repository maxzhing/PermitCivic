import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf-parse ships pdf.js and a worker; keep it out of the server bundle so it
  // resolves from node_modules at runtime (works on Vercel serverless functions).
  serverExternalPackages: ["pdf-parse"],
  // The ruleset is read by the engine at build time and served from a static route.
  outputFileTracingIncludes: {
    "/api/analyze": ["./data/**/*.json"],
  },
  poweredByHeader: false,
};

export default nextConfig;
