import { ingredientById, STAPLES, type Ingredient } from "./ingredients";
import type { Channel, Plan, State } from "./types";

export interface Line {
  id: string;
  ingredient: Ingredient;
  need: number;
  fromHome: number;
  buy: number;
  packs: number;
  channel: Channel;
}

const round = (n: number) => Math.round(n * 10) / 10;
const portions = (state: State, ids: string[]) =>
  state.people.filter((p) => ids.includes(p.id)).reduce((a, p) => a + p.portion, 0);

/** Everything the week eats: dinners (with leftovers) and breakfasts. */
export function needs(state: State, plan: Plan): Map<string, number> {
  const out = new Map<string, number>();
  const add = (id: string, qty: number) => { if (qty > 0) out.set(id, (out.get(id) ?? 0) + qty); };
  for (const meal of plan.meals) {
    for (const part of meal.parts) {
      const dish = state.dishes.find((d) => d.id === part.dishId);
      // leftovers are cooked, and therefore bought, with the evening before
      if (!dish) continue;
      for (const a of dish.ingredients) add(a.id, a.qty * portions(state, part.people));
    }
  }
  for (const person of state.people) for (const a of person.breakfast) add(a.id, a.qty * 7);
  return out;
}

/** Fresh food is bought on Saturday, the rest is delivered. */
export const defaultChannel = (i: Ingredient): Channel =>
  i.aisle === "produce" || i.aisle === "meatFish" || i.aisle === "bakery" ? "shop" : "picnic";

const AISLES = ["produce", "meatFish", "dairy", "bakery", "frozen", "pantry", "drinks", "household"];

export function shoppingList(state: State, plan: Plan): { lines: Line[]; staples: Line[] } {
  const lines: Line[] = [], staples: Line[] = [];
  for (const [id, need] of needs(state, plan)) {
    const ingredient = ingredientById.get(id);
    if (!ingredient) continue;
    const home = state.pantry.filter((i) => i.ingredient === id).reduce((a, i) => a + i.qty, 0);
    const fromHome = Math.min(home, need);
    const buy = need - fromHome;
    const line: Line = {
      id, ingredient, need: round(need), fromHome: round(fromHome), buy: round(buy),
      packs: buy > 0 ? Math.ceil(buy / ingredient.pack - 1e-9) : 0,
      channel: state.channel[id] ?? defaultChannel(ingredient),
    };
    if (STAPLES.has(id)) { if (!home) staples.push(line); }
    else if (line.packs > 0) lines.push(line);
  }
  const order = (l: Line) => AISLES.indexOf(l.ingredient.aisle);
  lines.sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id));
  return { lines, staples };
}
