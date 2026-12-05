import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    formats: ["image/webp", "image/avif"],
    minimumCacheTTL: 60,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "@radix-ui/react-icons"],
  },
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
  poweredByHeader: false,
  compress: true,
  async rewrites() {
    return [
      { source: "/healthz", destination: "/api/healthz" },
      { source: "/metrics", destination: "/api/metrics" },
      { source: "/debug/profile", destination: "/api/debug/profile" },
    ];
  },
};

export default nextConfig;
