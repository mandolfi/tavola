// What is at home: eating takes from it, shopping adds to it, the weekly check
// corrects it.
import { STAPLE_IDS, lotsCovering, stockLots, type InventoryItem, type MealType, type Person, type FixedMeal, type PlanSlot } from "./core";
import { catalogById, expiryDateFor, type ExpiryBucket } from "./catalog";
import { collectDishNeeds } from "./grocery";
import { ingredientById } from "./recipes";

export interface Taken { item: InventoryItem; qty: number }
export interface Need { ingredientId: string; qty: number }

const round = (n: number) => Math.round(n * 100) / 100;
export const mealKey = (day: number, meal: MealType) => `${day}-${meal}`;

/** Ingredients eaten at one meal; breakfasts are one weekly block. */
export function mealNeeds(
  slots: PlanSlot[], persons: Person[], fixedMeals: FixedMeal[],
  only: (day: number, meal: MealType) => boolean,
): Need[] {
  return collectDishNeeds(slots, persons, fixedMeals)
    .filter((d) => only(d.dish.day, d.dish.meal))
    .flatMap((d) => d.needs);
}

/** Take the needs out of the pantry; what is missing is simply not taken. */
export function consume(inventory: InventoryItem[], needs: Need[]): { inventory: InventoryItem[]; taken: Taken[] } {
  const lots = stockLots(inventory).lots.map((l) => ({ ...l }));
  for (const need of needs) {
    if (STAPLE_IDS.has(need.ingredientId)) continue;
    let left = need.qty;
    for (const lot of lotsCovering(lots, need.ingredientId)) {
      if (left <= 0) break;
      const take = Math.min(left, lot.remaining);
      lot.remaining -= take;
      left -= take;
    }
  }
  const used = new Map(lots.filter((l) => l.qty - l.remaining > 1e-6).map((l) => [l.itemId, l]));
  const taken: Taken[] = [];
  const out = inventory.flatMap((item) => {
    const lot = used.get(item.id);
    if (!lot) return [item];
    const rest = round(item.qty * (lot.remaining / lot.qty));
    taken.push({ item, qty: round(item.qty - rest) });
    return rest > 0.01 ? [{ ...item, qty: rest }] : [];
  });
  return { inventory: out, taken };
}

/** Undo of `consume`. */
export function putBack(inventory: InventoryItem[], taken: Taken[]): InventoryItem[] {
  let out = inventory;
  for (const { item, qty } of taken) {
    out = out.some((i) => i.id === item.id)
      ? out.map((i) => (i.id === item.id ? { ...i, qty: round(i.qty + qty) } : i))
      : [...out, { ...item, qty }];
  }
  return out;
}

function bucketFor(ingredientId: string): { location: InventoryItem["location"]; bucket: ExpiryBucket } {
  const entry = catalogById.get(ingredientId);
  const location = entry?.location ?? "pantry";
  const fresh = entry && ["vegetables", "meat", "fish", "bread"].includes(entry.category);
  return {
    location,
    bucket: location === "freezer" ? "afterNextWeek" : location === "pantry" ? (fresh ? "thisWeek" : "longLife")
      : fresh ? "thisWeek" : "nextWeek",
  };
}

export interface Arrival { ingredientId: string | null; name: string; qty: number; unit: "g" | "ml" | "pc" | null }

export function addToPantry(inventory: InventoryItem[], arrivals: Arrival[], today = new Date()): InventoryItem[] {
  let out = inventory;
  arrivals.forEach((a, n) => {
    if (!(a.qty > 0)) return;
    const id = a.ingredientId ?? "";
    const unit = a.unit ?? ingredientById.get(id)?.unit ?? "pc";
    const { location, bucket } = bucketFor(id);
    const expiresOn = expiryDateFor(bucket, today);
    const twin = out.find((i) => i.ingredientId === id && (id || i.name === a.name)
      && i.unit === unit && i.location === location && i.expiresOn === expiresOn);
    out = twin
      ? out.map((i) => (i === twin ? { ...i, qty: round(i.qty + a.qty) } : i))
      : [...out, {
        id: `in-${today.getTime().toString(36)}-${n}`, ingredientId: id, name: a.name,
        qty: round(a.qty), unit, location, expiresOn, expiryBucket: bucket,
      }];
  });
  return out;
}

/** One line per food for the weekly check. */
export interface StockLine { key: string; ingredientId: string; name: string; unit: InventoryItem["unit"]; qty: number }

export const stockKey = (i: Pick<InventoryItem, "ingredientId" | "name" | "unit">) =>
  `${i.ingredientId || i.name.trim().toLowerCase()}|${i.unit}`;

export function stockLines(inventory: InventoryItem[]): StockLine[] {
  const lines = new Map<string, StockLine>();
  for (const i of inventory) {
    const key = stockKey(i);
    const line = lines.get(key);
    if (line) line.qty = round(line.qty + i.qty);
    else lines.set(key, { key, ingredientId: i.ingredientId, name: i.name, unit: i.unit, qty: i.qty });
  }
  return [...lines.values()];
}

/** Set the total of one food: less is taken from what expires first. */
export function setStock(inventory: InventoryItem[], key: string, qty: number, fallback?: StockLine): InventoryItem[] {
  const items = inventory.filter((i) => stockKey(i) === key)
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  if (!items.length) {
    return fallback && qty > 0
      ? addToPantry(inventory, [{ ingredientId: fallback.ingredientId || null, name: fallback.name, qty, unit: fallback.unit === "pack" ? "pc" : fallback.unit }])
      : inventory;
  }
  let diff = qty - items.reduce((a, i) => a + i.qty, 0);
  const next = new Map<string, number>(items.map((i) => [i.id, i.qty]));
  if (diff > 0) next.set(items[items.length - 1].id, items[items.length - 1].qty + diff);
  for (const item of items) {
    if (diff >= 0) break;
    const take = Math.min(item.qty, -diff);
    next.set(item.id, item.qty - take);
    diff += take;
  }
  return inventory.flatMap((i) => {
    const q = next.get(i.id);
    if (q === undefined) return [i];
    return q > 0.001 ? [{ ...i, qty: round(q) }] : [];
  });
}
