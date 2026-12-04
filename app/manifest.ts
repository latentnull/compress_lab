import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "File Compression Lab",
    short_name: "Compression Lab",
    description: "In-browser compression algorithms, visualizers, archive inspector, and format-aware optimization.",
    start_url: "/",
    display: "standalone",
    background_color: "#050507",
    theme_color: "#1b4dff",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
