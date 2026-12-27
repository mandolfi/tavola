import { describe, expect, it } from "vitest";
import { RECIPES } from "../src/lib/recipes";
import {
  generatePlan, slotVariants, type Person, type PlanSettings,
} from "../src/lib/core";
import { demoState } from "../src/lib/state";

const ADULT_INGREDIENTS = [
  "ginger", "curry_paste", "coconut_milk", "olives", "sauerkraut",
  "feta", "shrimp", "mustard", "walnuts", "hummus",
];

describe("CR13 kid-friendly audit", () => {
  it("carrot-ginger-coconut soup is NOT kid food", () => {
    const soup = RECIPES.find((r) => r.id === "carrot-ginger-soup");
    expect(soup).toBeDefined();
    expect(soup!.kidFriendly).toBe(false);
  });

  it("no kid recipe contains adult flavours", () => {
    for (const r of RECIPES.filter((x) => x.kidFriendly)) {
      for (const i of r.ingredients) {
        expect(ADULT_INGREDIENTS, `${r.id} contains ${i.id}`).not.toContain(i.id);
      }
    }
  });

  it("kid lunch/dinner pool is real but sufficient", () => {
    const pool = RECIPES.filter(
      (r) => r.kidFriendly && (r.mealTypes.includes("lunch") || r.mealTypes.includes("dinner")),
    );
    expect(pool.length).toBeGreaterThanOrEqual(20);
    const ids = pool.map((r) => r.id);
    for (const classic of [
      "tomato-basil-spaghetti", "pizza-margherita", "oven-chicken-nuggets",
      "mini-meatballs-mash", "penne-butter-parmesan", "penne-cream-ham",
      "sausage-mash-peas", "kartoffelpuffer-apple",
    ]) expect(ids).toContain(classic);
  });

  it("kids' variants (leftovers included) are always audited kid dishes", () => {
    const base = demoState();
    const persons: Person[] = base.persons.map((p) =>
      p.diets.includes("kid") ? p : p);
    for (const objective of ["balanced", "zeroWaste", "lowCost"] as const) {
      const settings: PlanSettings = { ...base.settings, objective, seed: 11 };
      const slots = generatePlan({
        persons, inventory: base.inventory, settings,
        fixedMeals: base.fixedMeals,
      });
      const kidIds = new Set(persons.filter((p) => p.diets.includes("kid")).map((p) => p.id));
      expect(kidIds.size).toBeGreaterThan(0);
      for (const slot of slots) {
        for (const v of slotVariants(slot, persons)) {
          if (!v.personIds.some((id) => kidIds.has(id))) continue;
          const recipe = RECIPES.find((r) => r.id === v.recipeId);
          expect(recipe, `${objective} ${slot.day}-${slot.meal}`).toBeDefined();
          expect(recipe!.kidFriendly,
            `${objective} day ${slot.day} ${slot.meal}: ${recipe!.id} served to kids`).toBe(true);
        }
      }
    }
  });
});
