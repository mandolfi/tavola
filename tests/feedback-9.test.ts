import { describe, expect, it } from "vitest";
import {
  applyInventoryEdit, buildShoppingList, inventoryDisplayOrder,
  type InventoryItem, type PlanSlot,
} from "../src/lib/core";
import { demoState, normalizeState } from "../src/lib/state";
import { DICTS } from "../src/lib/i18n";

const item = (patch: Partial<InventoryItem>): InventoryItem => ({
  id: "x", ingredientId: "eggs", name: "Eggs", qty: 4, unit: "pc",
  location: "fridge", expiresOn: "2026-12-29", expiryBucket: "thisWeek",
  ...patch,
});
// the reported screenshot case: same food twice, different expiries.
const eggsSoon = item({ id: "eggs-1" });
const eggsLater = item({ id: "eggs-2", expiresOn: "2027-01-06", expiryBucket: "nextWeek" });
const milk = item({
  id: "milk-1", ingredientId: "milk", name: "Milk", qty: 1200, unit: "ml",
  expiresOn: "2026-12-29",
});

describe("CR9 — editable at-home inventory", () => {
  it("edits quantity, expiry and location in place", () => {
    const r = applyInventoryEdit([eggsSoon, milk], "milk-1", {
      qty: 600, location: "pantry", expiresOn: "2027-01-17", expiryBucket: "afterNextWeek",
    });
    expect(r.outcome).toBe("updated");
    const m = r.inventory.find((i) => i.id === "milk-1")!;
    expect(m).toMatchObject({ qty: 600, location: "pantry", expiresOn: "2027-01-17", expiryBucket: "afterNextWeek" });
    expect(r.inventory.find((i) => i.id === "eggs-1")).toEqual(eggsSoon);
  });

  it("quantity 0 removes the entry (finished), others untouched", () => {
    const r = applyInventoryEdit([eggsSoon, eggsLater], "eggs-1", { qty: 0 });
    expect(r.outcome).toBe("removed");
    expect(r.inventory).toEqual([eggsLater]);
  });

  it("duplicates with different expiries stay separate when edited", () => {
    const r = applyInventoryEdit([eggsSoon, eggsLater], "eggs-1", { qty: 2 });
    expect(r.outcome).toBe("updated");
    expect(r.inventory).toHaveLength(2);
    expect(r.inventory.find((i) => i.id === "eggs-1")!.qty).toBe(2);
    expect(r.inventory.find((i) => i.id === "eggs-2")!.qty).toBe(4);
  });

  it("merges only when expiry, location and unit become identical", () => {
    const r = applyInventoryEdit([eggsSoon, eggsLater], "eggs-2", {
      expiresOn: eggsSoon.expiresOn, expiryBucket: "thisWeek",
    });
    expect(r.outcome).toBe("merged");
    expect(r.mergedIntoId).toBe("eggs-1");
    expect(r.inventory).toHaveLength(1);
    expect(r.inventory[0].qty).toBe(8);
    // Same expiry but different location: no merge.
    const r2 = applyInventoryEdit([eggsSoon, eggsLater], "eggs-2", {
      expiresOn: eggsSoon.expiresOn, location: "pantry",
    });
    expect(r2.outcome).toBe("updated");
    expect(r2.inventory).toHaveLength(2);
  });

  it("unknown id is a no-op", () => {
    const inv = [eggsSoon];
    const r = applyInventoryEdit(inv, "nope", { qty: 1 });
    expect(r.outcome).toBe("notFound");
    expect(r.inventory).toBe(inv);
  });

  it("display order walks fridge/freezer/pantry by expiry (save & next)", () => {
    const inv = [
      item({ id: "p1", location: "pantry", expiresOn: "2026-12-28" }),
      eggsLater, eggsSoon,
      item({ id: "f1", location: "freezer", expiresOn: "2026-12-28" }),
    ];
    expect(inventoryDisplayOrder(inv).map((i) => i.id)).toEqual(["eggs-1", "eggs-2", "f1", "p1"]);
  });

  it("shopping list reads the edited quantity", () => {
    const demo = demoState();
    const slots: PlanSlot[] = [{
      day: 0, meal: "dinner", recipeId: "chicken-broccoli-spaghetti", locked: false,
      skipped: false, servingsOverride: null, leftover: false,
    }];
    const spaghetti = item({
      id: "sp", ingredientId: "chicken_breast", name: "Chicken breast",
      qty: 500, unit: "g", location: "fridge", expiresOn: "2027-06-01",
    });
    const before = buildShoppingList(slots, demo.persons, [spaghetti])
      .find((i) => i.ingredientId === "chicken_breast")!;
    expect(before.fromInventory).toBeGreaterThan(0);
    const edited = applyInventoryEdit([spaghetti], "sp", { qty: 50 }).inventory;
    const after = buildShoppingList(slots, demo.persons, edited)
      .find((i) => i.ingredientId === "chicken_breast")!;
    expect(after.fromInventory).toBe(50);
    expect(after.toBuy).toBeGreaterThan(before.toBuy);
  });

  it("saved states keep edited inventory untouched (soft migration)", () => {
    const demo = demoState();
    const edited = applyInventoryEdit(demo.inventory, demo.inventory[0].id, { qty: 1 }).inventory;
    const restored = normalizeState({ ...demo, inventory: edited });
    expect(restored.inventory).toEqual(edited);
  });

  it("edit popup strings exist in EN/IT/DE", () => {
    const keys = [
      "home.editHint", "home.edit", "home.save", "home.saveNext", "home.cancel",
      "home.removeConfirm", "home.updatedBanner", "home.removedBanner",
      "home.mergedBanner", "home.undo", "home.zeroHint", "home.progress",
    ] as const;
    for (const locale of ["en", "it", "de"] as const) {
      for (const k of keys) expect(DICTS[locale][k], `${locale} ${k}`).toBeTruthy();
    }
  });
});

import { CATALOG, INGREDIENT_ICONS, iconFor } from "../src/lib/catalog";

describe("CR10 — per-ingredient icons", () => {
  it("every catalogue entry has an explicit icon decision", () => {
    for (const e of CATALOG) {
      expect(e.id in INGREDIENT_ICONS, e.id).toBe(true);
    }
    expect(Object.keys(INGREDIENT_ICONS)).toHaveLength(CATALOG.length);
  });

  it("no misleading subgroup icons: biscuits, honey, jam, spreads", () => {
    const icon = (id: string) => iconFor(CATALOG.find((e) => e.id === id)!);
    expect(icon("biscuits")).toBe("🍪");
    expect(icon("honey")).toBe("🍯");
    expect(icon("jam")).not.toBe("🍯");
    expect(icon("apricot_jam")).not.toBe("🍯");
    expect(icon("almond_butter")).not.toBe("🍯");
    expect(icon("peanut_butter")).toBe("🥜");
    expect(icon("chocolate_bar")).toBe("🍫");
    expect(icon("crisps")).not.toBe("🍫");
    expect(icon("gummy_bears")).not.toBe("🍫");
    // Only honey carries the honey pot in the whole catalogue.
    const honeyPots = CATALOG.filter((e) => iconFor(e) === "🍯").map((e) => e.id);
    expect(honeyPots).toEqual(["honey"]);
  });
});
