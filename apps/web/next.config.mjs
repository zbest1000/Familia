// No reports to the makers of Next.js about builds or development. Set here because
// turbo does not pass the variable on to `next build`.
process.env.NEXT_TELEMETRY_DISABLED = "1";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // 'standalone' produces a self-contained Node server in .next/standalone
  // with only the runtime deps it actually uses. The Dockerfile copies
  // that subtree (instead of node_modules) for a much smaller runtime image.
  output: "standalone",
  // Node.js runs it before the server, so nothing imports it.
  outputFileTracingIncludes: { "/*": ["./preload.mjs"] },
  typedRoutes: true,
  // A link waits for its page, and only then does anything change. With what was fetched in
  // advance, which for our pages is only their names, Next.js goes on to the new page first and
  // asks for its content afterwards. If that fails, it stays between the two: see
  // src/lib/failed-pages.ts.
  experimental: { staleTimes: { static: 0 } },
  // ESLint runs separately via `pnpm lint` (with the workspace import resolver
  // properly configured). Skipping during `next build` keeps Next from
  // re-running ESLint with its own resolver, which can't see workspace links.
  eslint: {
    ignoreDuringBuilds: true,
  },
  // We import workspace packages directly (TS source) — Next must transpile them.
  transpilePackages: [
    "@familia/copy",
    "@familia/domain",
    "@familia/records",
    "@familia/sdk",
    "@familia/tokens",
    "@familia/ui-web",
  ],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // Other sites learn nothing. Not "no-referrer": with it, some browsers
          // send "Origin: null" from our own pages, and the API refuses that.
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      // The only two that scan a code. A browser keeps the policy of the page that it loaded,
      // so links to and from them load a new one (lib/new-page-link.tsx).
      ...["/join", "/setup/family"].map((source) => ({
        source,
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
        ],
      })),
      {
        // Its address holds a secret at first. The page's own requests still say
        // where they come from, because scripts send Origin in every case.
        source: "/undo-second-step",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        // Someone's emergency card, by a secret after the "#". Nobody may keep or list it.
        source: "/e",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        // What someone shows a doctor, likewise.
        source: "/d",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
