// Start the next week from a clean slate: a new menu that avoids last week's
// dishes, and no leftover shopping marks. Family, pantry, fixed meals and
// recipes stay.
import { generatePlan, slotVariants } from "./core";
import type { HouseholdState } from "./state";

export function newWeek(
  state: HouseholdState, weatherByDay?: Parameters<typeof generatePlan>[0]["weatherByDay"],
): HouseholdState {
  const settings = { ...state.settings, seed: state.settings.seed + 1 };
  return {
    ...state, settings, accepted: false, purchases: {}, checked: [], packOverrides: {}, customItems: [],
    slots: generatePlan({
      persons: state.persons, inventory: state.inventory, settings, fixedMeals: state.fixedMeals,
      avoidRecipeIds: [...new Set(state.slots.flatMap((x) =>
        slotVariants(x, state.persons).map((v) => v.recipeId)))],
      weatherByDay,
    }),
  };
}
