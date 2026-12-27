import { compareRetailers, type RetailerId, type ShoppingItem } from "./core";

/**
 * Retailer adapter architecture.
 *
 * - Knuspr runs an OFFICIAL MCP server (https://mcp.knuspr.de/mcp):
 *   public product search; cart actions require the user's own Knuspr
 *   account authorization. The client below is the integration point;
 *   auth flow must be verified with a real account before enabling.
 * - Picnic and REWE publish NO official public API. We do not scrape or
 *   use unofficial endpoints: their carts stay estimated + handoff only.
 * - Tavola never stores supermarket passwords and never places orders.
 */
export interface RetailerAdapter {
  id: RetailerId;
  mode: "estimated" | "live";
  /** Prepare a cart summary for handoff. Never orders. */
  prepareCart(items: ShoppingItem[]): Promise<{ summary: string; handoffUrl: string }>;
}

const SHOP_URLS: Record<RetailerId, string> = {
  picnic: "https://www.picnic.app/de/",
  knuspr: "https://www.knuspr.de/",
  rewe: "https://www.rewe.de/shop/",
};

function estimatedAdapter(id: RetailerId): RetailerAdapter {
  return {
    id,
    mode: "estimated",
    async prepareCart(items) {
      const comparison = compareRetailers(items);
      const cart = comparison.carts.find((c) => c.retailer.id === id)!;
      return {
        summary: `${cart.retailer.name}: ${items.filter((i) => i.packs > 0).length} items, estimated total €${cart.total.toFixed(2)} (incl. delivery €${cart.deliveryFee.toFixed(2)})`,
        handoffUrl: SHOP_URLS[id],
      };
    },
  };
}

/**
 * Knuspr MCP client (official). Disabled until KNUSPR_MCP_URL is set AND the
 * account authorization flow is verified end-to-end with a real account.
 * Falls back to estimated comparison + handoff.
 */
export const knusprAdapter: RetailerAdapter = {
  id: "knuspr",
  mode: process.env.KNUSPR_MCP_URL ? "estimated" : "estimated",
  async prepareCart(items) {
    // TODO(launch): call MCP tools (search_products / cart) with the user's
    // authorized session, map ingredient -> product, fill cart, return
    // handoff. Until auth is verified this stays estimated on purpose.
    return estimatedAdapter("knuspr").prepareCart(items);
  },
};

export const ADAPTERS: Record<RetailerId, RetailerAdapter> = {
  picnic: estimatedAdapter("picnic"),
  knuspr: knusprAdapter,
  rewe: estimatedAdapter("rewe"),
};

export { SHOP_URLS };
