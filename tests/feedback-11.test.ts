import { describe, expect, it } from "vitest";
import {
  MAX_PREPARATIONS, alternativesFor, buildShoppingList, generatePlan, stapleNeeds,
  groupPersons, hasMeat, planNeedsVariantMigration, sharedBaseIngredients,
  slotVariants, type Person, type PlanSlot,
} from "../src/lib/core";
import { RECIPES } from "../src/lib/recipes";
import { demoState, normalizeState } from "../src/lib/state";

const byId = new Map(RECIPES.map((r) => [r.id, r]));
const demo = demoState();

const presence = (lunchKids: boolean): Person["presenceDays"] => ({
  breakfast: Array(7).fill(true),
  lunch: Array(7).fill(lunchKids),
  dinner: Array(7).fill(true),
  snack: Array(7).fill(false),
});
const mk = (id: string, age: number, diets: Person["diets"], lunch = true): Person => ({
  id, name: id, age, likes: [], dislikes: [], diets, allergies: [],
  presence: { breakfast: [true, true], lunch: [true, true], dinner: [true, true], snack: [false, false] },
  presenceDays: presence(lunch),
  breakfast: { preset: "milkCereals" },
});
/** Low-meat adult + standard adult + two kids (generic, no real data). */
const family: Person[] = [
  mk("lowMeatAdult", 43, ["lowMeat"]),
  mk("standardAdult", 40, []),
  mk("kid1", 11, ["kid"], false),
  mk("kid2", 7, ["kid"], false),
];
const plan = (persons = family, objective: "balanced" | "zeroWaste" = "balanced", seed = 7) =>
  generatePlan({
    persons, inventory: [], fixedMeals: [{ id: "sat", day: 5, meal: "dinner", preset: "frozenPizza" }],
    settings: { objective, budget: null, maxWeekdayMinutes: 40, vegetarianDays: 1, includeSnack: false, seed },
  });
const variantFor = (slot: PlanSlot, personId: string) =>
  slotVariants(slot, family).find((v) => v.personIds.includes(personId));

