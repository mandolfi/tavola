import { describe, expect, it } from "vitest";
import {
  generatePlan, planPreparations, setExtraRecipes, slotVariants,
  type Person,
} from "../src/lib/core";
import {
  mapMeal, mealTypesForExternal, translateMealName,
  translateUnmappedIngredient, type TheMealDbMeal,
} from "../src/lib/themealdb";

const presence = (lunch: boolean): Person["presenceDays"] => ({
  breakfast: Array(7).fill(true), lunch: Array(7).fill(lunch),
  dinner: Array(7).fill(true), snack: Array(7).fill(false),
});
const mk = (id: string, age: number, diets: Person["diets"], lunch = true): Person => ({
  id, name: id, age, likes: [], dislikes: [], diets, allergies: [],
  presence: { breakfast: [true, true], lunch: [true, true], dinner: [true, true], snack: [false, false] },
  presenceDays: presence(lunch), breakfast: { preset: "milkCereals" },
});
/** Low-meat adult + standard adult + two kids (generic, no real data). */
const family: Person[] = [
  mk("lowMeat", 43, ["lowMeat"]), mk("standard", 40, []),
  mk("kid1", 11, ["kid"], false), mk("kid2", 7, ["kid"], false),
];

const meal = (partial: Partial<TheMealDbMeal>): TheMealDbMeal => ({
  idMeal: "1", strMeal: "X", strCategory: "Pasta", strArea: "Italian",
  strInstructions: "Cook it.\nServe it.",
  strIngredient1: "Macaroni", strMeasure1: "400g",
  strIngredient2: "Cheddar Cheese", strMeasure2: "200g",
  strIngredient3: "Milk", strMeasure3: "300ml",
  strIngredient4: "Eggs", strMeasure4: "2",
  strIngredient5: "Butter", strMeasure5: "50g",
  ...partial,
});

const externalFixtures = [
  meal({ idMeal: "101", strMeal: "Macaroni Pie" }),
  meal({
    idMeal: "102", strMeal: "Boxty Breakfast", strCategory: "Pork",
    strIngredient1: "Potatoes", strMeasure1: "500g",
    strIngredient2: "Bacon", strMeasure2: "200g",
    strIngredient3: "Eggs", strMeasure3: "4",
    strIngredient4: "Milk", strMeasure4: "200ml",
    strIngredient5: "Plain Flour", strMeasure5: "100g",
  }),
  meal({
    idMeal: "103", strMeal: "Chick-Fil-A Sandwich", strCategory: "Chicken",
    strIngredient1: "Chicken Breast", strMeasure1: "2",
    strIngredient2: "Plain Flour", strMeasure2: "100g",
    strIngredient3: "Eggs", strMeasure3: "1",
    strIngredient4: "Milk", strMeasure4: "100ml",
    strIngredient5: "Sesame Seed Burger Buns", strMeasure5: "4",
  }),
  meal({
    idMeal: "104", strMeal: "Bang bang prawn salad", strCategory: "Seafood",
    strIngredient1: "Prawns", strMeasure1: "400g",
    strIngredient2: "Rice Noodles", strMeasure2: "200g",
    strIngredient3: "Cucumber", strMeasure3: "1",
    strIngredient4: "Peanut Butter", strMeasure4: "3 tbsp",
    strIngredient5: "Coconut Milk", strMeasure5: "200ml",
  }),
  meal({ idMeal: "105", strMeal: "Macaroni Pudding" }),
  meal({
    idMeal: "106", strMeal: "Beef and Mustard Pie", strCategory: "Beef",
    strIngredient1: "Beef", strMeasure1: "600g",
    strIngredient2: "Onion", strMeasure2: "1",
    strIngredient3: "Carrots", strMeasure3: "200g",
    strIngredient4: "Plain Flour", strMeasure4: "300g",
    strIngredient5: "Butter", strMeasure5: "100g",
  }),
];

