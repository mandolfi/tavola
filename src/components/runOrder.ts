// Fill the chosen shop's cart with everything we are sure about.
import type { PurchaseRecord } from "@/lib/grocery";
import type { Shop } from "@/lib/order";
import { bestOption, priceFor, type ShopCandidate } from "@/lib/shops";
import type { ShopRow } from "@/lib/shopping";
import type { HouseholdState } from "@/lib/state";

export type Found = Record<string, ShopCandidate[]>;
export interface Pick { candidate: ShopCandidate; packs: number; cents: number; covered: number | null }

export const needOf = (row: ShopRow) => ({ key: row.key, toBuy: row.toBuy, unit: row.unit, packs: row.packs });
/** Lines an online shop can still take. */
export const orderable = (row: ShopRow) => !row.purchase && row.toBuy > 0 && row.choice !== "skip" && row.choice !== "super";

export async function search(shop: Shop, rows: ShopRow[]): Promise<{ error: null | "blocked" | "failed"; found: Found }> {
  const items = rows.map((r) => ({ key: r.key, searchTermDe: r.searchTermDe, label: r.searchTermDe, packs: r.packs, department: r.department }));
  try {
    const res = await fetch(`/api/${shop}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(shop === "picnic" ? { action: "preview", items } : { items }),
    });
    const data = await res.json().catch(() => ({})) as { lines?: { key: string; candidates: ShopCandidate[] }[]; blocked?: boolean };
    if (!res.ok || !data.lines) return { error: data.blocked ? "blocked" : "failed", found: {} };
    return { error: null, found: Object.fromEntries(data.lines.map((l) => [l.key, l.candidates])) };
  } catch { return { error: "failed", found: {} }; }
}

/** The remembered product, else the cheapest sure one; null = ask or buy by hand. */
export function pickFor(state: HouseholdState, shop: Shop, row: ShopRow, found: Found): Pick | null {
  const candidates = found[row.key] ?? [];
  const saved = state.productMemory[row.key]?.[shop];
  const chosen = saved ? candidates.find((c) => c.id === saved) : null;
  if (chosen) return { candidate: chosen, ...priceFor(chosen, needOf(row)) };
  return bestOption(candidates, needOf(row), row.searchTermDe);
}

export const record = (shop: Shop, row: ShopRow, p: Pick): PurchaseRecord => ({
  status: "picnic", updatedAt: new Date().toISOString(),
  picnic: {
    shop, productId: p.candidate.id, productName: p.candidate.name, packs: p.packs,
    priceCents: p.candidate.displayPriceCents, covered: p.covered ?? row.toBuy,
  },
});

/** Returns the keys the cart accepted. */
export async function addToCart(shop: Shop, lines: { row: ShopRow; pick: Pick }[]) {
  try {
    const res = await fetch(shop === "picnic" ? "/api/picnic" : "/api/knuspr/account", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", selections: lines.map(({ row, pick }) => ({ key: row.key, productId: pick.candidate.id, packs: pick.packs })) }),
    });
    const data = await res.json().catch(() => ({})) as { added?: { key: string }[]; blocked?: boolean };
    return { added: new Set((data.added ?? []).map((a) => a.key)), blocked: Boolean(data.blocked) };
  } catch { return { added: new Set<string>(), blocked: false }; }
}
