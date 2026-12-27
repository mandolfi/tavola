import type { RetailerId } from "./core";

/**
 * Retailer reality (verified 2026-12-27, CR20-24):
 * - Picnic: real cart via the unofficial `picnic-api` library with the
 *   user's own connected account (see src/lib/picnic.ts + /api/picnic).
 * - Knuspr: official MCP at mcp.knuspr.de, but unauthenticated initialize
 *   returns 401 (OAuth required) — no public prices without an account.
 * - REWE: public shop search returns products with empty article lists
 *   (no prices without market/session); cart needs a logged-in browser.
 * No estimated prices, factors, delivery fees or minimum orders anywhere:
 * a total is shown only when a retailer actually returned it.
 */
export const SHOP_URLS: Record<RetailerId, string> = {
  picnic: "https://www.picnic.app/de/",
  knuspr: "https://www.knuspr.de/",
  rewe: "https://www.rewe.de/shop/",
};
