import { describe, expect, it } from "vitest";
import {
  buildShoppingList, compareRetailers, generatePlan, planTotals, slotVariants,
  recipeAllowed, servingsFor, type Objective, type Person,
} from "../src/lib/core";
import { RECIPES, INGREDIENTS, ingredientById } from "../src/lib/recipes";
import { demoState } from "../src/lib/state";
import { DICTS } from "../src/lib/i18n";

const demo = demoState();
const settings = (objective: Objective) => ({ ...demo.settings, objective, seed: 11 });

describe("catalogue", () => {
  it("has at least 48 recipes and 55 ingredients, all references valid", () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(48);
    expect(INGREDIENTS.length).toBeGreaterThanOrEqual(55);
    for (const meal of ["breakfast", "lunch", "dinner"] as const) {
      expect(RECIPES.filter((r) => r.mealTypes.includes(meal)).length).toBeGreaterThanOrEqual(10);
    }
    for (const r of RECIPES) {
      for (const ing of r.ingredients) expect(ingredientById.has(ing.id), `${r.id}:${ing.id}`).toBe(true);
      for (const loc of ["en", "it", "de"] as const) {
        expect(r.names[loc].length).toBeGreaterThan(2);
        expect(r.steps[loc].length).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("optimizer", () => {
  it("objectives produce visibly different plans", () => {
    const plans = (["zeroWaste", "lowCost", "lowCal"] as Objective[]).map((o) =>
      generatePlan({ persons: demo.persons, inventory: demo.inventory, settings: settings(o) })
        .flatMap((s) => slotVariants(s, demo.persons).map((v) => v.recipeId)).join(","),
    );
    expect(new Set(plans).size).toBe(3);
  });

  it("lowCal plan has fewer kcal than lowCost plan; lowCost is not pricier than balanced by much", () => {
    const totalsFor = (o: Objective) => planTotals(
      generatePlan({ persons: demo.persons, inventory: demo.inventory, settings: settings(o) }),
      demo.persons, demo.inventory,
    );
    expect(totalsFor("lowCal").avgKcalPerPersonDay).toBeLessThan(totalsFor("lowCost").avgKcalPerPersonDay);
    expect(totalsFor("lowCost").estCost).toBeLessThanOrEqual(totalsFor("balanced").estCost + 5);
  });

  it("zeroWaste uses expiring inventory and plans leftovers", () => {
    const slots = generatePlan({ persons: demo.persons, inventory: demo.inventory, settings: settings("zeroWaste") });
    const totals = planTotals(slots, demo.persons, demo.inventory);
    expect(totals.expiringUsed.length).toBeGreaterThan(0);
    expect(totals.leftoverMeals).toBeGreaterThan(0);
  });

  it("respects vegan + gluten-free + allergy exclusions", () => {
    const persons: Person[] = [{
      id: "x", name: "Test", age: 30, likes: [], dislikes: ["mushroom"],
      diets: ["vegan", "glutenFree"], allergies: ["soy"],
      presence: { breakfast: [true, true], lunch: [true, true], dinner: [true, true], snack: [true, true] },
    }];
    const slots = generatePlan({
      persons, inventory: [],
      settings: { objective: "balanced", budget: null, maxWeekdayMinutes: 60, vegetarianDays: 0, includeSnack: true, seed: 3 },
    });
    for (const slot of slots) {
      if (!slot.recipeId || slot.skipped) continue;
      const recipe = RECIPES.find((r) => r.id === slot.recipeId)!;
      expect(recipeAllowed(recipe, persons), recipe.id).toBe(true);
    }
    expect(slots.some((s) => s.recipeId)).toBe(true);
  });

  it("presence drives servings (kids at school for weekday lunch)", () => {
    const weekdayLunch = servingsFor(demo.persons, 0, "lunch");
    const weekendLunch = servingsFor(demo.persons, 5, "lunch");
    expect(weekendLunch).toBeGreaterThan(weekdayLunch);
  });

  it("locked slots survive regeneration", () => {
    const first = generatePlan({ persons: demo.persons, inventory: demo.inventory, settings: settings("balanced") });
    const locked = first.map((s) => (s.day === 2 && s.meal === "dinner" ? { ...s, locked: true } : s));
    const second = generatePlan({
      persons: demo.persons, inventory: demo.inventory,
      settings: { ...settings("lowCost"), seed: 99 }, existing: locked,
    });
    expect(second.find((s) => s.day === 2 && s.meal === "dinner")?.recipeId)
      .toBe(locked.find((s) => s.day === 2 && s.meal === "dinner")?.recipeId);
  });
});

describe("shopping", () => {
  it("subtracts inventory and rounds packs up", () => {
    const slots = generatePlan({ persons: demo.persons, inventory: demo.inventory, settings: settings("balanced") });
    const list = buildShoppingList(slots, demo.persons, demo.inventory);
    for (const item of list) {
      expect(item.packs * item.packSize).toBeGreaterThanOrEqual(item.toBuy - 1);
      expect(item.fromInventory).toBeLessThanOrEqual(item.needed);
      if (item.toBuy === 0) expect(item.packs).toBe(0);
    }
    const withStock = list.filter((i) => i.fromInventory > 0);
    expect(withStock.length).toBeGreaterThan(0);
  });

  it("retailer comparison totals include delivery and minimum logic", () => {
    const slots = generatePlan({ persons: demo.persons, inventory: demo.inventory, settings: settings("balanced") });
    const list = buildShoppingList(slots, demo.persons, demo.inventory);
    const result = compareRetailers(list);
    expect(result.carts).toHaveLength(3);
    for (const cart of result.carts) {
      expect(cart.total).toBeCloseTo(cart.itemsTotal + cart.deliveryFee, 2);
      expect(cart.belowMinBy).toBe(Math.max(0, Math.round((cart.retailer.minOrder - cart.itemsTotal) * 100) / 100));
    }
    const cheapest = [...result.carts].sort((a, b) => a.total - b.total)[0];
    expect(result.cheapest).toBe(cheapest.retailer.id);
    if (result.split) expect(result.split.savesVsCheapest).toBeGreaterThan(0);
  });

  it("split is only suggested when it saves after double delivery", () => {
    const tiny = buildShoppingList([], demo.persons, []);
    expect(compareRetailers(tiny).split).toBeNull();
  });
});

describe("i18n", () => {
  it("all locales have identical keys and non-empty values", () => {
    const enKeys = Object.keys(DICTS.en).sort();
    for (const loc of ["it", "de"] as const) {
      expect(Object.keys(DICTS[loc]).sort()).toEqual(enKeys);
    }
    for (const dict of Object.values(DICTS)) {
      for (const v of Object.values(dict)) expect(v.trim().length).toBeGreaterThan(0);
    }
  });
});
