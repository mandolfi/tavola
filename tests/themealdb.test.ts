import { describe, expect, it } from "vitest";
import { mapMeal, parseMeasure, type TheMealDbMeal } from "../src/lib/themealdb";
import { generatePlan, setExtraRecipes, slotVariants } from "../src/lib/core";
import { demoState } from "../src/lib/state";

const fixture: TheMealDbMeal = {
  idMeal: "52772",
  strMeal: "Teriyaki Chicken Casserole",
  strCategory: "Chicken",
  strArea: "Japanese",
  strInstructions: "Preheat oven.\nCook the chicken.\nServe with rice.",
  strMealThumb: "https://www.themealdb.com/images/media/meals/example.jpg",
  strSource: "https://example.com/recipe",
  strIngredient1: "Chicken Breasts", strMeasure1: "2",
  strIngredient2: "Rice", strMeasure2: "2 cups",
  strIngredient3: "Soy Sauce", strMeasure3: "1/2 cup",
  strIngredient4: "Carrots", strMeasure4: "200g",
  strIngredient5: "Garlic", strMeasure5: "2 cloves",
  strIngredient6: "Corn Starch", strMeasure6: "2 tbsp",
  strIngredient7: "Mirin", strMeasure7: "1/4 cup",
};

describe("CR14 TheMealDB mapping (fixture, no network)", () => {
  it("maps a real-shaped meal, never kid, name translated (CR16)", () => {
    const mapped = mapMeal(fixture);
    expect(mapped).not.toBeNull();
    expect(mapped!.recipe.kidFriendly).toBe(false);
    expect(mapped!.recipe.source).toBe("themealdb");
    expect(mapped!.recipe.names.en).toBe("Teriyaki Chicken Casserole");
    expect(mapped!.recipe.names.it).toBe("Pollo teriyaki al forno");
    expect(mapped!.recipe.names.de).toBe("Teriyaki-Hähnchen-Auflauf");
    expect(mapped!.recipe.sourceUrl).toBe("https://example.com/recipe");
    expect(mapped!.mapped).toBeGreaterThanOrEqual(5);
    expect(mapped!.recipe.unmappedIngredients?.join(" ")).toContain("Mirin");
  });

  it("quality gate rejects poorly mapped and non-main categories", () => {
    expect(mapMeal({ ...fixture, strCategory: "Dessert" })).toBeNull();
    expect(mapMeal({
      idMeal: "1", strMeal: "Mystery", strCategory: "Beef",
      strIngredient1: "Unobtainium", strMeasure1: "1",
      strIngredient2: "Moon Dust", strMeasure2: "2g",
      strIngredient3: "Beef", strMeasure3: "500g",
    })).toBeNull();
  });

  it("parses measures with declared conversions, per serving", () => {
    expect(parseMeasure("400g", "g")).toBe(100);
    expect(parseMeasure("1 kg", "g")).toBe(250);
    expect(parseMeasure("1/2 cup", "ml")).toBe(30);
    expect(parseMeasure("2 tbsp", "ml")).toBe(7.5);
    expect(parseMeasure("2 cloves", "pc")).toBe(0.5);
    expect(parseMeasure("to taste", "g")).toBeNull();
  });

  it("external recipes join the plan pool; kids still get local kid dishes", () => {
    const mapped = mapMeal(fixture)!;
    setExtraRecipes([mapped.recipe]);
    try {
      const base = demoState();
      const slots = generatePlan({
        persons: base.persons, inventory: base.inventory,
        settings: { ...base.settings, seed: 3 }, fixedMeals: base.fixedMeals,
      });
      const kidIds = new Set(base.persons.filter((p) => p.diets.includes("kid")).map((p) => p.id));
      for (const slot of slots) {
        for (const v of slotVariants(slot, base.persons)) {
          if (v.personIds.some((id) => kidIds.has(id))) {
            expect(v.recipeId.startsWith("themealdb-")).toBe(false);
          }
        }
      }
    } finally {
      setExtraRecipes([]);
    }
  });
});
