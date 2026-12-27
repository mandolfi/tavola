import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tavola", short_name: "Tavola",
    description: "Il menu della settimana e la spesa per la famiglia.",
    start_url: "/", display: "standalone",
    background_color: "#F9F4E8", theme_color: "#2D4335",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
