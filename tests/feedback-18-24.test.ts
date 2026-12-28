import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  buildShoppingList, enforceFixedMeals, generatePlan, planNeedsRepair,
  slotVariants, type Objective, type Person, type PlanSlot,
} from "../src/lib/core";
import { RECIPES, INGREDIENTS } from "../src/lib/recipes";
import { mapMeal, type TheMealDbMeal } from "../src/lib/themealdb";
import { demoState, normalizeState } from "../src/lib/state";
import {
  addPicnicCart, decryptToken, encryptToken, picnicEncryptionConfigured,
  previewPicnicCart, type PicnicClientLike,
} from "../src/lib/picnic";

const presence = (lunch: boolean): Person["presenceDays"] => ({
  breakfast: Array(7).fill(true), lunch: Array(7).fill(lunch),
  dinner: Array(7).fill(true), snack: Array(7).fill(false),
});
const mk = (id: string, age: number, diets: Person["diets"], lunch = true): Person => ({
  id, name: id, age, likes: [], dislikes: [], diets, allergies: [],
  presence: { breakfast: [true, true], lunch: [true, true], dinner: [true, true], snack: [false, false] },
  presenceDays: presence(lunch), breakfast: { preset: "milkCereals" },
});
const family: Person[] = [
  mk("lowMeat", 43, ["lowMeat"]), mk("standard", 40, []),
  mk("kid1", 11, ["kid"], false), mk("kid2", 7, ["kid"], false),
];
const fixedPizza = [{ id: "sat", day: 5, meal: "dinner" as const, preset: "frozenPizza" as const }];
const settings = (objective: Objective, seed: number) => ({
  objective, budget: null, maxWeekdayMinutes: 40,
  vegetarianDays: 1, includeSnack: false, seed,
});

describe("CR18 fixed meals are absolute", () => {
  it("Saturday frozen pizza survives every objective and seed", () => {
    const objectives: Objective[] = ["balanced", "zeroWaste", "lowCost", "lowCal", "quick"];
    for (const objective of objectives) {
      for (const seed of [1, 7, 42]) {
        const slots = generatePlan({
          persons: family, inventory: [], fixedMeals: fixedPizza,
          settings: settings(objective, seed),
        });
        const sat = slots.find((s) => s.day === 5 && s.meal === "dinner")!;
        expect(sat.fixedMealId, `${objective}/${seed}`).toBe("sat");
        expect(sat.recipeId ?? null).toBeNull();
        expect(sat.variants ?? []).toHaveLength(0);
        expect(sat.leftover ?? false).toBe(false);
      }
    }
  }, 60000);

  it("a stale plan violating the fixed meal is repaired on load", () => {
    const stale: PlanSlot[] = [{
      day: 5, meal: "dinner", recipeId: RECIPES[0].id, locked: false, skipped: false, leftover: false, servingsOverride: null,
      variants: [{ personIds: ["lowMeat", "standard"], recipeId: RECIPES[0].id, leftover: false }],
    }];
    expect(planNeedsRepair(stale, fixedPizza)).toBe(true);
    const repaired = enforceFixedMeals(stale, fixedPizza).slots;
    const sat = repaired.find((s) => s.day === 5 && s.meal === "dinner")!;
    expect(sat.fixedMealId).toBe("sat");
    expect(sat.recipeId ?? null).toBeNull();
    expect(sat.variants ?? []).toHaveLength(0);

    const base = demoState();
    const normalized = normalizeState({
      ...base, fixedMeals: fixedPizza, slots: stale,
      settings: { ...base.settings, objective: "lowCost", budget: 140 },
    })!;
    const satNorm = normalized.slots.find((s) => s.day === 5 && s.meal === "dinner")!;
    expect(satNorm.fixedMealId).toBe("sat");
    // CR24: unavailable objective + invented budget do not survive load.
    expect(normalized.settings.objective).toBe("balanced");
    expect(normalized.settings.budget).toBeNull();
  });

  it("shopping list counts the fixed pizza quantity for everyone", () => {
    const slots = generatePlan({
      persons: family, inventory: [], fixedMeals: fixedPizza,
      settings: settings("balanced", 7),
    });
    const list = buildShoppingList(slots, family, [], fixedPizza);
    const pizza = list.find((i) => i.ingredientId === "frozen_pizza")!;
    // 2 adults x 1 + 2 kids x 1/2 = 3 pizzas, rounded up to whole packs.
    expect(pizza.needed).toBeGreaterThanOrEqual(3);
    expect(pizza.packs).toBeGreaterThanOrEqual(3);
  });
});

