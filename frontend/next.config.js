/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Small self-contained server bundle for the production Docker image.
  output: "standalone",
  // The logo is on every page: keep it for a day instead of asking about it each time.
  async headers() {
    return [{ source: "/usecta-logo.png", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] }];
  },
  // The supplier portal moved from /portal to /supplier; keep old links working.
  async redirects() {
    return [
      { source: "/portal", destination: "/supplier", permanent: true },
      { source: "/portal/:path*", destination: "/supplier/:path*", permanent: true },
    ];
  },
};

module.exports = nextConfig;
