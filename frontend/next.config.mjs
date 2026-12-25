/** @type {import('next').NextConfig} */

// Same-origin rewrite proxy: Browser -> Vercel (/api/backend/*) -> Render FastAPI.
// This removes browser CORS preflights on production and *.vercel.app preview URLs.
const DEFAULT_BACKEND_URL = "https://jet-engine-failure-predictor-api.onrender.com";
const backendUrl = (process.env.BACKEND_API_URL || process.env.NEXT_PUBLIC_API_URL || DEFAULT_BACKEND_URL)
  .trim()
  .replace(/\/+$/, "");

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: "/api/backend/:path*",
        destination: `${backendUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
