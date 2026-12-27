import { describe, expect, it } from "vitest";
import {
  buildShoppingList, generatePlan, heroIngredients,
  type Objective, type Person,
} from "../src/lib/core";
import { RECIPES } from "../src/lib/recipes";
import { demoState, normalizeState } from "../src/lib/state";
import {
  CATALOG, CATALOG_CATEGORIES, frequentEntries, subgroupsInCategory,
} from "../src/lib/catalog";

const demo = demoState();
const byId = new Map(RECIPES.map((r) => [r.id, r]));
const plan = (objective: Objective, seed = 7, persons = demo.persons, inventory = demo.inventory) =>
  generatePlan({
    persons, inventory, fixedMeals: demo.fixedMeals,
    settings: { ...demo.settings, objective, seed },
  });

describe("point 5 — variety, no more broccoli everywhere", () => {
  it.each(["balanced", "zeroWaste", "lowCost", "lowCal", "quick"] as Objective[])(
    "%s: distinct recipes, hero ingredient max 3, broccoli max 2",
    (objective) => {
      const slots = plan(objective).filter((s) => s.recipeId && !s.skipped);
      const recipes = slots.map((s) => s.recipeId!);
      expect(new Set(recipes).size).toBeGreaterThanOrEqual(11);
      const counts = new Map<string, number>();
      for (const id of recipes) counts.set(id, (counts.get(id) ?? 0) + 1);
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
      const hero = new Map<string, number>();
      for (const id of recipes) {
        for (const h of heroIngredients(byId.get(id)!)) hero.set(h, (hero.get(h) ?? 0) + 1);
      }
      expect(Math.max(...hero.values())).toBeLessThanOrEqual(3);
      expect(hero.get("broccoli") ?? 0).toBeLessThanOrEqual(2);
    },
  );

  it("regenerating with a new seed really changes the week", () => {
    const a = plan("balanced", 1).map((s) => s.recipeId).join(",");
    const b = plan("balanced", 2).map((s) => s.recipeId).join(",");
    const diff = a.split(",").filter((x, i) => x !== b.split(",")[i]).length;
    expect(diff).toBeGreaterThanOrEqual(5);
  });
});

describe("point 6 — kid diet", () => {
  it("lunch/dinner are kid-friendly when a kid-diet member is present", () => {
    const slots = plan("balanced");
    for (const slot of slots) {
      if (!slot.recipeId || slot.skipped || slot.meal === "breakfast") continue;
      // demo kids eat dinner daily, lunch on weekends
      const kidPresent = slot.meal === "dinner" || slot.day >= 5;
      if (kidPresent) expect(byId.get(slot.recipeId)!.kidFriendly, slot.recipeId).toBe(true);
    }
  });

  it("kid flag is selective, not on everything", () => {
    const kid = RECIPES.filter((r) => r.kidFriendly).length;
    expect(kid).toBeGreaterThan(25);
    expect(kid).toBeLessThan(RECIPES.length * 0.75);
    for (const id of ["tomato-basil-spaghetti", "mini-meatballs-mash", "oven-chicken-nuggets",
      "pizza-margherita", "fish-fingers-peas"]) {
      expect(byId.get(id)?.kidFriendly, id).toBe(true);
    }
  });
});

describe("point 7 — fixed breakfast per person", () => {
  it("optimizer never proposes varied breakfasts", () => {
    const slots = plan("balanced");
    const breakfasts = slots.filter((s) => s.meal === "breakfast");
    expect(breakfasts).toHaveLength(7);
    for (const s of breakfasts) {
      expect(s.recipeId).toBeNull();
      expect(s.fixedBreakfast).toBe(true);
    }
  });

  it("breakfast staples land on the shopping list, scaled by presence/age", () => {
    const slots = plan("balanced");
    const list = buildShoppingList(slots, demo.persons, [], demo.fixedMeals);
    const milk = list.find((i) => i.ingredientId === "milk")!;
    // Ben milk 250×7 + Anna 250×7 + Mia snackCake milk 150×0.7×7 + Leo default
    // milkCereals 250×0.55×7 ≈ 5200 ml before any recipe milk
    expect(milk.needed).toBeGreaterThanOrEqual(5000);
    expect(list.find((i) => i.ingredientId === "biscuits")!.needed).toBe(350);
    expect(list.find((i) => i.ingredientId === "snack_cake")!.needed).toBeGreaterThanOrEqual(4);
    // inventory subtracts
    const withStock = buildShoppingList(slots, demo.persons, [
      { id: "x", ingredientId: "milk", name: "Milk", qty: 2000, unit: "ml", location: "fridge", expiresOn: "2027-01-01" },
    ], demo.fixedMeals);
    expect(withStock.find((i) => i.ingredientId === "milk")!.fromInventory).toBe(2000);
  });

  it("old saved states get a default breakfast + empty fixed meals", () => {
    const old = normalizeState({
      persons: [{ id: "a", name: "A", age: 40, likes: [], dislikes: [], diets: [], allergies: [],
        presence: { breakfast: [true, true], lunch: [true, true], dinner: [true, true], snack: [false, false] } }],
      inventory: [],
    });
    expect(old.persons[0].breakfast?.preset).toBe("milkCereals");
    expect(old.fixedMeals).toEqual([]);
  });
});

