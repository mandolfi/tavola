// How long food keeps, guessed from what it is: nobody types expiry dates.
import { catalogById, type ExpiryBucket } from "./catalog";
import { ingredientById } from "./recipes";
import type { InventoryItem } from "./core";

const LEAFY = new Set(["lettuce", "spinach", "rocket", "basil", "parsley", "mushroom", "strawberries"]);
const KEEPS = new Set(["carrot", "potato", "onion", "garlic", "apple", "lemon", "cabbage", "sweet_potato"]);
const categoryOf = (id: string) => catalogById.get(id)?.category ?? ingredientById.get(id)?.category ?? "";

export function shelfDays(id: string, location: InventoryItem["location"]): number {
  if (location === "freezer") return 180;
  const category = String(categoryOf(id));
  if (/meat|fish/.test(category)) return 2;
  if (LEAFY.has(id)) return 4;
  if (KEEPS.has(id)) return 21;
  if (/veg|fruit|produce/.test(category)) return 12;
  if (id === "egg") return 21;
  if (/dairy/.test(category)) return 10;
  if (/bread|bakery/.test(category)) return 4;
  return location === "pantry" ? 365 : 7;
}

export function estimateExpiry(id: string, location: InventoryItem["location"], today = new Date()) {
  const days = shelfDays(id, location);
  const d = new Date(today);
  d.setDate(d.getDate() + days);
  const bucket: ExpiryBucket = days <= 5 ? "thisWeek" : days <= 12 ? "nextWeek" : days <= 30 ? "afterNextWeek" : "longLife";
  return { expiresOn: d.toISOString().slice(0, 10), expiryBucket: bucket };
}

/** Cupboard goods are not counted in grams: they are there, or running out. */
export const isRough = (item: Pick<InventoryItem, "ingredientId" | "location">) =>
  item.location === "pantry" && !/veg|fruit|produce|bread|bakery|meat|fish/.test(String(categoryOf(item.ingredientId)));

/** The stock the shopping list counts on. */
export const countedStock = (inventory: InventoryItem[]): InventoryItem[] =>
  inventory.flatMap((i) => (!isRough(i) ? [i] : i.low ? [] : [{ ...i, qty: 1_000_000, unit: i.unit === "pack" ? "pc" as const : i.unit }]));
