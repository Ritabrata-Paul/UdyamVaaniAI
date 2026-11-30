import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "UdyamVaani AI",
    short_name: "UdyamVaani",
    description: "Manage your shop in your own language.",
    start_url: "/workspace",
    scope: "/",
    display: "standalone",
    background_color: "#f4f7f3",
    theme_color: "#153b2e",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}