describe("CR15 cook as little as possible", () => {
  it("no dish is cooked twice in a week; preparations stay low", () => {
    for (const objective of ["balanced", "zeroWaste", "lowCost", "quick"] as const) {
      for (const seed of [1, 7, 42]) {
        const slots = generatePlan({
          persons: family, inventory: [],
          fixedMeals: [{ id: "sat", day: 5, meal: "dinner", preset: "frozenPizza" }],
          settings: {
            objective, budget: null, maxWeekdayMinutes: 40,
            vegetarianDays: 1, includeSnack: false, seed,
          },
        });
        const m = planPreparations(slots, family);
        // The Macaroni-Pie case: same recipe, different group/meal,
        // cooked again without a leftover relation.
        expect(m.repeatCooks, `${objective}/${seed}`).toBe(0);
        // Was 32 (every group separate at every meal) before CR15.
        expect(m.preparations, `${objective}/${seed}`).toBeLessThanOrEqual(23);
        expect(m.leftoverUses).toBeGreaterThanOrEqual(1);
      }
    }
  }, 60000);

  it("leftovers are declared with where they were cooked", () => {
    const slots = generatePlan({
      persons: family, inventory: [], fixedMeals: [],
      settings: {
        objective: "zeroWaste", budget: null, maxWeekdayMinutes: 40,
        vegetarianDays: 0, includeSnack: false, seed: 7,
      },
    });
    const leftovers = slots.flatMap((s) =>
      slotVariants(s, family).filter((v) => v.leftover)
        .map((v) => ({ slot: s, v })));
    expect(leftovers.length).toBeGreaterThanOrEqual(1);
    for (const { slot, v } of leftovers) {
      expect(v.leftoverFrom).toBeDefined();
      // source meal really cooked that dish earlier
      const src = slots.find((s) =>
        s.day === v.leftoverFrom!.day && s.meal === v.leftoverFrom!.meal)!;
      expect(slotVariants(src, family)
        .some((x) => x.recipeId === v.recipeId && !x.leftover)).toBe(true);
      expect(slot.day >= v.leftoverFrom!.day).toBe(true);
    }
  });

  it("meal sensibility: no breakfast/sandwich/salad at dinner, no pudding", () => {
    expect(mealTypesForExternal("Boxty Breakfast")).toEqual(["breakfast"]);
    expect(mealTypesForExternal("Chick-Fil-A Sandwich")).toEqual(["lunch"]);
    expect(mealTypesForExternal("Bang bang prawn salad")).toEqual(["lunch"]);
    expect(mealTypesForExternal("Macaroni Pudding")).toBeNull();
    expect(mapMeal(externalFixtures[4])).toBeNull(); // pudding rejected

    const recipes = externalFixtures.map(mapMeal)
      .filter(Boolean).map((m) => m!.recipe);
    setExtraRecipes(recipes);
    try {
      for (const seed of [1, 7, 42, 99]) {
        const slots = generatePlan({
          persons: family, inventory: [], fixedMeals: [],
          settings: {
            objective: "balanced", budget: null, maxWeekdayMinutes: 60,
            vegetarianDays: 0, includeSnack: false, seed,
          },
        });
        for (const slot of slots) {
          for (const v of slotVariants(slot, family)) {
            if (slot.meal === "dinner") {
              expect(v.recipeId).not.toBe("themealdb-102"); // Boxty Breakfast
              expect(v.recipeId).not.toBe("themealdb-103"); // sandwich
              expect(v.recipeId).not.toBe("themealdb-104"); // salad
            }
            expect(v.recipeId).not.toBe("themealdb-105"); // pudding
          }
        }
        expect(planPreparations(slots, family).repeatCooks).toBe(0);
      }
    } finally {
      setExtraRecipes([]);
    }
  });
});

describe("CR16 TheMealDB translation", () => {
  it("curated names IT/DE, proper names stay proper", () => {
    expect(translateMealName("Macaroni Pie", "it"))
      .toBe("Pasta al forno con formaggio");
    expect(translateMealName("Macaroni Pie", "de"))
      .toBe("Makkaroni-Käse-Auflauf");
    expect(translateMealName("Chick-Fil-A Sandwich", "it"))
      .toContain("panino al pollo fritto");
    expect(translateMealName("Fettuccine Alfredo", "it"))
      .toBe("Fettuccine Alfredo");
    expect(translateMealName("Baked salmon with fennel & tomatoes", "de"))
      .toBe("Gebackener Lachs mit Fenchel und Tomaten");
    // unknown proper name: kept, not mangled
    expect(translateMealName("Ayam Percik", "it")).toBe("Ayam Percik");
    const mapped = mapMeal(externalFixtures[0])!;
    expect(mapped.recipe.names.it).toBe("Pasta al forno con formaggio");
    expect(mapped.recipe.names.en).toBe("Macaroni Pie");
  });

  it("unmapped ingredients translated where known", () => {
    expect(translateUnmappedIngredient("Fish Sauce (2 tbsp)", "it"))
      .toBe("Salsa di pesce (2 tbsp)");
    expect(translateUnmappedIngredient("Sesame Seed Burger Buns (4)", "de"))
      .toBe("Burgerbrötchen mit Sesam (4)");
    expect(translateUnmappedIngredient("Mirin (1/4 cup)", "it"))
      .toBe("Mirin (1/4 cup)");
  });
});