describe("CR19 leftovers only the next day", () => {
  it("never lunch -> dinner same day; source is always the previous day", () => {
    let leftoverCount = 0;
    for (const objective of ["balanced", "zeroWaste"] as Objective[]) {
      for (const seed of [1, 7, 42, 99]) {
        const slots = generatePlan({
          persons: family, inventory: [], fixedMeals: fixedPizza,
          settings: settings(objective, seed),
        });
        for (const slot of slots) {
          for (const v of slotVariants(slot, family)) {
            if (!v.leftover) continue;
            leftoverCount++;
            expect(v.leftoverFrom).toBeDefined();
            expect(v.leftoverFrom!.day).toBe((slot.day + 6) % 7);
          }
        }
      }
    }
    expect(leftoverCount).toBeGreaterThan(0);
  }, 60000);

  it("a stale same-day leftover plan needs repair", () => {
    const stale: PlanSlot[] = [{
      day: 0, meal: "dinner", recipeId: RECIPES[0].id, locked: false, skipped: false, leftover: false, servingsOverride: null,
      variants: [{
        personIds: ["lowMeat"], recipeId: RECIPES[0].id, leftover: true,
        leftoverFrom: { day: 0, meal: "lunch" },
      }],
    }];
    expect(planNeedsRepair(stale, [])).toBe(true);
  });
});

describe("CR23-24 no invented numbers", () => {
  it("recipes carry no invented kcal/minutes/protein; ingredients no pack price", () => {
    for (const recipe of RECIPES) {
      expect(recipe.kcal, recipe.id).toBeNull();
      expect(recipe.minutes, recipe.id).toBeNull();
      expect(recipe.protein, recipe.id).toBeNull();
      expect(recipe.quantityBasis).toBe("local-assumption");
    }
    for (const ingredient of INGREDIENTS) {
      expect(ingredient).not.toHaveProperty("packPrice");
    }
  });

  it("TheMealDB gives no kcal/time either; 4-serving assumption is declared", () => {
    const meal: TheMealDbMeal = {
      idMeal: "1", strMeal: "Macaroni Pie", strCategory: "Pasta",
      strInstructions: "Cook.\nServe.",
      strIngredient1: "Macaroni", strMeasure1: "400g",
      strIngredient2: "Cheddar Cheese", strMeasure2: "200g",
      strIngredient3: "Milk", strMeasure3: "300ml",
      strIngredient4: "Eggs", strMeasure4: "2",
    };
    const mapped = mapMeal(meal)!;
    expect(mapped.recipe.kcal).toBeNull();
    expect(mapped.recipe.minutes).toBeNull();
    expect(mapped.recipe.protein).toBeNull();
    expect(mapped.recipe.quantityBasis).toBe("themealdb-4-servings-assumption");
  });

  it("invented retailer factors / hash variation are gone from src", () => {
    const srcRoot = join(process.cwd(), "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
      }
    };
    walk(srcRoot);
    const all = files.map((f) => readFileSync(f, "utf8")).join("\n");
    for (const banned of [
      "priceFactor", "compareRetailers", "retailerItemPrice", "recipeCostPerServing",
      "0.98", "1.06", "estCost", "packPrice",
    ]) {
      expect(all.includes(banned), banned).toBe(false);
    }
  });
});

const tile = (id: string, name: string, displayPrice = 199) => ({
  id, name, brand: null, unitQuantity: "500 g", displayPrice,
  unitPrice: null, isUnavailable: false,
});

