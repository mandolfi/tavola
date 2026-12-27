// CR32 — grocery assistant: plan -> Picnic -> supermarket residue,
// departments in Marco's exact order, per-dish allocation, persistence.
// CR33 — week grid is back on mobile (source-level guard: no one-day view).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generatePlan, setCustomRecipes, setExtraRecipes } from "../src/lib/core";
import {
  DEPARTMENTS, buildGroceryPlan, departmentAudit,
  departmentForIngredient, normalizePurchases, type Purchases,
} from "../src/lib/grocery";
import { demoState, normalizeState } from "../src/lib/state";

function plannedState() {
  const state = demoState();
  setCustomRecipes([]);
  setExtraRecipes([]);
  const slots = generatePlan({
    persons: state.persons, inventory: state.inventory,
    settings: state.settings, fixedMeals: state.fixedMeals,
  });
  return { state, slots };
}

describe("CR32 departments", () => {
  it("exact department order Marco asked for", () => {
    expect(DEPARTMENTS.map((d) => d.names.it)).toEqual([
      "Frutta", "Verdura", "Carne / frigorifero", "Formaggi", "Prosciutti",
      "Latticini frigo, yogurt, skyr…", "Uova", "Colazione", "Pane",
      "Bibite", "Surgelati (pizze, pesce, carne)",
      "Scatolame (legumi, lenticchie, fagioli, passate)", "Detersivi", "Altro",
    ]);
  });

  it("catalog audit: every entry mapped, only pet food in Altro", () => {
    const audit = departmentAudit();
    expect(audit.total).toBeGreaterThan(400);
    expect(audit.other).toEqual(["cat_food", "dog_food"]);
  });

  it("spot checks land in the right aisle", () => {
    expect(departmentForIngredient("apple")).toBe("fruit");
    expect(departmentForIngredient("broccoli")).toBe("vegetables");
    expect(departmentForIngredient("chicken_breast")).toBe("meatFridge");
    expect(departmentForIngredient("salmon_fillet")).toBe("meatFridge");
    expect(departmentForIngredient("gouda")).toBe("cheese");
    expect(departmentForIngredient("ham")).toBe("coldCuts");
    expect(departmentForIngredient("yogurt_greek")).toBe("dairyFridge");
    expect(departmentForIngredient("egg")).toBe("eggs");
    expect(departmentForIngredient("muesli")).toBe("breakfast");
    expect(departmentForIngredient("wholegrain_bread")).toBe("bread");
    expect(departmentForIngredient("cola")).toBe("drinks");
    expect(departmentForIngredient("frozen_pizza")).toBe("frozen");
    expect(departmentForIngredient("lentils_red")).toBe("canned");
    expect(departmentForIngredient("passata")).toBe("canned");
    expect(departmentForIngredient("dish_soap")).toBe("cleaning");
  });
});

describe("CR32 grocery plan", () => {
  it("residue: home covered, Picnic recorded, rest supermarket by department", () => {
    const { state, slots } = plannedState();
    const base = buildGroceryPlan({
      slots, persons: state.persons, inventory: state.inventory,
      fixedMeals: state.fixedMeals,
    });
    expect(base.items.length).toBeGreaterThan(5);
    expect(base.summary.home).toBeGreaterThanOrEqual(0);
    const toBuy = base.items.filter((i) => i.status === "supermarket");
    expect(toBuy.length).toBeGreaterThan(2);

    // Simulate a Picnic add of the first two residue items (real price).
    const purchases: Purchases = {};
    for (const item of toBuy.slice(0, 2)) {
      purchases[item.key] = {
        status: "picnic",
        picnic: {
          productId: "s1", productName: "Demo product",
          packs: item.packs ?? 1, priceCents: 199, cartTotalCents: 5000,
        },
        updatedAt: "2026-12-27T00:00:00Z",
      };
    }
    purchases[toBuy[2].key] = { status: "bought", updatedAt: "" };
    const plan = buildGroceryPlan({
      slots, persons: state.persons, inventory: state.inventory,
      fixedMeals: state.fixedMeals, purchases,
      customItems: [{ id: "c1", name: "Demo custom thing", qty: 2 }],
    });
    expect(plan.summary.picnic).toBe(2);
    expect(plan.summary.bought).toBe(1);
    expect(plan.summary.picnicTotalCents).toBe(
      199 * ((toBuy[0].packs ?? 1) + (toBuy[1].packs ?? 1)));
    // Supermarket groups contain only supermarket+bought, in exact order.
    const order = DEPARTMENTS.map((d) => d.id);
    const groupIds = plan.supermarket.map((g) => g.department);
    expect(groupIds).toEqual([...groupIds].sort(
      (a, b) => order.indexOf(a) - order.indexOf(b)));
    for (const group of plan.supermarket) {
      for (const item of group.items) {
        expect(["supermarket", "bought"]).toContain(item.status);
        expect(item.department).toBe(group.department);
      }
    }
    // Picnic items never appear in the supermarket residue.
    const residueKeys = plan.supermarket.flatMap((g) => g.items.map((i) => i.key));
    expect(residueKeys).not.toContain(toBuy[0].key);
    expect(residueKeys).toContain("custom:c1");
  });

  it("per-dish allocation: home first, then Picnic, residue supermarket", () => {
    const { state, slots } = plannedState();
    const plan = buildGroceryPlan({
      slots, persons: state.persons, inventory: state.inventory,
      fixedMeals: state.fixedMeals,
    });
    expect(plan.dishes.length).toBeGreaterThan(7);
    for (const dish of plan.dishes) {
      for (const ing of dish.ingredients) {
        if (ing.textual) {
          expect(ing.needed).toBeNull();
          continue;
        }
        const allocated = ing.fromHome + ing.fromPicnic
          + ing.fromBought + ing.fromSupermarket;
        expect(allocated).toBeGreaterThanOrEqual((ing.needed ?? 0) - 0.2);
        expect(allocated).toBeLessThanOrEqual((ing.needed ?? 0) + 0.2);
      }
    }
    // Saturday frozen pizza is a dish with the pizza ingredient.
    const pizza = plan.dishes.find((d) => d.dish.startsWith("fixed:"));
    expect(pizza?.ingredients.some((i) => i.ingredientId === "frozen_pizza")).toBe(true);
  });

  it("purchases persist through state normalization; legacy ticks migrate", () => {
    const state = normalizeState({
      ...demoState(),
      checked: ["egg"],
      purchases: {
        milk: { status: "picnic", picnic: { manual: true }, updatedAt: "x" },
        junk: { status: "nope" },
      },
    });
    expect(state.purchases.milk.status).toBe("picnic");
    expect(state.purchases.egg.status).toBe("bought");
    expect(state.purchases.junk).toBeUndefined();
    expect(normalizePurchases(null, ["a"])).toEqual({
      a: { status: "bought", updatedAt: "" },
    });
  });
});

describe("CR33 week grid back on mobile", () => {
  it("no one-day-at-a-time view; snap grid with sticky headers", () => {
    const src = readFileSync("src/components/WeekGrid.tsx", "utf8");
    expect(src).not.toContain("selectedDay");
    expect(src).not.toContain("minimap-");
    expect(src).toContain("snap-x");
    expect(src).toContain("74vw");
    expect(src).toContain("sticky top-0");
    expect(src).toContain("sticky left-0");
  });
});
