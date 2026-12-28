import { describe, expect, it } from "vitest";
import { addEater, allRecipes, slotVariants, type PlanSlot } from "../src/lib/core";
import { demoState } from "../src/lib/state";

const persons = demoState().persons;
const [p1, p2, p3] = persons.map((p) => p.id);
const [A, B] = allRecipes().map((r) => r.id);
const slots: PlanSlot[] = [{
  day: 1, meal: "dinner", recipeId: A, locked: false, skipped: false, servingsOverride: null, leftover: false,
  variants: [{ personIds: [p1], recipeId: A }, { personIds: [p2, p3], recipeId: B }],
}];

describe("adding a person to a dish", () => {
  it("moves them from their dish to this one and keeps it on regeneration", () => {
    const [first, second] = slotVariants(addEater(slots, persons, 1, "dinner", [p1], p2)[0], persons);
    expect(first).toMatchObject({ personIds: [p1, p2], recipeId: A, manual: true });
    expect(second).toMatchObject({ personIds: [p3], recipeId: B });
  });
  it("drops the dish nobody eats any more", () => {
    const once = addEater(slots, persons, 1, "dinner", [p1], p2);
    const twice = addEater(once, persons, 1, "dinner", [p1, p2], p3);
    expect(slotVariants(twice[0], persons)).toHaveLength(1);
  });
});
