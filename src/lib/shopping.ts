// The two shopping lists. One row per ingredient: what is needed, what comes
// from home, where the rest is bought. Pure, shared by both screens.
import { ingredientById } from "./recipes";
import { shopTerm } from "./shops";
import { countedStock } from "./shelf";
import { catalogById } from "./catalog";
import { buildGroceryPlan, type DepartmentId, type DishRef, type PurchaseRecord } from "./grocery";
import type { HouseholdState } from "./state";
import type { PlanSlot } from "./core";

export type Choice = "picnic" | "knuspr" | "super" | "skip";

export interface ShopRow {
  key: string;
  ingredientId: string | null;
  label: string | null;
  searchTermDe: string;
  department: DepartmentId;
  unit: "g" | "ml" | "pc" | null;
  needed: number | null;
  /** quantity at home that this need could use */
  stock: number;
  useHome: boolean;
  fromHome: number;
  toBuy: number;
  packs: number;
  packSize: number;
  choice: Choice | null;
  purchase?: PurchaseRecord;
  dishes: DishRef[];
}

export function shopRows(state: HouseholdState, slots: PlanSlot[], today = new Date()): ShopRow[] {
  const since = today.getTime() - 6 * 24 * 3600 * 1000;
  const plan = buildGroceryPlan({
    slots, persons: state.persons, inventory: countedStock(state.inventory), fixedMeals: state.fixedMeals,
    customItems: state.customItems, packOverrides: state.packOverrides,
  });
  return plan.items.map((item) => {
    const record = state.purchases[item.key];
    const purchase = record && !(Date.parse(record.updatedAt) < since) ? record : undefined;
    const useHome = !state.noHome[item.key];
    const stock = item.fromHome;
    const fromHome = useHome ? stock : 0;
    const short = (item.needed ?? 0) - fromHome;
    // a crumb short (0.3 g) is nothing to buy
    const toBuy = item.textual ? 1 : short < (item.unit === "pc" ? 0.05 : 1) ? 0 : Math.round(short * 10) / 10;
    const packSize = item.packSize ?? 1;
    return {
      key: item.key, ingredientId: item.ingredientId, label: item.label,
      searchTermDe: shopTerm(item.ingredientId, (item.ingredientId
        ? ingredientById.get(item.ingredientId)?.names.de ?? catalogById.get(item.ingredientId)?.names.de
        : item.label) ?? item.key),
      department: item.department, unit: item.ingredientId ? item.unit : null,
      needed: item.needed, stock, useHome, fromHome, toBuy,
      packs: toBuy > 0 ? Math.max(1, Math.ceil(toBuy / packSize - 1e-9)) : 0, packSize,
      choice: state.shopChoice[item.key] ?? null, purchase, dishes: item.dishes,
    };
  });
}

export type RowStatus =
  | "picnic" | "knuspr" | "bought" | "skip" | "home" | "toOrder" | "toBuy";

export function rowStatus(row: ShopRow): RowStatus {
  if (row.purchase?.status === "picnic") return row.purchase.picnic?.shop === "knuspr" ? "knuspr" : "picnic";
  if (row.purchase) return "bought";
  if (row.choice === "skip") return "skip";
  if (row.toBuy <= 0) return "home";
  return row.choice === "picnic" || row.choice === "knuspr" ? "toOrder" : "toBuy";
}

export const isChecked = (status: RowStatus) => status !== "toBuy" && status !== "toOrder";

/** "Da comprare": everything for the supermarket, ticked or not. */
export const isSupermarketRow = (row: ShopRow) => {
  const status = rowStatus(row);
  return status === "toBuy" || status === "bought";
};

/** What arrived or was bought, in the row's unit, for adding to the pantry. */
export function boughtQty(row: ShopRow): number {
  const covered = row.purchase?.picnic?.covered;
  if (covered) return covered;
  const toBuy = row.toBuy || row.needed || 1;
  return row.unit ? Math.ceil(toBuy / row.packSize - 1e-9) * row.packSize : toBuy;
}

/** Ingredients each recipe is made without this week. */
export function skippedIngredients(state: HouseholdState): Set<string> {
  return new Set(Object.entries(state.shopChoice).filter(([, c]) => c === "skip").map(([k]) => k));
}

/** The four columns of the list: needed, taken from home, ordered online, still to buy. */
export function rowColumns(row: ShopRow) {
  const status = rowStatus(row);
  const online = status === "picnic" || status === "knuspr" ? boughtQty(row) : 0;
  // once delivered, what was ordered is in the pantry too: do not count it twice
  const home = row.purchase?.stocked ? Math.min(row.fromHome, Math.max(0, (row.needed ?? 0) - online)) : row.fromHome;
  const buy = status === "bought" ? boughtQty(row) : online || status === "skip" ? 0 : row.toBuy;
  return { needed: row.needed ?? 0, home, online, buy };
}
