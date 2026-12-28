import { describe, expect, it } from "vitest";
import { buildGroceryPlan, type Purchases } from "../src/lib/grocery";

const today = new Date("2027-01-02T10:00:00Z");
const base = {
  slots: [], persons: [], inventory: [],
  customItems: [{ id: "x", name: "Schwamm", qty: 3 }], today,
};
const bought = (packs: number | undefined, updatedAt: string): Purchases => ({
  "custom:x": { status: "picnic", picnic: { shop: "knuspr", packs, covered: packs }, updatedAt },
});

describe("list left after online shopping", () => {
  it("drops what was fully ordered online", () => {
    const plan = buildGroceryPlan({ ...base, purchases: bought(3, "2026-12-31T20:00:00Z") });
    expect(plan.supermarket).toEqual([]);
  });
  it("keeps the missing quantity when less was ordered than needed", () => {
    const plan = buildGroceryPlan({ ...base, purchases: bought(1, "2026-12-31T20:00:00Z") });
    expect(plan.supermarket[0].items[0]).toMatchObject({ key: "custom:x", status: "supermarket", toBuy: 2 });
  });
  it("forgets last week's purchases", () => {
    const plan = buildGroceryPlan({ ...base, purchases: bought(3, "2026-12-24T20:00:00Z") });
    expect(plan.supermarket[0].items[0]).toMatchObject({ status: "supermarket", toBuy: 3 });
  });
});
