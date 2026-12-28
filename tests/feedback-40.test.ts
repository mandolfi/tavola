import { describe, expect, it } from "vitest";
import {
  generatePlan, inventoryCoverage, buildShoppingList, setCustomRecipes,
} from "../src/lib/core";
import {
  customRecipesToRecipes, emptyCustomRecipe, parseIngredientLine,
  type CustomRecipe,
} from "../src/lib/custom-recipes";
import { family25, inventory25, settings25, fixed25 } from "./feedback-25.test";

const TODAY = new Date("2026-12-28T12:00:00");

describe("CR40 Italian ingredient matching", () => {
  it("plurals, preparations, brands and parentheses map to catalogue", () => {
    const cases: [string, string][] = [
      ["Petti di pollo a fette 600 g", "chicken_breast"],
      ["Pomodorini ciliegino 400 g", "tomato"],
      ["Scamorza (provola) 200 g", "mozzarella"],
      ["Grana Padano DOP 50 g", "parmesan"],
      ["Pisellini surgelati 300 g", "frozen_peas"],
      ["Olio extravergine d'oliva q.b.", "olive_oil"],
      ["Sale fino q.b.", "salt"],
      ["Pepe nero qb", "black_pepper"],
      ["Sedano 2 coste", "celery"],
      ["Porri 300 g", "leek"],
      ["Rucola 100 g", "rocket"],
      ["Acciughe sott'olio 30 g", "anchovies"],
      ["Cipolla rossa 1", "onion"],
      ["Zucchina 2", "zucchini"],
      ["Succo di limone ½", "lemon"],
    ];
    for (const [line, id] of cases) {
      expect(parseIngredientLine(line, 4).ingredientId, line).toBe(id);
    }
  });

  it("mapped ingredient without quantity still consumes home stock (declared assumption)", () => {
    const cr: CustomRecipe = {
      ...emptyCustomRecipe("x1"), name: "Pollo alle erbe", meat: true,
      ingredientsText: "Petto di pollo\nPrezzemolo fresco\nOlio q.b.\nSale fino qb",
    };
    const [r] = customRecipesToRecipes([cr]);
    expect(r.ingredients.map((i) => i.id)).toContain("chicken_breast");
    expect(r.ingredients.find((i) => i.id === "chicken_breast")?.assumed).toBe(true);
    expect(r.quantityBasis).toBe("custom-assumed-qty");
    expect(r.unmappedIngredients).toEqual([]);
  });
});

/** Synthetic Excel-style book: Italian free-text ingredients, many
 *  without quantities, frequencies and kid marks like a real book. */
function syntheticBook(): CustomRecipe[] {
  const rows: [string, string, Partial<CustomRecipe>][] = [
    ["Pollo al limone", "Petti di pollo 600 g\nLimoni 2\nPrezzemolo fresco\nOlio extravergine q.b.\nSale fino qb", { meat: true }],
    ["Spinaci saltati", "Spinaci freschi 300 g\nAglio 1 spicchio\nOlio q.b.", { vegetarian: true }],
    ["Funghi trifolati", "Funghi champignon 400 g\nPrezzemolo\nAglio", { vegetarian: true }],
    ["Zucchine grigliate", "Zucchine 800 g\nMenta\nOlio q.b.", { vegetarian: true }],
    ["Insalata mista", "Insalata\nCetrioli 2\nPomodorini 300 g", { vegetarian: true, temperature: "COLD" }],
    ["Salmone al forno", "Filetto di salmone 500 g\nLimone 1\nPatate 800 g", { fish: true }],
    ["Polpette al sugo", "Macinato di manzo 500 g\nPassata di pomodoro 400 g\nPangrattato", { meat: true, kids: "Both" }],
    ["Pasta al pesto", "Penne 320 g\nPesto 100 g\nFagiolini 200 g", { vegetarian: true, kids: "Both", carbs: true }],
    ["Frittata di verdure", "Uova 6\nZucchine 300 g\nParmigiano grattugiato 40 g", { dairy: true, kids: "Both" }],
    ["Melanzane alla parmigiana", "Melanzane 2\nMozzarella 250 g\nPassata 400 g\nBasilico fresco", { dairy: true, vegetarian: true }],
    ["Broccoli al vapore", "Broccoli 500 g\nLimone", { vegetarian: true }],
    ["Tofu saltato", "Tofu 400 g\nPeperoni 2\nSalsa di soia", { vegetarian: true, vegan: true }],
    ["Yogurt e frutta", "Yogurt greco 500 g\nBanane 2\nMiele", { dairy: true, temperature: "COLD" }],
    ["Hummus e verdure", "Hummus 200 g\nCarote 300 g\nCetriolo 1", { vegan: true, temperature: "COLD" }],
    ["Riso e piselli", "Riso 320 g\nPisellini 300 g\nCipolla 1", { vegetarian: true, carbs: true }],
    ["Torta salata", "Pasta sfoglia 1 confezione\nSpinaci 200 g\nRicotta 250 g\nUova 2", { dairy: true }],
    ["Wrap al salmone", "Tortillas 4\nSalmone 200 g\nInsalata", { fish: true, kids: "Both", temperature: "COLD" }],
    ["Bastoncini di pesce", "Merluzzo 400 g\nPangrattato 100 g\nUova 2", { fish: true, kids: "Both" }],
    ["Pasta al tonno", "Spaghetti 320 g\nTonno sott'olio 2 scatole\nPomodorini 200 g", { fish: true, kids: "Both", carbs: true }],
    ["Wrap prosciutto e formaggio", "Tortillas 4\nProsciutto cotto 120 g\nProvolone 80 g\nInsalata", { meat: true, dairy: true, kids: "Both", temperature: "COLD" }],
    ["Crema di carote", "Carote 800 g\nPatate 300 g\nPanna 100 ml", { vegetarian: true }],
  ];
  return rows.map(([name, ingredientsText, extra], i) => ({
    ...emptyCustomRecipe(`book-${i}`), name, ingredientsText,
    frequencyNum: 1, frequencyTime: "w" as const, servings: 4, ...extra,
  }));
}

