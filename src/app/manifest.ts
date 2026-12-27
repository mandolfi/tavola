import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tavola", short_name: "Tavola",
    description: "Weekly family meal planning with optimized grocery carts.",
    // "/" resolves to the saved language via proxy — never hardcode /en.
    start_url: "/", display: "standalone",
    background_color: "#FBF4E6", theme_color: "#234434",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
