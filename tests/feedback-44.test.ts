import { describe, expect, it } from "vitest";
import {
  generatePlan, inventoryCoverage, buildShoppingList, setCustomRecipes,
  stockLots, type InventoryItem, type PlanSlot,
} from "../src/lib/core";
import {
  customRecipesToRecipes, emptyCustomRecipe, parseIngredientLine,
  type CustomRecipe,
} from "../src/lib/custom-recipes";
import { buildGroceryPlan } from "../src/lib/grocery";
import { family25, fixed25, settings25 } from "./feedback-25.test";

const TODAY = new Date("2026-12-28T12:00:00");
const inv = (id: string, ingredientId: string, name: string, qty: number,
  unit: "g" | "ml" | "pc", expiresOn: string): InventoryItem => ({
  id, ingredientId, name, qty, unit, location: "fridge",
  expiresOn, expiryBucket: "thisWeek",
});

/** the reported real fridge (CR44): crudo 1kg, NO cotto, mortadella, milk, eggs. */
const sampleFridge: InventoryItem[] = [
  inv("m1", "prosciutto", "Prosciutto crudo", 1000, "g", "2026-12-31"),
  inv("m2", "mortadella", "Mortadella", 100, "g", "2026-12-31"),
  inv("m3", "milk", "Latte", 1200, "ml", "2026-12-29"),
  inv("m4", "egg", "Uova", 4, "pc", "2026-12-29"),
  inv("m5", "provolone", "Provolone", 200, "g", "2026-12-31"),
  inv("m6", "mandarin", "Mandarini", 500, "g", "2026-12-31"),
  // Catalogue extra with no recipe ingredient: must still be declared.
  inv("m7", "skyr", "Skyr", 500, "g", "2026-12-30"),
];

function sampleBook(): CustomRecipe[] {
  const rows: [string, string, Partial<CustomRecipe>][] = [
    ["Piadina prosciutto e provola",
      "Piadine 4\nProsciutto crudo 200 g\nProvolone 150 g",
      { meat: true, dairy: true, kids: "Both", temperature: "COLD" }],
    ["Piselli e prosciutto",
      "Pisellini 400 g\nProsciutto cotto 120 g\nCipolla 1",
      { meat: true, kids: "Both" }],
    ["Pasta al pesto", "Penne 320 g\nPesto 100 g",
      { vegetarian: true, kids: "Both", carbs: true }],
    ["Frittata di verdure", "Uova 6\nZucchine 300 g\nLatte 100 ml",
      { dairy: true, kids: "Both" }],
    ["Polpette al sugo", "Macinato di manzo 500 g\nPassata 400 g",
      { meat: true, kids: "Both" }],
    ["Salmone al forno", "Filetto di salmone 500 g\nPatate 800 g", { fish: true }],
    ["Insalata mista", "Insalata\nPomodorini 300 g\nCetrioli 2",
      { vegetarian: true, temperature: "COLD" }],
    ["Wrap al salmone", "Tortillas 4\nSalmone 200 g\nInsalata",
      { fish: true, kids: "Both", temperature: "COLD" }],
    ["Pasta al tonno", "Spaghetti 320 g\nTonno sott'olio 200 g",
      { fish: true, kids: "Both", carbs: true }],
    ["Crema di carote", "Carote 800 g\nPatate 300 g\nPanna 100 ml",
      { vegetarian: true }],
    ["Toast formaggio", "Pan bauletto 8 fette\nFormaggio 160 g",
      { dairy: true, kids: "Both" }],
    ["Bastoncini di pesce", "Merluzzo 400 g\nPangrattato 100 g\nUova 2",
      { fish: true, kids: "Both" }],
  ];
  return rows.map(([name, ingredientsText, extra], i) => ({
    ...emptyCustomRecipe(`sample-${i}`), name, ingredientsText,
    frequencyNum: 1, frequencyTime: "w" as const, servings: 4, ...extra,
  }));
}

const slotWith = (recipeId: string): PlanSlot[] => [{
  day: 0, meal: "dinner", recipeId, locked: false, skipped: false,
  servingsOverride: null, leftover: false,
  variants: [{ personIds: family25.map((p) => p.id), recipeId }],
} as PlanSlot];

