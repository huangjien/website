/** @type {import('next').NextConfig} */

const withSerwist = require("@serwist/next").default({
  swSrc: "src/sw.js",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
  register: false,
  exclude: [
    ({ asset }) => {
      const excludeList = [
        /\.map$/,
        /^manifest.*\.js$/,
        /^server\//,
        /^(((app-)?build-manifest|react-loadable-manifest|dynamic-css-manifest)\.json)$/,
      ];
      return excludeList.some((r) => r.test(asset.name));
    },
  ],
});

// const path = require('path')

const securityHeaders = [
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // Next.js 16 defaults to Turbopack. @serwist/next injects a webpack config
  // which triggers a "may need to be migrated to Turbopack" error on boot.
  // Silence it by explicitly opting into Turbopack (project already runs on it).
  turbopack: {},
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.npm_package_version || "dev",
  },
  transpilePackages: ["ahooks"],
  experimental: {
    optimizePackageImports: [
      "react-icons",
      "react-markdown",
      "@radix-ui/react-dialog",
      "@radix-ui/react-dropdown-menu",
      "@radix-ui/react-tabs",
      "@radix-ui/react-tooltip",
      "@radix-ui/react-accordion",
      "@radix-ui/react-avatar",
      "@radix-ui/react-progress",
    ],
  },
  compiler: {
    removeConsole: { exclude: ["error"] },
  },
  images: {
    // Cloudflare Workers have no Next.js image optimizer. With `unoptimized`
    // the `next/image` component renders the original URL, so remote images
    // load directly and the allowlist in `remotePatterns` is not enforced.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "github.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "user-images.githubusercontent.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
        port: "",
        pathname: "/**",
      },
    ],
  },
  async rewrites() {
    return [
      {
        source: "/robots.txt",
        destination: "/api/robots",
      },
    ];
  },
  async redirects() {
    return [
      // Legacy settings page moved under the admin hub (plan:
      // docs/plans/2026-12-06-admin-tabs-implementation-plan.md).
      { source: "/settings", destination: "/admin/settings", permanent: true },
      { source: "/admin", destination: "/admin/settings", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
        ],
      },
      {
        source: "/manifest.json",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, must-revalidate",
          },
        ],
      },
      {
        source: "/:all*(svg|jpg|jpeg|png|gif|webp|ico|woff|woff2|ttf|eot)",
        locale: false,
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/:all*(js|css)",
        locale: false,
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, must-revalidate",
          },
        ],
      },
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        // Page HTML must be revalidated at the edge. Next.js serves it with a
        // one year shared TTL by default, which keeps a Cloudflare edge
        // serving the previous deployment long after a new one went out.
        // The asset files stay immutable because their names carry a hash.
        source: "/:all((?!_next/static).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, s-maxage=60, must-revalidate",
          },
        ],
      },
    ];
  },
};

module.exports = withSerwist(nextConfig);
// module.exports = nextConfig;
