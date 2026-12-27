import { describe, expect, it } from "vitest";
import {
  buildShoppingList, generatePlan, inventoryCoverage, isPastaRecipe, planPreparations, recipeById, stapleNeeds,
  slotVariants, type InventoryItem, type Person,
} from "../src/lib/core";
import { ingredientById } from "../src/lib/recipes";

const presence = (lunch: boolean): Person["presenceDays"] => ({
  breakfast: Array(7).fill(true), lunch: Array(7).fill(lunch),
  dinner: Array(7).fill(true), snack: Array(7).fill(false),
});
const mk = (id: string, age: number, diets: Person["diets"], lunch = true,
  extra: Partial<Person> = {}): Person => ({
  id, name: id, age, likes: [], dislikes: [], diets, allergies: [],
  presence: { breakfast: [true, true], lunch: [true, true], dinner: [true, true], snack: [false, false] },
  presenceDays: presence(lunch), breakfast: { preset: "milkCereals" }, ...extra,
});

/** Generic family mirroring the rules Marco described (no real data in
 *  code): vegetarian adult, standard adult, kid, kid who eats a short
 *  accepted list and no rice. */
export const family25: Person[] = [
  mk("veg", 43, ["vegetarian"]),
  mk("standard", 40, [], true, { breakfast: { preset: "milkBiscuits" } }),
  mk("kid1", 11, ["kid"], false, { breakfast: { preset: "snackCake" } }),
  mk("kid2", 7, ["kid"], false, {
    dislikes: ["rice"],
    acceptedRecipeIds: [
      "pesto-pea-penne", "fish-fingers-peas", "oven-chicken-nuggets",
      "hot-dog", "beef-burger-wedges", "salmon-wrap", "ham-cheese-wrap",
      "mozzarella-tomato-bread", "cheese-toast", "mini-pizzette-toast",
      "spaghetti-bolognese", "tomato-basil-spaghetti",
    ],
    acceptedOnly: true, breakfast: { preset: "snackCake" },
  }),
];

const TODAY = new Date("2026-12-28T12:00:00"); // Monday
const iso = (plus: number) => {
  const d = new Date(TODAY); d.setDate(d.getDate() + plus);
  return d.toISOString().slice(0, 10);
};
let n = 0;
const inv = (ingredientId: string, qty: number, plus: number,
  location: InventoryItem["location"] = "fridge"): InventoryItem => ({
  id: `inv${++n}`, ingredientId, name: ingredientById.get(ingredientId)?.names.en ?? ingredientId,
  qty, unit: ingredientById.get(ingredientId)?.unit ?? "g",
  location, expiresOn: iso(plus),
  expiryBucket: plus <= 7 ? "thisWeek" : plus <= 14 ? "nextWeek" : plus <= 21 ? "afterNextWeek" : "longLife",
});

/** Rich realistic home inventory: 50 entries, mixed expiries. */
export const inventory25: InventoryItem[] = [
  inv("chicken_breast", 600, 1), inv("spinach", 300, 2), inv("zucchini", 800, 3),
  inv("tomato", 1000, 4), inv("bell_pepper", 4, 5), inv("mushroom", 400, 2),
  inv("broccoli", 500, 6), inv("carrot", 1000, 9), inv("potato", 2000, 14),
  inv("onion", 1000, 20, "pantry"), inv("garlic", 3, 30, "pantry"),
  inv("lettuce", 1, 2), inv("cucumber", 2, 4), inv("eggplant", 2, 5),
  inv("green_beans", 500, 5), inv("cauliflower", 1, 6), inv("lemon", 3, 10),
  inv("apple", 6, 9), inv("banana", 5, 3), inv("salmon_fillet", 500, 1),
  inv("ground_beef", 500, 2), inv("ham", 200, 4), inv("bacon", 150, 6),
  inv("milk", 2000, 5), inv("yogurt_greek", 500, 3), inv("quark", 500, 8),
  inv("mozzarella", 250, 4), inv("gouda", 400, 12), inv("parmesan", 200, 25),
  inv("feta", 200, 9), inv("butter", 250, 20), inv("cream", 400, 4),
  inv("egg", 10, 9), inv("tofu", 400, 6), inv("hummus", 200, 3),
  inv("frozen_peas", 600, 60, "freezer"), inv("frozen_pizza", 4, 60, "freezer"),
  inv("spaghetti", 1000, 120, "pantry"), inv("penne", 500, 120, "pantry"),
  inv("rice", 1000, 120, "pantry"), inv("flour", 1000, 120, "pantry"),
  inv("sugar", 500, 180, "pantry"), inv("olive_oil", 750, 180, "pantry"),
  inv("canned_tomato", 800, 90, "pantry"), inv("lentils_red", 500, 120, "pantry"),
  inv("chickpeas", 400, 120, "pantry"), inv("tuna_canned", 2, 90, "pantry"),
  inv("pesto", 190, 30, "pantry"), inv("breadcrumbs", 200, 90, "pantry"),
  inv("tortilla_wrap", 6, 8, "pantry"),
];

export const settings25 = {
  objective: "balanced" as const, budget: null, maxWeekdayMinutes: 40,
  vegetarianDays: 1, includeSnack: false, seed: 7,
};
export const fixed25 = [{ id: "sat", day: 5, meal: "dinner" as const, preset: "frozenPizza" as const }];