describe("CR44 crudo / cotto / mortadella are distinct", () => {
  it("textual mapping keeps them distinct", () => {
    expect(parseIngredientLine("Prosciutto crudo 200 g", 4).ingredientId).toBe("prosciutto");
    expect(parseIngredientLine("Prosciutto cotto 200 g", 4).ingredientId).toBe("ham");
    expect(parseIngredientLine("Mortadella 100 g", 4).ingredientId).toBe("mortadella");
  });

  it("home lots keep their true identity", () => {
    const { lots } = stockLots(sampleFridge, TODAY);
    expect(lots.find((l) => l.itemId === "m1")?.ingredientId).toBe("prosciutto");
    expect(lots.find((l) => l.itemId === "m2")?.ingredientId).toBe("mortadella");
  });

  it("a crudo recipe consumes crudo and shows crudo, no substitution", () => {
    setCustomRecipes(customRecipesToRecipes(sampleBook()));
    try {
      const slots = slotWith("sample-0");
      const list = buildShoppingList(slots, family25, sampleFridge, []);
      const crudo = list.find((i) => i.ingredientId === "prosciutto");
      expect(crudo, "crudo on shopping list").toBeTruthy();
      expect(crudo!.fromInventory).toBeGreaterThan(0);
      expect(crudo!.substitutions ?? []).toEqual([]);
      expect(list.find((i) => i.ingredientId === "ham")).toBeUndefined();
      const cov = inventoryCoverage(slots, family25, sampleFridge, [], TODAY, "mine");
      expect(cov.urgentUsedItems.map((x) => x.name)).toContain("Prosciutto crudo");
      expect(cov.substitutions.filter((x) => x.needId === "prosciutto")).toEqual([]);
    } finally { setCustomRecipes([]); }
  });

  it("crudo covering a cotto recipe is a declared substitution on the true lot", () => {
    setCustomRecipes(customRecipesToRecipes(sampleBook()));
    try {
      const slots = slotWith("sample-1"); // Piselli e prosciutto (cotto)
      const list = buildShoppingList(slots, family25, sampleFridge, []);
      const cotto = list.find((i) => i.ingredientId === "ham");
      expect(cotto!.fromInventory).toBeGreaterThan(0);
      expect(cotto!.substitutions?.map((x) => x.ingredientId)).toContain("prosciutto");
      const cov = inventoryCoverage(slots, family25, sampleFridge, [], TODAY, "mine");
      expect(cov.substitutions).toContainEqual(expect.objectContaining({
        needId: "ham", lotIngredientId: "prosciutto", name: "Prosciutto crudo",
      }));
      expect(cov.urgentUsedItems.map((x) => x.name)).toContain("Prosciutto crudo");
      const grocery = buildGroceryPlan({
        slots, persons: family25, inventory: sampleFridge, fixedMeals: [],
      });
      const item = grocery.items.find((i) => i.ingredientId === "ham");
      expect(item?.substitutions?.map((x) => x.ingredientId)).toContain("prosciutto");
    } finally { setCustomRecipes([]); }
  });
});

describe("CR44 sample fixture: only-mine, zero waste, complete urgent accounting", () => {
  it("crudo used and declared used; mortadella used or declared; nothing silent", () => {
    setCustomRecipes(customRecipesToRecipes(sampleBook()));
    try {
      const slots = generatePlan({
        persons: family25, inventory: sampleFridge, fixedMeals: fixed25,
        settings: { ...settings25, objective: "zeroWaste", recipeSource: "mine" },
        today: TODAY,
      });
      const cov = inventoryCoverage(slots, family25, sampleFridge, fixed25, TODAY, "mine");
      console.log("CR44", JSON.stringify({
        urgent: `${cov.urgentUsed}/${cov.urgentTotal}`,
        used: cov.urgentUsedItems.map((x) => x.name),
        declared: cov.toUseNow.map((x) => `${x.name}:${x.reason}`),
        substitutions: cov.substitutions,
      }));
      // Complete accounting: every urgent entry used, declared unused,
      // or flagged to-check. Includes the skyr catalogue extra.
      expect(cov.urgentUsed + cov.toUseNow.length + cov.toCheck.length)
        .toBe(cov.urgentTotal);
      expect(cov.urgentTotal).toBe(sampleFridge.length);
      const accounted = new Set([
        ...cov.urgentUsedItems.map((x) => x.name),
        ...cov.toUseNow.map((x) => x.name),
        ...cov.toCheck.map((x) => x.name),
      ]);
      for (const item of sampleFridge) {
        expect(accounted.has(item.name), `${item.name} silent`).toBe(true);
      }
      expect(cov.urgentUsedItems.map((x) => x.name)).toContain("Prosciutto crudo");
    } finally { setCustomRecipes([]); }
  }, 120000);
});