describe("CR20-21 Picnic integration (mock, no real credentials)", () => {
  it("token encryption round-trips; without a key the feature is off", () => {
    const previous = process.env.TAVOLA_TOKEN_ENCRYPTION_KEY;
    delete process.env.TAVOLA_TOKEN_ENCRYPTION_KEY;
    expect(picnicEncryptionConfigured()).toBe(false);
    expect(() => encryptToken("auth-key")).toThrow();
    process.env.TAVOLA_TOKEN_ENCRYPTION_KEY =
      Buffer.alloc(32, 7).toString("base64");
    expect(picnicEncryptionConfigured()).toBe(true);
    const encrypted = encryptToken("secret-auth-key");
    expect(encrypted).not.toContain("secret-auth-key");
    expect(decryptToken(encrypted)).toBe("secret-auth-key");
    if (previous === undefined) delete process.env.TAVOLA_TOKEN_ENCRYPTION_KEY;
    else process.env.TAVOLA_TOKEN_ENCRYPTION_KEY = previous;
  });

  it("password is never persisted or logged in the route", () => {
    const route = readFileSync(
      join(process.cwd(), "src/app/api/picnic/route.ts"), "utf8");
    // Only the encrypted auth key is written to the database.
    expect(route).toContain("encryptToken(authKey)");
    expect(route).not.toMatch(/insert into picnic_connections[^;]*password/i);
    expect(route).not.toMatch(/console\.(log|error|warn)/);
    expect(route).not.toContain("localStorage");
  });

  it("preview prefers bought-before, flags uncertain and not-found", async () => {
    const client: PicnicClientLike = {
      auth: {
        login: async () => ({ authKey: "k", secondFactorAuthenticationRequired: false }),
        generate2FACode: async () => undefined,
        verify2FACode: async () => ({ authKey: "k2" }),
        logout: async () => undefined,
      },
      catalog: {
        getSearchResults: async (query: string) => {
          if (query === "Milch") {
            return { products: { sections: [
              { id: "rfy", type: "RFY", title: null, products: [tile("s1", "Frischmilch 3,5%", 129)] },
              { id: "all", type: "DEFAULT", title: null, products: [tile("s2", "Milch", 119)] },
            ] } };
          }
          if (query === "Käse") {
            return { products: { sections: [{ id: "all", type: "DEFAULT", title: null, products: [
              tile("s3", "Käse Gouda", 249), tile("s4", "Käse Emmentaler", 259),
            ] }] } };
          }
          return { products: { sections: [{ id: "all", type: "DEFAULT", title: null, products: [] }] } };
        },
      },
      cart: {
        addProductToCart: async () => ({ totalPrice: 0, totalCount: 0 }),
        getCart: async () => ({ totalPrice: 0, totalCount: 0 }),
      },
    };
    const lines = await previewPicnicCart(client, [
      { key: "milk", searchTermDe: "Milch", label: "Milch", packs: 2 },
      { key: "cheese", searchTermDe: "Käse", label: "Käse", packs: 1 },
      { key: "missing", searchTermDe: "Unobtainium", label: "?", packs: 1 },
    ], 0);
    expect(lines[0].selectedProductId).toBe("s1"); // bought before wins
    expect(lines[0].candidates[0].boughtBefore).toBe(true);
    expect(lines[0].candidates[0].displayPriceCents).toBe(129); // real price
    expect(lines[1].needsChoice).toBe(true);
    expect(lines[2].notFound).toBe(true);
  });

  it("add returns the real Picnic total and stops on blocked", async () => {
    const calls: string[] = [];
    const okClient: PicnicClientLike = {
      auth: {
        login: async () => ({ authKey: "k", secondFactorAuthenticationRequired: false }),
        generate2FACode: async () => undefined,
        verify2FACode: async () => ({ authKey: "k2" }),
        logout: async () => undefined,
      },
      catalog: { getSearchResults: async () => ({ products: { sections: [] } }) },
      cart: {
        addProductToCart: async (id: string) => {
          calls.push(id);
          return { totalPrice: 1234, totalCount: calls.length };
        },
        getCart: async () => ({ totalPrice: 1234, totalCount: 2 }),
      },
    };
    const added = await addPicnicCart(okClient, [
      { key: "a", productId: "s1", packs: 2 },
      { key: "b", productId: "s2", packs: 1 },
    ], 0);
    expect(added.added).toHaveLength(2);
    expect(added.cartTotalCents).toBe(1234);
    expect(added.blocked).toBe(false);

    const blockedCalls: string[] = [];
    const blockedClient: PicnicClientLike = {
      ...okClient,
      cart: {
        addProductToCart: async (id: string) => {
          blockedCalls.push(id);
          if (id === "s2") throw Object.assign(new Error("blocked"), { blocked: true });
          return { totalPrice: 100, totalCount: 1 };
        },
        getCart: async () => ({ totalPrice: 100, totalCount: 1 }),
      },
    };
    const stopped = await addPicnicCart(blockedClient, [
      { key: "a", productId: "s1", packs: 1 },
      { key: "b", productId: "s2", packs: 1 },
      { key: "c", productId: "s3", packs: 1 },
    ], 0);
    expect(stopped.blocked).toBe(true);
    expect(stopped.added).toHaveLength(1);
    expect(blockedCalls).toEqual(["s1", "s2"]); // third never attempted
  });
});
