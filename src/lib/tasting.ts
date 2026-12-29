// One new taste a week for the children, next to what they already eat.
import { recipeById, slotVariants, type PlanSlot } from "./core";
import { ingredientById, type IngredientDef } from "./recipes";
import type { HouseholdState } from "./state";

const TASTES = ["zucchini", "cucumber", "bell_pepper", "carrot", "broccoli", "spinach", "cauliflower", "fennel",
  "frozen_peas", "tomato", "sweet_potato", "avocado", "beans", "lentils", "mushroom", "eggplant"];

export function weeklyTasting(state: HouseholdState, slots: PlanSlot[]): IngredientDef | null {
  const cooked = new Set(slots.flatMap((s) => slotVariants(s, state.persons))
    .flatMap((v) => recipeById(v.recipeId)?.ingredients.map((i) => i.id) ?? []));
  const refused = state.persons.filter((p) => p.diets.includes("kid")).flatMap((p) => p.dislikes.map((d) => d.toLowerCase()));
  const options = TASTES.flatMap((id) => ingredientById.get(id) ?? [])
    .filter((i) => !cooked.has(i.id) && !Object.values(i.names).some((n) => refused.includes(n.toLowerCase())));
  return options.length ? options[state.settings.seed % options.length] : null;
}
