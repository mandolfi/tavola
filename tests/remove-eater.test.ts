import { describe, expect, it } from "vitest";
import { removeEater, slotVariants, type Person, type PlanSlot } from "../src/lib/core";
import { demoState } from "../src/lib/state";

const persons: Person[] = demoState().persons;
const [a, b] = persons.map((p) => p.id);
const slot = (variants: PlanSlot["variants"]): PlanSlot => ({
  day: 0, meal: "dinner", recipeId: variants![0].recipeId, variants,
  locked: false, skipped: false, servingsOverride: null, leftover: false,
});

describe("removing a person from a dish", () => {
  it("keeps the dish for the others", () => {
    const [out] = removeEater([slot([{ personIds: [a, b], recipeId: "sausage-mash-peas" }])], persons, 0, "dinner", [a, b], b);
    expect(slotVariants(out, persons)).toMatchObject([{ personIds: [a], manual: true }]);
  });
  it("leaves the meal empty when the last one is removed", () => {
    const [out] = removeEater([slot([{ personIds: [a], recipeId: "sausage-mash-peas" }])], persons, 0, "dinner", [a], a);
    expect(out).toMatchObject({ variants: [], recipeId: null, skipped: true });
    expect(slotVariants(out, persons)).toEqual([]);
  });
});
