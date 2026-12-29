import { describe, expect, it } from "vitest";
import { countedStock, estimateExpiry, isRough, shelfDays } from "../src/lib/shelf";
import { confirmArrival, orderedKeys, placeOrder } from "../src/lib/order";
import { todayStep } from "../src/lib/today";
import { consume } from "../src/lib/pantry";
import { rowColumns, shopRows } from "../src/lib/shopping";
import { demoState } from "../src/lib/state";
import { closeWeek, planNextWeek } from "../src/lib/weeks";
import { addEater, generatePlan, slotVariants, type InventoryItem } from "../src/lib/core";

const item = (ingredientId: string, location: InventoryItem["location"], low?: boolean): InventoryItem =>
  ({ id: ingredientId, ingredientId, name: ingredientId, qty: 100, unit: "g", location, expiresOn: "2099-01-01", low });

describe("no dates, no grams in the cupboard", () => {
  it("guesses how long food keeps", () => {
    expect(shelfDays("chicken_breast", "fridge")).toBe(2);
    expect(shelfDays("lettuce", "fridge")).toBe(4);
    expect(shelfDays("carrot", "fridge")).toBe(21);
    expect(estimateExpiry("rice", "pantry", new Date("2026-01-01")).expiryBucket).toBe("longLife");
  });
  it("treats cupboard goods as there or running out", () => {
    expect(isRough(item("couscous", "pantry"))).toBe(true);
    expect(isRough(item("potato", "pantry"))).toBe(false);
    expect(countedStock([item("couscous", "pantry")])[0].qty).toBeGreaterThan(10000);
    expect(countedStock([item("couscous", "pantry", true)])).toEqual([]);
    expect(consume([item("couscous", "pantry")], [{ ingredientId: "couscous", qty: 50 }]).inventory[0].qty).toBe(100);
  });
});

describe("the online order", () => {
  const base = { ...planNextWeek(demoState()), accepted: true };
  const rows = shopRows(base, base.nextSlots).filter((r) => r.toBuy > 0 && r.ingredientId).slice(0, 2);
  const record = () => ({ status: "picnic" as const, updatedAt: new Date().toISOString() });
  const ordered = placeOrder(base, "picnic", Object.fromEntries(rows.map((r) => [r.key, record()])));
  it("asks whether it arrived, then what is missing goes back on the list", () => {
    expect(todayStep(base)).toBe("shop");
    expect(todayStep(ordered)).toBe("arrival");
    expect(orderedKeys(ordered)).toHaveLength(2);
    const [first] = rows;
    const after = confirmArrival(ordered, [{ key: first.key, ingredientId: first.ingredientId, name: "x", qty: 1, unit: first.unit }]);
    expect(after.order).toBeNull();
    expect(after.purchases[first.key].stocked).toBe(true);
    expect(after.purchases[rows[1].key]).toBeUndefined();
    expect(after.inventory.length).toBeGreaterThanOrEqual(base.inventory.length);
  });
  it("closing the week forgets the order", () => {
    expect(closeWeek(ordered).order).toBeNull();
    expect(todayStep(closeWeek(ordered))).toBe("plan");
  });
});

describe("moving someone to another dish", () => {
  it("takes them off the first one", () => {
    const base = demoState();
    const slots = generatePlan({ persons: base.persons, inventory: base.inventory, settings: base.settings });
    const slot = slots.find((s) => slotVariants(s, base.persons).length > 1)!;
    const [first, second] = slotVariants(slot, base.persons);
    const id = first.personIds[0];
    const after = slotVariants(addEater(slots, base.persons, slot.day, slot.meal, second.personIds, id)
      .find((s) => s.day === slot.day && s.meal === slot.meal)!, base.persons);
    expect(after.filter((v) => v.personIds.includes(id)).map((v) => v.recipeId)).toEqual([second.recipeId]);
  });
});

describe("the four columns", () => {
  const base = { ...planNextWeek(demoState()), accepted: true };
  it("adds up before ordering and after ordering", () => {
    const row = shopRows(base, base.nextSlots).find((r) => r.toBuy > 0 && r.ingredientId)!;
    const before = rowColumns(row);
    expect(before.online).toBe(0);
    expect(before.buy).toBe(row.toBuy);
    const after = rowColumns({ ...row, purchase: { status: "picnic", updatedAt: new Date().toISOString(), picnic: { shop: "picnic", productId: "s1", productName: "x", packs: 1, priceCents: 1, covered: 500 } } });
    expect([after.online, after.buy]).toEqual([500, 0]);
  });
});

describe("votes", () => {
  it("stops proposing a disliked dish", () => {
    const base = demoState();
    const plan = (ratings?: Record<string, 1 | -1>) => generatePlan({ persons: base.persons, inventory: [], settings: { ...base.settings, ratings } })
      .filter((s) => s.meal === "dinner").flatMap((s) => slotVariants(s, base.persons).map((v) => v.recipeId));
    const disliked = plan()[0]!;
    expect(plan({ [disliked]: -1 })).not.toContain(disliked);
  });
});
