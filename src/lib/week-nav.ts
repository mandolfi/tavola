// CR30 — pure navigation helpers for the mobile week view.
// Kept separate from the component so day/swipe/state logic is testable.
import type { MealType, PlanSlot } from "./core";

export const WEEK_MEALS: MealType[] = ["breakfast", "lunch", "dinner"];

/** Monday=0 .. Sunday=6, matching PlanSlot.day. */
export function todayIndex(date = new Date()): number {
  return (date.getDay() + 6) % 7;
}

export function clampDay(day: number): number {
  return Math.min(6, Math.max(0, Math.round(day)));
}

/**
 * Horizontal swipe between days. Only a clearly horizontal gesture
 * (>=56px and clearly more horizontal than vertical) changes day, so
 * vertical scrolling through meals never flips the day by accident.
 */
export function swipeDay(current: number, dx: number, dy: number): number {
  if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return current;
  return clampDay(current + (dx < 0 ? 1 : -1));
}

export type CellState = "cook" | "leftover" | "fixed" | "empty";

/** What a mini-map cell should say about one day+meal slot. */
export function cellState(slot: PlanSlot | undefined): CellState {
  if (!slot) return "empty";
  if (slot.fixedBreakfast || slot.fixedMealId) return "fixed";
  if (slot.skipped) return "empty";
  const variants = slot.variants?.length
    ? slot.variants
    : slot.recipeId
      ? [{ leftover: slot.leftover || undefined }]
      : [];
  if (!variants.length) return "empty";
  return variants.every((v) => v.leftover) ? "leftover" : "cook";
}

/** Fresh preparations to cook that day (lunch+dinner, leftovers excluded). */
export function dayPreparations(slots: PlanSlot[], day: number): number {
  let n = 0;
  for (const slot of slots) {
    if (slot.day !== day || slot.meal === "breakfast" || slot.skipped) continue;
    if (slot.fixedMealId) continue;
    const variants = slot.variants?.length
      ? slot.variants
      : slot.recipeId
        ? [{ leftover: slot.leftover || undefined }]
        : [];
    n += variants.filter((v) => !v.leftover).length;
  }
  return n;
}

export function dayHasFixed(slots: PlanSlot[], day: number): boolean {
  return slots.some((s) => s.day === day && Boolean(s.fixedMealId));
}

/** Destination days offered by the "Move to…" sheet (same meal swap). */
export function moveTargetDays(current: number): number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== current);
}
