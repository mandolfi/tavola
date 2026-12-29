// The online order: filled when the menu is approved, confirmed when it arrives.
import { addToPantry, type Arrival } from "./pantry";
import type { PurchaseRecord } from "./grocery";
import type { HouseholdState } from "./state";

export type Shop = "picnic" | "knuspr";

export const placeOrder = (
  state: HouseholdState, shop: Shop, purchases: Record<string, PurchaseRecord>,
): HouseholdState => ({
  ...state,
  purchases: { ...state.purchases, ...purchases },
  order: Object.keys(purchases).length ? { shop, at: new Date().toISOString() } : state.order,
});

/** Keys of the lines that are part of the order still on its way. */
export const orderedKeys = (state: HouseholdState) =>
  Object.entries(state.purchases).filter(([, p]) => p.status === "picnic" && !p.stocked).map(([k]) => k);

/** What arrived goes into the pantry; the rest goes back on the list. */
export function confirmArrival(state: HouseholdState, arrived: (Arrival & { key: string })[], today = new Date()): HouseholdState {
  const here = new Set(arrived.map((a) => a.key));
  const purchases = { ...state.purchases };
  for (const key of orderedKeys(state)) {
    if (here.has(key)) purchases[key] = { ...purchases[key], stocked: true };
    else delete purchases[key];
  }
  return { ...state, purchases, order: null, inventory: addToPantry(state.inventory, arrived, today) };
}