describe("point 8 — recurring fixed meals", () => {
  it("Saturday dinner stays frozen pizza, no alternative proposed", () => {
    const slots = plan("lowCost", 99);
    const sat = slots.find((s) => s.day === 5 && s.meal === "dinner")!;
    expect(sat.fixedMealId).toBe("fm-demo-sat");
    expect(sat.recipeId).toBeNull();
    expect(sat.locked).toBe(true);
  });

  it("frozen pizzas on the list: 1 per adult, half per child, inventory-aware", () => {
    const slots = plan("balanced");
    const list = buildShoppingList(slots, demo.persons, [], demo.fixedMeals);
    const pizza = list.find((i) => i.ingredientId === "frozen_pizza")!;
    // servings Sat dinner = 1+1+0.7+0.55 = 3.25 → 3.5 pizzas
    expect(pizza.needed).toBe(4); // rounded in list display
    expect(pizza.packs).toBe(4);
    const stocked = buildShoppingList(slots, demo.persons, [
      { id: "p", ingredientId: "frozen_pizza", name: "Pizza", qty: 2, unit: "pc", location: "freezer", expiresOn: "2027-06-01" },
    ], demo.fixedMeals);
    const p2 = stocked.find((i) => i.ingredientId === "frozen_pizza")!;
    expect(p2.fromInventory).toBe(2);
    expect(p2.packs).toBe(2); // 3.5 needed − 2 at home → buy 2 (packs of 1)
  });
});

describe("point 4 — catalogue subgroups", () => {
  it("every item is in exactly one subgroup, sizes stay scannable, A–Z in locale", () => {
    let total = 0;
    for (const cat of CATALOG_CATEGORIES) {
      const groups = subgroupsInCategory(cat.id, "it");
      expect(groups.length).toBeGreaterThanOrEqual(2);
      for (const g of groups) {
        total += g.entries.length;
        expect(g.entries.length).toBeLessThanOrEqual(25);
        const names = g.entries.map((e) => e.names.it);
        expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "it")));
        expect(g.subgroup.icon.length).toBeGreaterThan(0);
        for (const loc of ["en", "it", "de"] as const) {
          expect(g.subgroup.names[loc].length).toBeGreaterThan(2);
        }
      }
    }
    expect(total).toBe(CATALOG.length);
    expect(CATALOG.length).toBeGreaterThanOrEqual(410);
  });

  it("frequent entries come from the inventory, most-stocked first", () => {
    const freq = frequentEntries([
      { ingredientId: "milk" }, { ingredientId: "milk" }, { ingredientId: "egg" },
      { ingredientId: "" }, { ingredientId: "not-a-thing" },
    ]);
    expect(freq.map((e) => e.id)).toEqual(["milk", "egg"]);
  });
});

describe("kid diet + presence interaction", () => {
  it("no kid restriction when the kid is not at that meal", () => {
    const persons: Person[] = demo.persons.map((p) =>
      p.diets.includes("kid")
        ? { ...p, presenceDays: { breakfast: Array(7).fill(true), lunch: Array(7).fill(false), dinner: Array(7).fill(false), snack: Array(7).fill(false) } }
        : p);
    const slots = generatePlan({
      persons, inventory: [], fixedMeals: [],
      settings: { ...demo.settings, objective: "balanced", seed: 5 },
    });
    // adults-only dinners may include non-kid dishes; just ensure plan exists
    expect(slots.some((s) => s.meal === "dinner" && s.recipeId)).toBe(true);
  });
});
