import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export (GitHub Pages): each page becomes folder/index.html so /jobs and /jobs/detail both resolve.
  ...(process.env.NEXT_EXPORT === "true" ? { output: "export" as const, trailingSlash: true } : {}),
  images: {
    unoptimized: true,
  },
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
};

export default nextConfig;
