import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  // The bot's container runs the standalone server; the fonts, migrations and share image are read from disk at run time.
  output: "standalone",
  outputFileTracingIncludes: { "/*": ["./assets/fonts/**", "./drizzle/**", "./app/opengraph-image.png"] },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // GitHub profile pictures on the code page.
    remotePatterns: [{ protocol: "https", hostname: "avatars.githubusercontent.com", pathname: "/u/**" }],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
