// Knuspr product search: the same public, unofficial JSON endpoint the
// knuspr.de website uses. Prices only, no account. Cart filling would need
// the customer's login, which Knuspr does not open to web apps.
import { scoreCandidate } from "./picnic";
import type { ShopCandidate } from "./shops";

const BASE = "https://www.knuspr.de";

interface KnusprProduct {
  productId: number; productName: string; textualAmount?: string; brand?: string | null;
  inStock?: boolean; link?: string; price?: { full?: number }; pricePerUnit?: { full?: number };
  unit?: string; badge?: { slug: string }[]; categories?: { level: number; name: string }[];
}

/** Knuspr's top category for our supermarket departments. */
const AISLE: Record<string, string> = {
  fruit: "Obst & Gemüse", vegetables: "Obst & Gemüse", meatFridge: "Fleisch & Fisch",
  coldCuts: "Wurst & Schinken", frozen: "Tiefkühlprodukte",
  dairyFridge: "Kühlregal", cheese: "Kühlregal", eggs: "Kühlregal",
};

export function parseKnusprProducts(json: unknown, term: string, department = ""): ShopCandidate[] {
  const list = (json as { data?: { productList?: KnusprProduct[] } } | null)?.data?.productList;
  if (!Array.isArray(list)) return [];
  // Sponsored results out; if anything sits in the expected aisle, only that
  // (else "Paprika" picks paprika crisps). Knuspr's own order is the ranking.
  const real = list.filter((p) => p.inStock !== false && typeof p.price?.full === "number"
    && !p.badge?.some((b) => b.slug === "promoted"));
  const aisle = real.filter((p) => p.categories?.some((c) => c.level === 0 && c.name === AISLE[department]));
  const word = term.toLowerCase();
  return (aisle.length ? aisle : real)
    .filter((p) => aisle.length || scoreCandidate(term, p.productName, p.brand ?? null, false) > 0)
    .map((p, rank) => ({
      id: String(p.productId),
      name: p.productName,
      brand: p.brand ?? null,
      unitQuantity: p.textualAmount ?? "",
      displayPriceCents: Math.round(p.price!.full! * 100),
      unitPrice: p.pricePerUnit?.full ? `${p.pricePerUnit.full.toFixed(2)} €/${p.unit ?? ""}` : null,
      boughtBefore: false,
      score: 100 - 4 * rank + (p.productName.toLowerCase().split(/[^a-zäöüß]+/).includes(word) ? 30 : 0),
      url: `${BASE}/${p.link ?? ""}`,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

export async function searchKnuspr(term: string, department = ""): Promise<ShopCandidate[]> {
  const url = `${BASE}/services/frontend-service/search-metadata?search=${encodeURIComponent(term)}`
    + `&offset=0&limit=20&companyId=1&filterData=${encodeURIComponent('{"filters":[]}')}&canCorrect=true`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000), cache: "no-store" });
  if (!res.ok) throw new Error(`knuspr_${res.status}`);
  return parseKnusprProducts(await res.json(), term, department);
}
