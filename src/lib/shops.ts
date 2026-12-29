// Comparing one need across shops: how many packs of each product cover it
// and what that costs. Pure, shared by the UI and tests.
import type { PicnicProductCandidate } from "./picnic";

export type Unit = "g" | "ml" | "pc";
export type ShopCandidate = PicnicProductCandidate & { url?: string };
export interface Need { toBuy: number; unit: Unit | null; packs: number; key?: string }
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

/** Average grams of one piece, to compare "3 celery" with "500 g". */
export const PIECE_GRAMS: Record<string, number> = {
  cucumber: 400, bell_pepper: 170, eggplant: 300, lettuce: 300, avocado: 200, lemon: 100,
  apple: 180, banana: 120, garlic: 40, celery: 600, leek: 200, cauliflower: 900,
  chili_pepper: 15, ginger: 100, canned_tomato: 400, basil: 30, parsley: 30, croissant: 60, bread_roll: 70, tortilla_wrap: 60,
};

/** Size in the need's unit, or null when the two cannot be compared. */
export function sizeIn(unitQuantity: string, unit: Unit | null, key = ""): number | null {
  const size = parseSize(unitQuantity);
  if (!size || !unit) return null;
  if (size.unit === unit) return size.qty;
  const grams = PIECE_GRAMS[key];
  if (!grams) return null;
  if (size.unit === "g" && unit === "pc") return Math.max(1, Math.round(size.qty / grams));
  if (size.unit === "pc" && unit === "g") return size.qty * grams;
  return null;
}

export function priceFor(candidate: ShopCandidate, need: Need): Priced {
  const size = sizeIn(candidate.unitQuantity, need.unit, need.key);
  const packs = Math.min(20, Math.max(1,
    size ? Math.ceil(need.toBuy / size - 1e-9) : need.packs));
  return {
    packs, cents: packs * candidate.displayPriceCents,
    covered: size ? packs * size : null,
  };
}

// words that turn a food into another product ("Gurke Minze" drink, chili oil)
const OTHER_PRODUCT = ["saft", "drink", "limonade", "wasser", "öl", "olivenöl", "chips", "snack",
  "soße", "sauce", "dressing", "gewürz", "getrocknet", "tee", "eistee", "joghurt", "eis", "minze",
  "aufstrich", "bonbon", "balls", "bites", "salami", "knödel", "shot", "kandiert", "gemahlen",
  "gerebelt", "flocken", "gepufft", "trocken", "kichererbsen", "bowl", "knochen", "shampoo", "duft", "nektar", "sirup", "suppe", "brei", "kekse",
  "seife", "duschgel", "dusche", "creme", "lotion", "maske", "balsam", "spülung", "deo", "kerze", "samen",
  "ostmann", "vanille", "erdbeer", "veggie", "brötchen", "brot", "riegel", "tortellini", "tortelloni", "ravioli"];
// hyphenated words stay together: "Spinat-Parmesan-Knödel" is a dumpling
const words = (s: string) => s.toLowerCase().split(/[^a-zäöüß-]+/).filter(Boolean);
const stem = (w: string) => (w.length > 4 ? w.replace(/(en|n|e|s)$/, "") : w);

/**
 * Sure enough to pick without asking: every word of what we look for is the
 * end of a word of the name (German compounds name the thing last), before
 * any "mit …", nothing says it is another product, and the pack size can be
 * compared with what is needed.
 */
export function isSure(candidate: ShopCandidate, term: string, need: Need): boolean {
  const wanted = words(term.replace(/-/g, " "));
  const full = `${candidate.brand ?? ""} ${candidate.name}`;
  const main = words(full.split(/ mit | und | & /i)[0]).map((w) => stem(w.replace(/(.{4})filet$/, "$1")));
  if (!wanted.length) return false;
  const found = wanted.every((w) => main.some((n) => n.endsWith(stem(w))));
  // German glues words together: an "Abendbrotaufstrich" is a spread too
  const other = words(full).some((n) => !wanted.includes(n) && OTHER_PRODUCT.some((o) =>
    n === o || (o.length >= 5 && n.endsWith(o) && !wanted.some((w) => w.endsWith(o)))));
  return found && !other && (need.unit == null || sizeIn(candidate.unitQuantity, need.unit, need.key) != null);
}

/** The cheapest total among the sure matches; null = the person must choose. */
export function bestOption(candidates: ShopCandidate[], need: Need, term: string) {
  return candidates
    .filter((c) => isSure(c, term, need))
    .map((candidate) => ({ candidate, ...priceFor(candidate, need) }))
    .sort((a, b) => a.cents - b.cents)[0] ?? null;
}

/** Shops do not write "fresh" or "canned" in product names. */
const SHOP_TERMS: Record<string, string> = {
  parmesan: "Parmigiano Reggiano", frozen_pizza: "Pizza Margherita", pork_sausage: "Bratwurst",
  frozen_peas: "Erbsen",
};
export const shopTerm = (id: string | null, de: string) => (id && SHOP_TERMS[id])
  || de.replace(/ in der Dose$/i, "").replace(/^Frische[rs]? /i, "").replace(/ frisch$/i, "");
