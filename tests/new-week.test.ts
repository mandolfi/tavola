import { describe, expect, it } from "vitest";
import { generatePlan, slotVariants } from "../src/lib/core";
import { demoState } from "../src/lib/state";
import { newWeek } from "../src/lib/new-week";

describe("new week", () => {
  const base = demoState();
  const slots = generatePlan({ persons: base.persons, inventory: base.inventory, settings: base.settings });
  const old = {
    ...base, accepted: true, checked: ["milk"], packOverrides: { milk: 3 },
    customItems: [{ id: "x", name: "Schwamm", qty: 1 }],
    purchases: { milk: { status: "bought" as const, updatedAt: "2026-12-28T10:00:00Z" } },
    slots: slots.map((s) => (s.meal === "dinner" && s.day === 1 ? { ...s, skipped: true, locked: true, variants: [], recipeId: null } : s)),
  };
  const next = newWeek(old);

  it("forgets last week's plan and shopping, including pins and nights out", () => {
    expect(next).toMatchObject({ accepted: false, checked: [], packOverrides: {}, customItems: [], purchases: {} });
    const tuesday = next.slots.find((s) => s.day === 1 && s.meal === "dinner")!;
    expect(tuesday.skipped).toBe(false);
  });
  it("proposes a different menu and keeps family and pantry", () => {
    const dishes = (all: typeof next.slots) => all.filter((s) => s.meal === "dinner")
      .flatMap((s) => slotVariants(s, base.persons).map((v) => v.recipeId)).join();
    expect(dishes(next.slots)).not.toBe(dishes(slots));
    expect(next.persons).toBe(old.persons);
    expect(next.inventory).toBe(old.inventory);
  });
});
