// CR30 — mobile week navigation logic.
import { describe, expect, it } from "vitest";
import {
  cellState, clampDay, dayHasFixed, dayPreparations, moveTargetDays,
  swipeDay, todayIndex,
} from "../src/lib/week-nav";
import type { PlanSlot } from "../src/lib/core";

const slot = (over: Partial<PlanSlot>): PlanSlot => ({
  day: 0, meal: "dinner", recipeId: null, locked: false, skipped: false,
  servingsOverride: null, leftover: false, ...over,
});

describe("CR30 week navigation", () => {
  it("todayIndex maps Monday=0 .. Sunday=6", () => {
    // 2026-12-28 is a Monday, 2027-01-03 a Sunday.
    expect(todayIndex(new Date(2026, 11, 28))).toBe(0);
    expect(todayIndex(new Date(2027, 0, 3))).toBe(6);
    expect(todayIndex(new Date(2026, 11, 27))).toBe(6); // Sunday
  });

  it("swipe changes day only on a clearly horizontal gesture", () => {
    expect(swipeDay(2, -80, 10)).toBe(3); // swipe left -> next day
    expect(swipeDay(2, 80, -10)).toBe(1); // swipe right -> previous
    expect(swipeDay(2, -30, 0)).toBe(2); // too short
    expect(swipeDay(2, -80, 90)).toBe(2); // mostly vertical scroll
    expect(swipeDay(0, 90, 0)).toBe(0); // clamped at Monday
    expect(swipeDay(6, -90, 0)).toBe(6); // clamped at Sunday
    expect(clampDay(-3)).toBe(0);
    expect(clampDay(9)).toBe(6);
  });

  it("cellState classifies cook / leftover / fixed / empty", () => {
    expect(cellState(undefined)).toBe("empty");
    expect(cellState(slot({ skipped: true }))).toBe("empty");
    expect(cellState(slot({ fixedMealId: "sat-pizza" }))).toBe("fixed");
    expect(cellState(slot({ meal: "breakfast", fixedBreakfast: true }))).toBe("fixed");
    expect(cellState(slot({
      variants: [{ personIds: ["a"], recipeId: "x", leftover: true }],
    }))).toBe("leftover");
    expect(cellState(slot({
      variants: [
        { personIds: ["a"], recipeId: "x", leftover: true },
        { personIds: ["b"], recipeId: "y" },
      ],
    }))).toBe("cook");
    expect(cellState(slot({ recipeId: "x", leftover: true }))).toBe("leftover");
  });

  it("dayPreparations counts fresh lunch+dinner variants only", () => {
    const slots = [
      slot({ day: 5, meal: "breakfast", fixedBreakfast: true }),
      slot({ day: 5, meal: "lunch", variants: [
        { personIds: ["a"], recipeId: "x", leftover: true },
        { personIds: ["b"], recipeId: "y" },
      ] }),
      slot({ day: 5, meal: "dinner", fixedMealId: "sat-pizza" }),
      slot({ day: 4, meal: "dinner", variants: [
        { personIds: ["a"], recipeId: "z" },
      ] }),
    ];
    expect(dayPreparations(slots, 5)).toBe(1);
    expect(dayPreparations(slots, 4)).toBe(1);
    expect(dayHasFixed(slots, 5)).toBe(true);
    expect(dayHasFixed(slots, 4)).toBe(false);
  });

  it("moveTargetDays offers every other day", () => {
    expect(moveTargetDays(2)).toEqual([0, 1, 3, 4, 5, 6]);
  });
});
