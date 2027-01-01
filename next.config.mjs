import { env } from "./src/env/server.mjs";

/**
 * @template {import('next').NextConfig} T
 * @param {T} config - A generic parameter that flows through to the return type
 * @constraint {{import('next').NextConfig}}
 */
function defineNextConfig(config) {
  return config;
}

export default defineNextConfig({
  reactStrictMode: true,
  experimental: {
    scrollRestoration: true,
    // Parallel build workers can time out when they open the same SQLite test database.
    ...(env.TURSO_DATABASE_URL === "file:./test.db" ? { cpus: 1 } : {}),
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/:path((?!(?:api|_next)(?:/|$)).*)",
        has: [{ type: "host", value: "naked-extra-crispy\\.vercel\\.app" }],
        destination: "https://nakedextracrispy.com/:path",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/sitemap.xml",
        destination: "/api/sitemap",
      },
    ];
  },
});
