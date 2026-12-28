import { describe, expect, it } from "vitest";
import { bestOption, priceFor, type ShopCandidate } from "../src/lib/shops";
import { addToPantry, consume, putBack, setStock, stockKey, stockLines } from "../src/lib/pantry";
import { isSupermarketRow, rowStatus, shopRows } from "../src/lib/shopping";
import { demoState } from "../src/lib/state";
import { closeWeek, planNextWeek, projectedInventory, toggleEaten } from "../src/lib/weeks";
import { generatePlan, type InventoryItem } from "../src/lib/core";

const product = (name: string, unitQuantity: string, cents: number): ShopCandidate =>
  ({ id: name, name, brand: null, unitQuantity, displayPriceCents: cents, unitPrice: null, boughtBefore: false, score: 100 });

describe("sure products only", () => {
  it("never picks a drink, a snack or a flavoured oil", () => {
    expect(bestOption([product("Gurke Minze", "750ml", 159), product("Salatgurke, 1 Stk.", "1 Stk", 119)],
      { toBuy: 1, unit: "pc", packs: 1, key: "cucumber" }, "Gurke")?.candidate.name).toBe("Salatgurke, 1 Stk.");
    expect(bestOption([product("Olivenöl mit Chilischoten", "250 ml", 1349)],
      { toBuy: 1, unit: "pc", packs: 1, key: "chili_pepper" }, "Chilischoten")).toBeNull();
    expect(bestOption([product("Snack Sellerie", "350g", 199)],
      { toBuy: 3, unit: "pc", packs: 3, key: "celery" }, "Sellerie")).toBeNull();
  });
  it("wants the thing itself, not something flavoured with it", () => {
    const need = { toBuy: 50, unit: "g" as const, packs: 1, key: "parmesan" };
    expect(bestOption([product("Spinat-Parmesan-Semmelknödel", "220 g", 639), product("Mini Balls Parmesan", "80 g", 199)], need, "Parmesan")).toBeNull();
    expect(bestOption([product("Bowl-Reis mit Quinoa & Bohnen", "220 g", 239), product("BIO Quinoa", "400 g", 299)], need, "Quinoa")?.candidate.name).toBe("BIO Quinoa");
  });
  it("converts pieces and grams", () => {
    expect(priceFor(product("Sellerie", "600g", 200), { toBuy: 1, unit: "pc", packs: 1, key: "celery" }))
      .toMatchObject({ packs: 1, covered: 1 });
  });
});

const item = (id: string, ingredientId: string, qty: number, unit: InventoryItem["unit"], expiresOn = "2099-01-01"): InventoryItem =>
  ({ id, ingredientId, name: ingredientId, qty, unit, location: "fridge", expiresOn });

describe("pantry", () => {
  const home = [item("a", "carrot", 500, "g", "2099-01-01"), item("b", "carrot", 200, "g", "2099-02-01")];
  it("takes from what expires first and can be undone", () => {
    const { inventory, taken } = consume(home, [{ ingredientId: "carrot", qty: 600 }]);
    expect(inventory).toMatchObject([{ id: "b", qty: 100 }]);
    expect(stockLines(putBack(inventory, taken))[0].qty).toBe(700);
  });
  it("adds what arrives and sets a checked total", () => {
    const added = addToPantry(home, [{ ingredientId: "cucumber", name: "Cetriolo", qty: 2, unit: "pc" }]);
    expect(added).toHaveLength(3);
    expect(setStock(home, stockKey(home[0]), 100)).toMatchObject([{ id: "b", qty: 100 }]);
    expect(setStock(home, stockKey(home[0]), 900)[1].qty).toBe(400);
    expect(setStock(home, stockKey(home[0]), 0)).toEqual([]);
  });
});

describe("shopping rows", () => {
  const base = demoState();
  const state = { ...base, accepted: true };
  const slots = generatePlan({ persons: state.persons, inventory: state.inventory, settings: state.settings });
  const rows = shopRows(state, slots);
  it("uses home stock unless told not to", () => {
    const row = rows.find((r) => r.fromHome > 0)!;
    const without = shopRows({ ...state, noHome: { [row.key]: true } }, slots).find((r) => r.key === row.key)!;
    expect(without.toBuy).toBeCloseTo(row.needed!, 0);
    expect(without.fromHome).toBe(0);
  });
  it("gives every row a state", () => {
    const row = rows.find((r) => r.toBuy > 0)!;
    const status = (patch: Partial<typeof state>) => rowStatus(shopRows({ ...state, ...patch }, slots).find((r) => r.key === row.key)!);
    expect(status({})).toBe("toBuy");
    expect(status({ shopChoice: { [row.key]: "skip" } })).toBe("skip");
    expect(status({ shopChoice: { [row.key]: "picnic" } })).toBe("toOrder");
    const bought = { [row.key]: { status: "bought" as const, updatedAt: new Date().toISOString() } };
    expect(status({ purchases: bought })).toBe("bought");
    expect(isSupermarketRow(shopRows({ ...state, purchases: bought }, slots).find((r) => r.key === row.key)!)).toBe(true);
  });
});

describe("eating and closing", () => {
  const base = demoState();
  const state = { ...base, slots: generatePlan({ persons: base.persons, inventory: base.inventory, settings: base.settings }) };
  const total = (list: InventoryItem[]) => list.reduce((a, i) => a + i.qty, 0);
  it("eating uses up stock, unmarking gives it back", () => {
    const all = state.slots.reduce((s, slot) => toggleEaten(s, slot.day, slot.meal), state);
    expect(total(all.inventory)).toBeLessThan(total(state.inventory));
    const none = state.slots.reduce((s, slot) => toggleEaten(s, slot.day, slot.meal), all);
    expect(total(none.inventory)).toBeCloseTo(total(state.inventory), 0);
  });
  it("plans next week on what will be left, and closing resets the marks", () => {
    expect(total(projectedInventory(state))).toBeLessThan(total(state.inventory));
    const closed = closeWeek(planNextWeek(toggleEaten(state, 6, "dinner")));
    expect(closed.eaten).toEqual({});
    expect(closed.shopChoice).toEqual({});
  });
});
