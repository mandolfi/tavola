/**
 * Mediterranean kitchen photography: Unsplash (free licence), served from
 * the Unsplash CDN (images.unsplash.com) so the repo stays text-only.
 * Full source slugs are in the URLs below (photo-<id>-<hash>).
 */
const u = (slug: string, w = 1200) =>
  `https://images.unsplash.com/photo-${slug}?auto=format&fit=crop&w=${w}&q=80`;

export const IMAGES = {
  hero: { src: u("1504754524776-8f4f37790ca0", 1600), alt: "Overhead view of a warm Mediterranean table full of shared dishes" },
  pasta: { src: u("1593253787226-567eda4ad32d"), alt: "Spaghetti with pesto sauce and cherry tomatoes" },
  salad: { src: u("1512621776951-a57141f2eefd"), alt: "Colorful vegetable salad bowls seen from above" },
  market: { src: u("1488459716781-31db52582fe9"), alt: "Colorful fresh vegetables at a market stall" },
  cooking: { src: u("1606787366850-de6330128bfc"), alt: "Hands cooking vegetables in a pan in a home kitchen" },
  oliveOil: { src: u("1474979266404-7eaacbcd87c5"), alt: "Glass bottle of olive oil with fresh olives" },
  salmon: { src: u("1467003909585-2f8a72700288"), alt: "Plated salmon dish with herbs and vegetables" },
  breakfast: { src: u("1493770348161-369560ae357d"), alt: "Breakfast plate with toast, eggs and coffee from above" },
  pantry: { src: u("1556911220-e15b29be8c8f"), alt: "Kitchen canisters and pantry jars on a counter" },
  pizza: { src: u("1513104890138-7c749659a591"), alt: "Whole pizza seen from above on a wooden table" },
  spices: { src: u("1596040033229-a9821ebd058d"), alt: "Colorful spice jars arranged in a row" },
  dessert: { src: u("1551024506-0bccd828d307"), alt: "Chocolate desserts served in small glass jars" },
  bread: { src: u("1509440159596-0249088772ff"), alt: "Rustic artisan bread loaves" },
};
