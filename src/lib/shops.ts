// Comparing one need across shops: how many packs of each product cover it
// and what that costs. Pure, shared by the UI and tests.
import type { PicnicProductCandidate } from "./picnic";

export type Unit = "g" | "ml" | "pc";
export type ShopCandidate = PicnicProductCandidate & { url?: string };
export interface Need { toBuy: number; unit: Unit | null; packs: number }
/** covered = quantity bought in the need's unit; null when not comparable */
export interface Priced { packs: number; cents: number; covered: number | null }

const FACTOR: Record<string, [Unit, number]> = {
  g: ["g", 1], kg: ["g", 1000], ml: ["ml", 1], cl: ["ml", 10], l: ["ml", 1000],
  stk: ["pc", 1], "stück": ["pc", 1], st: ["pc", 1], er: ["pc", 1],
};

export function parseSize(text: string): { qty: number; unit: Unit } | null {
  const m = text.toLowerCase().match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l|stück|stk|st|er)(?![a-zäöü])/);
  if (!m) return null;
  const [unit, factor] = FACTOR[m[3]];
  const qty = Number(m[2].replace(",", ".")) * factor * Number(m[1] ?? 1);
  return qty > 0 ? { qty, unit } : null;
}

export function priceFor(candidate: ShopCandidate, need: Need): Priced {
  const size = parseSize(candidate.unitQuantity);
  const comparable = size && size.unit === need.unit;
  const packs = Math.min(20, Math.max(1,
    comparable ? Math.ceil(need.toBuy / size.qty - 1e-9) : need.packs));
  return {
    packs, cents: packs * candidate.displayPriceCents,
    covered: comparable ? packs * size.qty : null,
  };
}

/** Among the good matches: comparable size first, then cheapest total. */
export function bestOption(candidates: ShopCandidate[], need: Need) {
  if (!candidates.length) return null;
  const top = Math.max(...candidates.map((c) => c.score));
  return candidates
    .filter((c) => c.score >= top * 0.75)
    .map((candidate) => ({ candidate, ...priceFor(candidate, need) }))
    .sort((a, b) => Number(a.covered == null) - Number(b.covered == null) || a.cents - b.cents)[0];
}