describe("CR40 inventory first with the household book", () => {
  it("only-mine and both modes build from home stock first", () => {
    setCustomRecipes(customRecipesToRecipes(syntheticBook()));
    try {
      for (const mode of ["mine", "both"] as const) {
        const slots = generatePlan({
          persons: family25, inventory: inventory25, fixedMeals: fixed25,
          settings: { ...settings25, recipeSource: mode }, today: TODAY,
        });
        const cov = inventoryCoverage(slots, family25, inventory25, fixed25, TODAY);
        const list = buildShoppingList(slots, family25, inventory25, fixed25);
        console.log("CR40", mode, JSON.stringify({
          coverage: cov.coveragePct, used: cov.entriesUsed,
          exhausted: cov.entriesExhausted,
          urgent: `${cov.urgentUsed}/${cov.urgentTotal}`,
          shopping: list.filter((i) => i.packs > 0).length,
        }));
        expect(cov.coveragePct, mode).toBeGreaterThanOrEqual(55);
        expect(cov.urgentUsed, mode)
          .toBeGreaterThanOrEqual(Math.ceil(cov.urgentTotal * 0.6));
        expect(cov.duplicateBuys, mode).toBe(0);
      }
    } finally {
      setCustomRecipes([]);
    }
  }, 120000);
});

describe("CR40 urgent fridge items (the user screenshot)", () => {
  it("milk, eggs, mortadella, mandarins, prosciutto, provolone: used or declared with reason", () => {
    const inv = (id: string, ingredientId: string, name: string, qty: number,
      unit: "g" | "ml" | "pc", expiresOn: string) => ({
      id, ingredientId, name, qty, unit, location: "fridge" as const,
      expiresOn, expiryBucket: "thisWeek" as const,
    });
    const fridge = [
      inv("f1", "milk", "Latte", 1200, "ml", "2026-12-29"),
      inv("f2", "egg", "Uova", 4, "pc", "2026-12-29"),
      inv("f3", "mortadella", "Mortadella", 100, "g", "2026-12-31"),
      inv("f4", "mandarin", "Mandarini", 500, "g", "2026-12-31"),
      inv("f5", "prosciutto", "Prosciutto crudo", 1000, "g", "2026-12-31"),
      inv("f6", "provolone", "Provolone", 200, "g", "2026-12-31"),
      inv("f7", "ham", "Prosciutto cotto", 200, "g", "2026-12-30"),
    ];
    setCustomRecipes(customRecipesToRecipes(syntheticBook()));
    try {
      for (const mode of ["mine", "both"] as const) {
        const slots = generatePlan({
          persons: family25, inventory: fridge, fixedMeals: fixed25,
          settings: { ...settings25, recipeSource: mode }, today: TODAY,
        });
        const cov = inventoryCoverage(slots, family25, fridge, fixed25, TODAY, mode);
        console.log("CR40 fridge", mode, JSON.stringify({
          used: cov.entriesUsed, urgent: `${cov.urgentUsed}/${cov.urgentTotal}`,
          declared: cov.toUseNow.map((x) => `${x.name}:${x.reason}`),
        }));
        // Every urgent entry is either used or declared with a reason.
        expect(cov.entriesTotal, mode).toBe(7);
        expect(cov.urgentUsed + cov.toUseNow.length, mode).toBe(cov.urgentTotal);
        for (const x of cov.toUseNow) {
          expect(["noRecipe", "notChosen"]).toContain(x.reason);
        }
        // Cold cuts / cheese family must actually enter the plan.
        const declaredNames = cov.toUseNow.map((x) => x.name);
        expect(declaredNames, mode).not.toContain("Prosciutto cotto");
        expect(declaredNames, mode).not.toContain("Prosciutto crudo"); // CR43
      }
    } finally {
      setCustomRecipes([]);
    }
  }, 120000);
});
