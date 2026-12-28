import { expect, it } from "vitest";
import { ALL_RECIPES } from "../src/lib/core";
import { ingredientById } from "../src/lib/recipes";

it("per-serving quantities match the ingredient's unit", () => {
  const odd = ALL_RECIPES.flatMap((r) => r.ingredients
    .filter((i) => {
      const unit = ingredientById.get(i.id)?.unit;
      return unit === "pc" ? i.qty > 5 : Boolean(unit) && i.qty < 2;
    })
    .map((i) => `${r.id}: ${i.id} ${i.qty}`));
  expect(odd).toEqual([]);
});
