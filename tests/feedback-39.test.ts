// CR39 — lock button on cards instead of "Move": toggleVariantPin
// flips the manual pin; locked dishes survive regeneration.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  generatePlan, slotVariants, toggleVariantPin, type PlanSlot,
} from "../src/lib/core";
import { demoState } from "../src/lib/state";

const slot = (day: number, meal: PlanSlot["meal"], recipeId: string,
  personIds: string[], extra: Partial<PlanSlot> = {}): PlanSlot => ({
  day, meal, recipeId, locked: false, skipped: false,
  servingsOverride: null, leftover: false,
  variants: [{ personIds, recipeId }], ...extra,
});

describe("CR39 lock toggle", () => {
  it("locks then unlocks the same variant, others untouched", () => {
    const state = demoState();
    const [a, b] = state.persons;
    const plan = [
      slot(2, "dinner", "dish-a", [a.id]),
      slot(2, "lunch", "dish-b", [b.id]),
    ];
    const locked = toggleVariantPin(plan, 2, "dinner", [a.id]);
    expect(locked[0].variants![0].manual).toBe(true);
    expect(locked[1].variants![0].manual).toBeFalsy();
    const unlocked = toggleVariantPin(locked, 2, "dinner", [a.id]);
    expect(unlocked[0].variants![0].manual).toBeFalsy();
  });

  it("leftover variants cannot be locked", () => {
    const state = demoState();
    const ids = [state.persons[0].id];
    const plan = [slot(4, "lunch", "dish-x", ids, {
      leftover: true,
      variants: [{
        personIds: ids, recipeId: "dish-x", leftover: true,
        leftoverFrom: { day: 3, meal: "dinner" },
      }],
    })];
    const out = toggleVariantPin(plan, 4, "lunch", ids);
    expect(out[0].variants![0].manual).toBeFalsy();
  });

  it("a card-locked dish survives regeneration", () => {
    const state = demoState();
    const plan = generatePlan({
      persons: state.persons, inventory: state.inventory,
      settings: state.settings, fixedMeals: state.fixedMeals,
    });
    const target = plan.find((s) => s.meal === "dinner" && !s.fixedMealId
      && slotVariants(s, state.persons).some((v) => !v.leftover))!;
    const variant = slotVariants(target, state.persons)
      .find((v) => !v.leftover)!;
    const locked = toggleVariantPin(
      plan, target.day, target.meal, variant.personIds);
    const regenerated = generatePlan({
      persons: state.persons, inventory: state.inventory,
      settings: { ...state.settings, seed: state.settings.seed + 7 },
      existing: locked, fixedMeals: state.fixedMeals,
    });
    const after = regenerated.find(
      (s) => s.day === target.day && s.meal === target.meal)!;
    expect(slotVariants(after, state.persons).some(
      (v) => v.recipeId === variant.recipeId && v.manual)).toBe(true);
  });

  it("no Move button on cards; centred lock in grid and list", () => {
    const grid = readFileSync("src/components/WeekGrid.tsx", "utf8");
    const app = readFileSync("src/components/TavolaApp.tsx", "utf8");
    expect(grid).not.toContain("week.moveTo");
    expect(grid).toContain("data-lock-button");
    expect(grid).toContain("justify-center");
    expect(app).toContain("LockButton");
    const i18n = readFileSync("src/lib/i18n.ts", "utf8");
    expect(i18n.match(/"pin\.lock"/g)).toHaveLength(3);
    expect(i18n.match(/"pin\.unlock"/g)).toHaveLength(3);
  });
});
