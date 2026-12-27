import { describe, expect, it } from "vitest";
import {
  buildShoppingList, expandPresence, stapleNeeds, generatePlan, presencePattern,
  servingsFor, type Person, type PlanSlot,
} from "../src/lib/core";
import {
  CATALOG, CATALOG_CATEGORIES, bucketForDate, catalogById, catalogInCategory,
  expiryDateFor, searchCatalog,
} from "../src/lib/catalog";
import { INGREDIENTS } from "../src/lib/recipes";
import { demoState, normalizeState } from "../src/lib/state";

describe("catalogue", () => {
  it("is ultra-complete: 300+ unique entries, all recipe ingredients included", () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(300);
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length);
    for (const def of INGREDIENTS) {
      const entry = catalogById.get(def.id);
      expect(entry, def.id).toBeTruthy();
      expect(entry!.inRecipes).toBe(true);
      expect(entry!.unit).toBe(def.unit);
    }
    for (const c of CATALOG_CATEGORIES) {
      expect(catalogInCategory(c.id).length, c.id).toBeGreaterThanOrEqual(10);
    }
    for (const e of CATALOG) {
      for (const loc of ["en", "it", "de"] as const) {
        expect(e.names[loc].trim().length, `${e.id}:${loc}`).toBeGreaterThan(1);
      }
      expect(e.defaultQty).toBeGreaterThan(0);
      expect(e.packSize).toBeGreaterThan(0);
    }
  });

  it("searches instantly across languages, accent-insensitive", () => {
    expect(searchCatalog("pollo").some((e) => e.id === "chicken_breast")).toBe(true);
    expect(searchCatalog("Hähnchen").some((e) => e.id === "chicken_breast")).toBe(true);
    expect(searchCatalog("hahnchen").some((e) => e.id === "chicken_breast")).toBe(true);
    expect(searchCatalog("zzzznope")).toHaveLength(0);
  });

  it("expiry buckets map to sensible internal dates", () => {
    const today = new Date("2026-12-27T12:00:00");
    expect(expiryDateFor("thisWeek", today)).toBe("2026-12-31");
    expect(expiryDateFor("nextWeek", today)).toBe("2027-01-06");
    expect(expiryDateFor("afterNextWeek", today)).toBe("2027-01-17");
    expect(bucketForDate("2026-12-29", today)).toBe("thisWeek");
    expect(bucketForDate("2027-06-01", today)).toBe("longLife");
  });
});

describe("day-by-day presence", () => {
  const person = (patch: Partial<Person> = {}): Person => ({
    id: "x", name: "Test", age: 35, likes: [], dislikes: [], diets: [], allergies: [],
    presence: { breakfast: [true, true], lunch: [false, true], dinner: [true, true], snack: [false, false] },
    ...patch,
  });

  it("legacy weekday/weekend expands onto the 7-day grid", () => {
    const days = expandPresence(person());
    expect(days.lunch).toEqual([false, false, false, false, false, true, true]);
    expect(days.dinner).toEqual([true, true, true, true, true, true, true]);
    expect(servingsFor([person()], 0, "lunch")).toBe(0);
    expect(servingsFor([person()], 5, "lunch")).toBe(1);
  });

  it("per-day grid drives servings (home Tue+Thu lunch only)", () => {
    const p = person();
    p.presenceDays = expandPresence(p);
    p.presenceDays.lunch = [false, true, false, true, false, true, true];
    expect(servingsFor([p], 1, "lunch")).toBe(1);
    expect(servingsFor([p], 2, "lunch")).toBe(0);
    expect(servingsFor([p], 3, "lunch")).toBe(1);
  });

  it("no meal is planned when nobody is home that day/meal — even locked", () => {
    const demo = demoState();
    const persons = demo.persons.map((p) => {
      const presenceDays = expandPresence(p);
      presenceDays.dinner[2] = false; // Wednesday dinner: nobody home
      presenceDays.lunch[4] = false; // Friday lunch: nobody home
      return { ...p, presenceDays };
    });
    const existing: PlanSlot[] = [{
      day: 2, meal: "dinner", recipeId: "spaghetti-bolognese",
      locked: true, skipped: false, servingsOverride: null, leftover: false,
    }];
    const slots = generatePlan({ persons, inventory: [], settings: demo.settings, existing });
    const wed = slots.find((s) => s.day === 2 && s.meal === "dinner")!;
    expect(wed.skipped).toBe(true);
    expect(wed.recipeId).toBeNull();
    const fri = slots.find((s) => s.day === 4 && s.meal === "lunch")!;
    expect(fri.skipped).toBe(true);
    expect(slots.some((s) => s.day === 2 && s.meal === "lunch" && s.recipeId)).toBe(true);
  });

  it("shortcuts set lunch+dinner patterns only", () => {
    const p = person();
    expect(presencePattern(p, "weekdays").dinner).toEqual([true, true, true, true, true, false, false]);
    expect(presencePattern(p, "none").lunch).toEqual([false, false, false, false, false, false, false]);
    expect(presencePattern(p, "all").breakfast).toEqual([true, true, true, true, true, true, true]);
  });
});