describe("CR11 — a dish per diet-profile group, not one compromise", () => {
  it("dinner variants per group, cook-less sharing allowed (CR11+CR15)", () => {
    const dinners = plan().filter((s) => s.meal === "dinner" && !s.fixedMealId);
    expect(dinners).toHaveLength(6);
    for (const slot of dinners) {
      const variants = slotVariants(slot, family);
      expect(variants.length).toBeGreaterThanOrEqual(1);
      expect(new Set(variants.map((v) => v.recipeId)).size)
        .toBeLessThanOrEqual(MAX_PREPARATIONS);
      // kids always together on an audited kid dish; an adult may only
      // join them on a real family dish, never the kids' menu
      const kidVariant = variantFor(slot, "kid1")!;
      expect(kidVariant.personIds).toContain("kid2");
      expect(byId.get(kidVariant.recipeId)!.kidFriendly).toBe(true);
      const adultsWithKids = kidVariant.personIds
        .filter((id) => id === "lowMeatAdult" || id === "standardAdult");
      if (adultsWithKids.length) {
        expect(["spaghetti-bolognese", "pizza-margherita", "ham-pizza",
          "pesto-pea-penne", "schinkennudeln", "minestrone",
          "chicken-rice-soup", "penne-cream-ham", "roast-chicken-potatoes",
          "turkey-meatballs-penne", "chicken-schnitzel",
          "tomato-basil-spaghetti", "chicken-carrot-pilaf"])
          .toContain(kidVariant.recipeId);
      }
    }
    // most dinners still split adults/kids into 2+ preparations
    const split = dinners.filter((s) => slotVariants(s, family).length >= 2);
    expect(split.length).toBeGreaterThanOrEqual(3);
  });

  it("standard adult gets real meat, low-meat adult mostly does not", () => {
    const dinners = plan().filter((s) => s.meal === "dinner" && !s.fixedMealId);
    const meatFor = (id: string) => dinners.filter((s) => {
      const v = variantFor(s, id);
      return v && hasMeat(byId.get(v.recipeId)!);
    }).length;
    expect(meatFor("standardAdult")).toBeGreaterThanOrEqual(2);
    expect(meatFor("lowMeatAdult")).toBeLessThanOrEqual(2);
    expect(meatFor("standardAdult")).toBeGreaterThan(meatFor("lowMeatAdult"));
  });

  it("shared base happens on real nights (one pot, different proteins)", () => {
    const dinners = plan().filter((s) => s.meal === "dinner" && !s.fixedMealId);
    const withBase = dinners.filter((s) => sharedBaseIngredients(s, family).length > 0);
    expect(withBase.length).toBeGreaterThanOrEqual(2);
  });

  it("presence day-by-day: kids absent at lunch, no kid variant at lunch", () => {
    for (const slot of plan().filter((s) => s.meal === "lunch")) {
      for (const v of slotVariants(slot, family)) {
        expect(v.personIds).not.toContain("kid1");
        expect(v.personIds).not.toContain("kid2");
      }
    }
    // standard adult away one dinner: remaining groups still get dishes
    const away = family.map((p) => p.id === "standardAdult"
      ? { ...p, presenceDays: { ...p.presenceDays!, dinner: [false, true, true, true, true, true, true] } }
      : p);
    const monday = plan(away).find((s) => s.day === 0 && s.meal === "dinner")!;
    expect(variantFor(monday, "standardAdult")).toBeUndefined();
    expect(variantFor(monday, "lowMeatAdult")).toBeDefined();
    expect(variantFor(monday, "kid1")).toBeDefined();
  });

  it("more than 3 profiles merge into at most 3 preparations", () => {
    const many = [
      mk("a", 40, ["vegan"]), mk("b", 38, ["glutenFree"]), mk("c", 35, ["lowMeat"]),
      mk("d", 33, []), mk("e", 9, ["kid"]),
    ];
    expect(groupPersons(many).length).toBeLessThanOrEqual(MAX_PREPARATIONS);
    const slots = generatePlan({
      persons: many, inventory: [], fixedMeals: [],
      settings: { objective: "balanced", budget: null, maxWeekdayMinutes: 45, vegetarianDays: 0, includeSnack: false, seed: 3 },
    });
    for (const slot of slots.filter((s) => s.meal === "dinner")) {
      expect(new Set(slotVariants(slot, many).map((v) => v.recipeId)).size)
        .toBeLessThanOrEqual(MAX_PREPARATIONS);
    }
  });

  it("shopping list aggregates every variant, portioned per group", () => {
    const slot: PlanSlot = {
      day: 0, meal: "dinner", recipeId: "spaghetti-bolognese", locked: false,
      skipped: false, servingsOverride: null, leftover: false,
      variants: [
        { personIds: ["standardAdult"], recipeId: "spaghetti-bolognese" },
        { personIds: ["lowMeatAdult"], recipeId: "lentil-bolognese" },
        { personIds: ["kid1", "kid2"], recipeId: "tomato-basil-spaghetti" },
      ],
    };
    const list = buildShoppingList([slot], family, [
      { id: "s", ingredientId: "spaghetti", name: "Spaghetti", qty: 100, unit: "g", location: "pantry", expiresOn: "2027-06-01" },
    ]);
    // CR25: spaghetti is a staple (check-at-home, never bought);
    // 85 (standard) + 85 (low-meat) + 90×(0.85+0.7) (kids, age-scaled)
    expect(list.find((i) => i.ingredientId === "spaghetti")).toBeUndefined();
    expect(stapleNeeds([slot], family).find((i) => i.ingredientId === "spaghetti")!.needed).toBe(309.5);
    // beef only for the standard adult's portion, lentils only low-meat
    expect(list.find((i) => i.ingredientId === "ground_beef")!.needed).toBe(120);
    expect(list.find((i) => i.ingredientId === "lentils_red")!.needed).toBe(70);
    // no duplicate rows
    expect(new Set(list.map((i) => i.ingredientId)).size).toBe(list.length);
  });

  it("swap alternatives respect the variant's own group", () => {
    const slot = plan().find((s) => s.day === 0 && s.meal === "dinner")!;
    const kidAlts = alternativesFor(slot, family, demo.settings, 6, ["kid1", "kid2"]);
    expect(kidAlts.length).toBeGreaterThan(0);
    expect(kidAlts.every((a) => a.recipe.kidFriendly)).toBe(true);
    const standardAlts = alternativesFor(slot, family, demo.settings, 8, ["standardAdult"]);
    expect(standardAlts.some((a) => hasMeat(a.recipe))).toBe(true);
  });

  it("fixed breakfast and Saturday pizza stay single shared slots", () => {
    const slots = plan();
    expect(slots.filter((s) => s.meal === "breakfast").every((s) => s.fixedBreakfast)).toBe(true);
    const sat = slots.find((s) => s.day === 5 && s.meal === "dinner")!;
    expect(sat.fixedMealId).toBe("sat");
    expect(sat.variants).toBeUndefined();
  });

  it("old single-dish plans migrate; locked slots are preserved", () => {
    const old: PlanSlot[] = [{
      day: 0, meal: "dinner", recipeId: "lentil-bolognese", locked: false,
      skipped: false, servingsOverride: null, leftover: false,
    }];
    expect(planNeedsVariantMigration(old, family)).toBe(true);
    const locked: PlanSlot = {
      day: 1, meal: "dinner", recipeId: "pizza-margherita", locked: true,
      skipped: false, servingsOverride: null, leftover: false,
    };
    const migrated = generatePlan({
      persons: family, inventory: [], fixedMeals: [], existing: [...old, locked],
      settings: { objective: "balanced", budget: null, maxWeekdayMinutes: 40, vegetarianDays: 1, includeSnack: false, seed: 7 },
    });
    const mondayVariants = slotVariants(
      migrated.find((s) => s.day === 0 && s.meal === "dinner")!, family);
    expect(mondayVariants.length).toBeGreaterThanOrEqual(1);
    // everyone present is covered by some variant
    expect(new Set(mondayVariants.flatMap((v) => v.personIds)).size).toBe(4);
    expect(migrated.find((s) => s.day === 1 && s.meal === "dinner")!.recipeId)
      .toBe("pizza-margherita");
    // saved state with variants round-trips through normalizeState
    const state = normalizeState({ persons: family, inventory: [], slots: migrated });
    expect(state.slots[0].variants ?? state.slots.find((s) => s.variants)?.variants).toBeDefined();
  });

  it("catalogue has real meat dishes and tasty low-meat dishes", () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(90);
    const dinners = RECIPES.filter((r) => r.mealTypes.includes("dinner"));
    expect(dinners.filter(hasMeat).length).toBeGreaterThanOrEqual(18);
    expect(dinners.filter((r) => !hasMeat(r)).length).toBeGreaterThanOrEqual(25);
    for (const id of ["beef-burger-wedges", "schinkennudeln", "pasta-e-ceci",
      "zucchini-frittata-potatoes", "lemon-zucchini-risotto"]) {
      expect(byId.has(id), id).toBe(true);
    }
  });
});
