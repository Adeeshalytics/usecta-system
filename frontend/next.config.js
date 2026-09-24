/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Small self-contained server bundle for the production Docker image.
  output: "standalone",
  // The supplier portal moved from /portal to /supplier; keep old links working.
  async redirects() {
    return [
      { source: "/portal", destination: "/supplier", permanent: true },
      { source: "/portal/:path*", destination: "/supplier/:path*", permanent: true },
    ];
  },
};

module.exports = nextConfig;
