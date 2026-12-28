// A week runs from Saturday dinner to Saturday lunch: plan on Thursday, order,
// shop on Saturday morning, close the week in the afternoon.
import type { MealType } from "./core";

/** Position in the week of a (weekday, meal); day is Monday=0 .. Sunday=6. */
export function weekPos(day: number, meal: MealType): number {
  return day === 5 && meal !== "dinner" ? 7 : (day + 2) % 7;
}

/** Calendar rows, first to last. Saturday opens and closes the week. */
export const WEEK_ROWS: { day: number; meals: MealType[] }[] = [
  { day: 5, meals: ["dinner"] },
  ...[6, 0, 1, 2, 3, 4].map((day) => ({ day, meals: ["breakfast", "lunch", "snack", "dinner"] as MealType[] })),
  { day: 5, meals: ["breakfast", "lunch", "snack"] },
];