describe("state migration + inventory compatibility", () => {
  it("old saved state (no presenceDays, old inventory) migrates softly", () => {
    const old = {
      householdName: "Casa", onboarded: true,
      persons: [{
        id: "p1", name: "A", age: 40, likes: [], dislikes: [], diets: [], allergies: [],
        presence: { breakfast: [true, true], lunch: [false, true], dinner: [true, false], snack: [false, false] },
      }],
      inventory: [
        { id: "i1", ingredientId: "spaghetti", name: "Spaghetti", qty: 500, unit: "g", location: "pantry", expiresOn: "2027-03-01" },
        { id: "i2", ingredientId: "", name: "Marmellata della nonna", qty: 1, unit: "pc", location: "pantry", expiresOn: "2027-01-10" },
      ],
    };
    const migrated = normalizeState(old);
    expect(migrated.householdName).toBe("Casa");
    expect(migrated.persons[0].presenceDays!.lunch).toEqual([false, false, false, false, false, true, true]);
    expect(migrated.persons[0].presenceDays!.dinner).toEqual([true, true, true, true, true, false, false]);
    expect(migrated.inventory).toHaveLength(2);
    expect(migrated.inventory[1].name).toBe("Marmellata della nonna");
  });

  it("packs and name-matched items subtract from the shopping list", () => {
    const demo = demoState();
    const slots: PlanSlot[] = [{
      day: 0, meal: "dinner", recipeId: "spaghetti-bolognese",
      locked: false, skipped: false, servingsOverride: 2, leftover: false,
    }];
    const list = buildShoppingList(slots, demo.persons, [
      // 1 pack of spaghetti = 500 g, recipe needs 85 g x 2
      { id: "a", ingredientId: "spaghetti", name: "Spaghetti", qty: 1, unit: "pack", packSize: 500, location: "pantry", expiresOn: "2027-06-01" },
      // free-text name coinciding with a recipe ingredient (Italian name)
      { id: "b", ingredientId: "", name: "Manzo macinato", qty: 240, unit: "g", location: "fridge", expiresOn: "2026-12-29" },
      // catalogue-only item: sits in inventory, breaks nothing
      { id: "c", ingredientId: "skyr", name: "Skyr", qty: 500, unit: "g", location: "fridge", expiresOn: "2027-01-03" },
    ]);
    // CR25: spaghetti is a staple — assumed at home, never bought.
    expect(list.find((i) => i.ingredientId === "spaghetti")).toBeUndefined();
    expect(stapleNeeds(slots, demo.persons).find((i) => i.ingredientId === "spaghetti")!.needed).toBe(170);
    const beef = list.find((i) => i.ingredientId === "ground_beef")!;
    expect(beef.fromInventory).toBe(240);
    expect(beef.packs).toBe(0);
  });
});
