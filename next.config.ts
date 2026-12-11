import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    // 3 MiB screenshot cap plus about 128 KB for multipart and form-field overhead. The limit is
    // global to every server action and cannot be set per route; the CSV cap (200 KB) is checked in the action.
    serverActions: { bodySizeLimit: "3200kb" },
  },
  cacheComponents: true,
  // Invite links carry a secret token in the path, so never send it as a Referer.
  async headers() {
    return [
      {
        source: "/join/:token*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
  partialPrefetching: true,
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