describe("CR25 inventory first", () => {
  it("fixture has 50 entries", () => {
    expect(inventory25.length).toBe(50);
  });

  it("plan is built from what is at home first, shopping is the residue", () => {
    const slots = generatePlan({
      persons: family25, inventory: inventory25, fixedMeals: fixed25,
      settings: settings25, today: TODAY,
    });
    const cov = inventoryCoverage(slots, family25, inventory25, fixed25, TODAY);
    const list = buildShoppingList(slots, family25, inventory25, fixed25);
    const prep = planPreparations(slots, family25);
    console.log("CR25 metrics", JSON.stringify({ ...cov, preparations: prep.preparations,
      repeatCooks: prep.repeatCooks, shoppingItems: list.filter((i) => i.packs > 0).length }, null, 1));
    expect(cov.coveragePct).toBeGreaterThanOrEqual(65);
    expect(cov.coveragePctWithStaples).toBeGreaterThan(56); // baseline before CR25
    expect(cov.urgentUsed).toBeGreaterThanOrEqual(Math.ceil(cov.urgentTotal * 0.7));
    expect(cov.duplicateBuys).toBe(0);
    expect(prep.repeatCooks).toBe(0);
  }, 60000);
});

describe("CR25 family rules", () => {
  const plan = (extra = {}) => generatePlan({
    persons: family25, inventory: inventory25, fixedMeals: fixed25,
    settings: settings25, today: TODAY, ...extra,
  });
  const variantsOf = (slots: ReturnType<typeof plan>, personId: string) =>
    slots.flatMap((s) => slotVariants(s, family25)
      .filter((v) => v.personIds.includes(personId))
      .map((v) => ({ slot: s, v, recipe: recipeById(v.recipeId)! })));

  it("accepted-only kid gets only accepted dishes, never rice", () => {
    const slots = plan();
    const mine = variantsOf(slots, "kid2");
    expect(mine.length).toBeGreaterThanOrEqual(6);
    for (const { recipe } of mine) {
      expect(family25[3].acceptedRecipeIds).toContain(recipe.id);
      expect(recipe.ingredients.some((i) => i.id === "rice")).toBe(false);
    }
  }, 60000);

  it("pasta max 3 slots/person/week and same dish max 2 slots", () => {
    const slots = plan();
    for (const person of family25) {
      const mine = variantsOf(slots, person.id)
        .filter(({ slot }) => slot.meal === "lunch" || slot.meal === "dinner");
      expect(mine.filter(({ recipe }) => isPastaRecipe(recipe)).length,
        person.id).toBeLessThanOrEqual(3);
      const counts = new Map<string, number>();
      for (const { recipe } of mine) counts.set(recipe.id, (counts.get(recipe.id) ?? 0) + 1);
      for (const [id, n] of counts) expect(n, `${person.id}:${id}`).toBeLessThanOrEqual(2);
    }
  }, 60000);

  it("lunch is leftovers or no-cook; dinner batches stay bounded", () => {
    const slots = plan();
    const lunches = slots.filter((s) => s.meal === "lunch" && !s.skipped && !s.fixedMealId);
    const freshCookedLunch = lunches.filter((s) =>
      slotVariants(s, family25).some((v) => !v.leftover
        && !/salad|wrap|sandwich|toast|roll/i.test(v.recipeId)));
    expect(freshCookedLunch.length).toBeLessThanOrEqual(2);
    const freshDinnerSlots = slots.filter((s) => s.meal === "dinner" && !s.fixedMealId
      && slotVariants(s, family25).some((v) => !v.leftover));
    expect(freshDinnerSlots.length).toBeLessThanOrEqual(6);
    console.log("CR25 lunch/dinner", {
      lunches: lunches.length, freshCookedLunch: freshCookedLunch.length,
      freshDinnerSlots: freshDinnerSlots.length,
    });
  }, 60000);

  it("staples never on the shopping list, shown as check-at-home", () => {
    const slots = plan();
    const list = buildShoppingList(slots, family25, inventory25, fixed25);
    for (const id of ["spaghetti", "penne", "rice", "flour", "sugar", "garlic", "onion", "butter", "olive_oil"]) {
      expect(list.find((i) => i.ingredientId === id), id).toBeUndefined();
    }
    expect(stapleNeeds(slots, family25, fixed25).length).toBeGreaterThan(0);
  }, 60000);

  it("vegetarian swap shares a base with the standard dish most dinners", () => {
    const slots = plan();
    let shared = 0, both = 0;
    for (const s of slots.filter((x) => x.meal === "dinner" && !x.fixedMealId)) {
      const veg = slotVariants(s, family25).find((v) => v.personIds.includes("veg"));
      const std = slotVariants(s, family25).find((v) => v.personIds.includes("standard"));
      if (!veg || !std) continue;
      both++;
      const a = recipeById(veg.recipeId)!, b = recipeById(std.recipeId)!;
      if (a.id === b.id || a.ingredients.some((i) => b.ingredients.some((x) => x.id === i.id))) shared++;
    }
    console.log("CR25 veg swap shared base", shared, "/", both);
    expect(shared).toBeGreaterThanOrEqual(Math.ceil(both / 2));
  }, 60000);

  it("history avoidance and weather influence without inventing data", async () => {
    const { parseMetForecast } = await import("../src/lib/weather");
    const parsed = parseMetForecast({ properties: { meta: { updated_at: "2026-12-27T11:00:00Z" },
      timeseries: [{ time: "2026-12-28T12:00:00Z", data: { instant: { details: { air_temperature: 30 } } } }] } });
    expect(parsed?.tempsByWeekday[0]).toBe(30);
    expect(parseMetForecast({})).toBeNull();
    const slots = plan({ avoidRecipeIds: ["spaghetti-bolognese", "pesto-pea-penne"],
      weatherByDay: [30, 30, 30, 30, 30, 30, 30] });
    const cooked = slots.flatMap((s) => slotVariants(s, family25)
      .filter((v) => !v.leftover).map((v) => v.recipeId));
    expect(cooked).not.toContain("spaghetti-bolognese");
  }, 60000);
});
