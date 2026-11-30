import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  poweredByHeader: false,
  async rewrites() {
    const backend = (process.env.UDYAM_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
    return [{ source: "/api/udyam/:path*", destination: backend + "/api/v1/:path*" }];
  },
};

export default config;

