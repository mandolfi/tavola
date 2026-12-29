import { describe, expect, it } from "vitest";
import { generatePlan, leftoverSourceFor, slotVariants, type PlanSlot } from "../src/lib/core";
import { demoState } from "../src/lib/state";
import { WEEK_ROWS, weekPos } from "../src/lib/week-order";

const persons = demoState().persons;
const ids = persons.map((p) => p.id);
const dish = (day: number, meal: "lunch" | "dinner", leftover = false): PlanSlot => ({
  day, meal, recipeId: "sausage-mash-peas",
  variants: [{ personIds: ids, recipeId: "sausage-mash-peas", leftover: leftover || undefined }],
  locked: false, skipped: false, servingsOverride: null, leftover,
});

describe("a week from Saturday dinner to Saturday lunch", () => {
  it("orders the meals", () => {
    const order = WEEK_ROWS.flatMap((r) => r.meals.map((m) => weekPos(r.day, m)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect([weekPos(5, "dinner"), weekPos(6, "lunch"), weekPos(4, "dinner"), weekPos(5, "lunch")]).toEqual([0, 1, 6, 7]);
  });
  it("lets Saturday dinner feed Sunday and Friday feed Saturday lunch", () => {
    const sunday = dish(6, "lunch", true), saturday = dish(5, "lunch", true);
    const slots = [dish(5, "dinner"), dish(4, "dinner"), sunday, saturday];
    expect(leftoverSourceFor(slots, persons, sunday, sunday.variants![0])).toEqual({ day: 5, meal: "dinner" });
    expect(leftoverSourceFor(slots, persons, saturday, saturday.variants![0])).toEqual({ day: 4, meal: "dinner" });
  });
  it("never plans leftovers from a later day", () => {
    const base = demoState();
    for (let seed = 1; seed < 8; seed++) {
      const slots = generatePlan({ persons: base.persons, inventory: base.inventory, settings: { ...base.settings, seed } });
      for (const slot of slots) for (const v of slotVariants(slot, base.persons)) {
        if (v.leftover) expect(weekPos(v.leftoverFrom!.day, v.leftoverFrom!.meal)).toBe(weekPos(slot.day, slot.meal) - 1);
      }
    }
  }, 30_000);
});
