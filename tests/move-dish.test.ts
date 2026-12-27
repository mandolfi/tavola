import { describe, expect, it } from "vitest";
import {
  allRecipes, moveVariantSwap, recipeAllowed, slotVariants, type PlanSlot,
} from "../src/lib/core";
import { demoState } from "../src/lib/state";

const persons = demoState().persons.map((p) => ({ ...p, diets: [], allergies: [], dislikes: [] }));
const [p1, p2, p3] = persons.map((p) => p.id);
const [A, B, C] = allRecipes().filter((r) => r.kidFriendly && recipeAllowed(r, persons)).map((r) => r.id);

const slot = (day: number, variants: { personIds: string[]; recipeId: string }[]): PlanSlot => ({
  day, meal: "dinner", recipeId: variants[0].recipeId, variants,
  locked: false, skipped: false, servingsOverride: null, leftover: false,
});
const dishOf = (slots: PlanSlot[], day: number, person: string) =>
  slotVariants(slots.find((s) => s.day === day)!, persons).find((v) => v.personIds.includes(person))?.recipeId;

describe("moving a dish when the two evenings are grouped differently", () => {
  const slots = [
    slot(1, [{ personIds: [p1, p2], recipeId: A }, { personIds: [p3], recipeId: C }]),
    slot(2, [{ personIds: [p1], recipeId: B }, { personIds: [p2, p3], recipeId: C }]),
  ];
  const result = moveVariantSwap(slots, persons, [], { day: 1, meal: "dinner" }, 2, [p1, p2]);

  it("moves the dish with its eaters", () => {
    expect(result.error).toBeUndefined();
    expect(dishOf(result.slots, 2, p1)).toBe(A);
    expect(dishOf(result.slots, 2, p2)).toBe(A);
  });
  it("gives each of them what they had on the other evening", () => {
    expect(dishOf(result.slots, 1, p1)).toBe(B);
    expect(dishOf(result.slots, 1, p2)).toBe(C);
  });
  it("leaves everyone else alone", () => {
    expect(dishOf(result.slots, 1, p3)).toBe(C);
    expect(dishOf(result.slots, 2, p3)).toBe(C);
  });
});
