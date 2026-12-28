// CR26-28: household recipe book import/editor model, source modes,
// week-grid card moves. Fixtures are synthetic and generic — no real
// household data ever enters the repo.
import { describe, expect, it } from "vitest";
import {
  CUSTOM_RECIPE_HEADERS, customRecipeToRecipe, customRecipesToRecipes,
  duplicateCustomRecipe, emptyCustomRecipe, mergeImport, parseCsv,
  parseIngredientLine, parseXlsx, rowsToCustomRecipes, type CustomRecipe,
} from "../src/lib/custom-recipes";
import {
  assignManualDish, buildShoppingList, generatePlan, inventoryCoverage,
  manualDishWarnings, moveVariantSwap, recipeAllowed, setCustomRecipes,
  slotVariants, unpinVariant, type Person,
} from "../src/lib/core";
import { demoState, normalizeState } from "../src/lib/state";

const HEADER = [...CUSTOM_RECIPE_HEADERS];
function row(partial: Record<string, string>): string[] {
  return HEADER.map((h) => partial[h] ?? "");
}
const FIXTURE_ROWS = [
  HEADER,
  row({
    name: "Generic tomato pasta", carbs: "TRUE", vegetable: "TRUE",
    temperature: "WARM", kids: "Both", "frequency num": "2",
    "frequency time": "w",
    ingredients_list: "Spaghetti 320 g, Pomodori 400 g, Aglio 1 spicchio",
    servings: "4", quick: "TRUE", prep_time: "20", calories: "520",
  }),
  row({
    name: "Generic chicken tray", meat: "TRUE", temperature: "WARM",
    "frequency num": "1", "frequency time": "m",
    ingredients_list: "Pollo 600 g, Patate 800 g", servings: "4",
    incompatible_members: "Kid A",
  }),
  row({ name: "Generic mystery bake", other: "TRUE" }),
  row({ name: "Generic tomato pasta" }),
  row({ carbs: "TRUE" }),
];

/** Minimal stored (uncompressed) XLSX with a Meals sheet. */
function buildXlsx(rows: string[][]): ArrayBuffer {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const colName = (i: number) => {
    let n = i + 1, out = "";
    while (n > 0) { out = String.fromCharCode(65 + ((n - 1) % 26)) + out; n = Math.floor((n - 1) / 26); }
    return out;
  };
  const sheet = `<?xml version="1.0"?><worksheet><sheetData>${rows.map((r, ri) =>
    `<row r="${ri + 1}">${r.map((c, ci) => c === ""
      ? `<c r="${colName(ci)}${ri + 1}"/>`
      : `<c r="${colName(ci)}${ri + 1}" t="inlineStr"><is><t>${esc(c)}</t></is></c>`).join("")}</row>`,
  ).join("")}</sheetData></worksheet>`;
  const workbook = `<?xml version="1.0"?><workbook xmlns:r="urn:r"><sheets>`
    + `<sheet name="Other" sheetId="1" r:id="rId1"/>`
    + `<sheet name="Meals" sheetId="2" r:id="rId2"/></sheets></workbook>`;
  const rels = `<?xml version="1.0"?><Relationships>`
    + `<Relationship Id="rId1" Target="worksheets/sheet1.xml"/>`
    + `<Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`;
  const files: [string, string][] = [
    ["xl/workbook.xml", workbook],
    ["xl/_rels/workbook.xml.rels", rels],
    ["xl/worksheets/sheet1.xml", `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>junk</t></is></c></row></sheetData></worksheet>`],
    ["xl/worksheets/sheet2.xml", sheet],
  ];
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(content);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, 0, true); // stored
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((a, c) => a + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, files.length, true);
  eocd.setUint16(10, files.length, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(eocd.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let pos = 0;
  for (const c of all) { out.set(c, pos); pos += c.length; }
  return out.buffer;
}

describe("CR26 import parsing", () => {
  it("parses the Excel-format table with errors and duplicates", () => {
    const preview = rowsToCustomRecipes(FIXTURE_ROWS);
    expect(preview.recipes).toHaveLength(3);
    expect(preview.withIngredients).toBe(2);
    expect(preview.withoutIngredients).toBe(1);
    expect(preview.errors.map((e) => e.code)).toEqual(
      expect.arrayContaining(["duplicateInFile", "missingName"]));
    const pasta = preview.recipes[0];
    expect(pasta.kids).toBe("Both");
    expect(pasta.frequencyNum).toBe(2);
    expect(pasta.prepTime).toBe(20);
    expect(preview.recipes[1].incompatibleMembers).toEqual(["Kid A"]);
  });

  it("parses a real .xlsx container and picks the Meals sheet", async () => {
    const rows = await parseXlsx(buildXlsx(FIXTURE_ROWS));
    expect(rows[0]).toContain("ingredients_list");
    const preview = rowsToCustomRecipes(rows);
    expect(preview.recipes).toHaveLength(3);
    expect(preview.recipes[0].name).toBe("Generic tomato pasta");
  });

  it("parses CSV with quoted ingredient lists", () => {
    const csv = HEADER.join(",") + "\n"
      + 'Generic soup,FALSE,FALSE,FALSE,TRUE,FALSE,FALSE,FALSE,WARM,,1,w,,"Carote 300 g, Patate 400 g",4,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,TRUE,FALSE,FALSE,30,300,,\n';
    const preview = rowsToCustomRecipes(parseCsv(csv));
    expect(preview.recipes).toHaveLength(1);
    expect(preview.withIngredients).toBe(1);
  });

  it("mergeImport skips or replaces duplicates by name", () => {
    const existing = rowsToCustomRecipes(FIXTURE_ROWS).recipes;
    const incoming = [{ ...existing[0], id: "new-id", notes: "updated" }];
    const skipped = mergeImport(existing, incoming, "skip");
    expect(skipped.skipped).toBe(1);
    const replaced = mergeImport(existing, incoming, "replace");
    expect(replaced.replaced).toBe(1);
    expect(replaced.recipes.find((r) => r.name === existing[0].name)?.id)
      .toBe(existing[0].id);
    expect(replaced.recipes.find((r) => r.name === existing[0].name)?.notes)
      .toBe("updated");
  });

  it("ingredient lines map to the catalogue with declared quantities", () => {
    expect(parseIngredientLine("Pomodori 400 g", 4))
      .toMatchObject({ ingredientId: "tomato", qtyPerServing: 100 });
    expect(parseIngredientLine("2 uova", 2))
      .toMatchObject({ ingredientId: "egg", qtyPerServing: 1 });
    expect(parseIngredientLine("Olio q.b.", 4).qtyPerServing).toBeNull();
    expect(parseIngredientLine("Ingredient X 100 g", 4).ingredientId).toBeNull();
  });

  it("no-ingredient dishes are plannable but generate no shopping", () => {
    const mystery = customRecipeToRecipe({
      ...emptyCustomRecipe("mystery"), name: "Generic mystery bake",
    });
    expect(mystery.customMeta?.noIngredients).toBe(true);
    expect(mystery.ingredients).toEqual([]);
    setCustomRecipes([mystery]);
    const state = demoState();
    const slots = [{
      day: 0, meal: "dinner" as const, recipeId: "mystery",
      variants: [{ personIds: state.persons.map((p) => p.id), recipeId: "mystery" }],
      locked: false, skipped: false, servingsOverride: null, leftover: false,
    }];
    const noBreakfast = state.persons.map((p) => ({
      ...p, breakfast: { preset: "none" as const },
    }));
    expect(buildShoppingList(slots, noBreakfast, [])).toEqual([]);
    setCustomRecipes([]);
  });

  it("CRUD state round-trips through normalizeState (export/delete cover it)", () => {
    const state = demoState();
    const dup = duplicateCustomRecipe(state.customRecipes[0], "dup-1");
    const next = normalizeState({
      ...state, customRecipes: [...state.customRecipes, dup],
    });
    expect(next.customRecipes).toHaveLength(state.customRecipes.length + 1);
    expect(JSON.parse(JSON.stringify(next)).customRecipes).toHaveLength(
      next.customRecipes.length);
  });
});

function family(): Person[] {
  return demoState().persons;
}

describe("CR26/27 optimizer with the household book", () => {
  it("incompatible members and kids marks are hard constraints", () => {
    const persons = family();
    const chicken = customRecipeToRecipe({
      ...emptyCustomRecipe("c1"), name: "Generic chicken tray", meat: true,
      incompatibleMembers: [persons[2].name.split(" ")[0]],
    });
    expect(recipeAllowed(chicken, [persons[2]])).toBe(false);
    expect(recipeAllowed(chicken, [persons[0]])).toBe(true);
    const kidDish = customRecipeToRecipe({
      ...emptyCustomRecipe("c2"), name: "Generic kid plate",
      kids: persons[3].name.split(" ")[0],
    });
    expect(recipeAllowed(kidDish, [persons[3]])).toBe(true);
    expect(recipeAllowed(kidDish, [persons[2], persons[3]])).toBe(false);
  });

  it("source modes: mine uses no database, database uses none of mine", () => {
    const state = demoState();
    const mine: CustomRecipe[] = Array.from({ length: 20 }, (_, i) => ({
      ...emptyCustomRecipe(`mine-${i}`), name: `Generic home dish ${i}`,
      vegetable: true, temperature: "WARM" as const, kids: "Both",
      ingredientsText: "Patate 600 g, Carote 300 g", servings: 4,
      frequencyNum: 7,
    }));
    setCustomRecipes(customRecipesToRecipes(mine));
    const base = {
      persons: state.persons, inventory: state.inventory,
      fixedMeals: state.fixedMeals,
    };
    const minePlan = generatePlan({
      ...base, settings: { ...state.settings, recipeSource: "mine" },
    });
    const mineIds = minePlan.flatMap((s) =>
      slotVariants(s, state.persons).map((v) => v.recipeId));
    expect(mineIds.length).toBeGreaterThan(0);
    expect(mineIds.every((id) => id.startsWith("mine-"))).toBe(true);

    const dbPlan = generatePlan({
      ...base, settings: { ...state.settings, recipeSource: "database" },
    });
    const dbIds = dbPlan.flatMap((s) =>
      slotVariants(s, state.persons).map((v) => v.recipeId));
    expect(dbIds.some((id) => id.startsWith("mine-"))).toBe(false);
    setCustomRecipes([]);
  });

  it("monthly dishes from last plan are not proposed again", () => {
    const state = demoState();
    const monthly: CustomRecipe[] = [{
      ...emptyCustomRecipe("monthly-1"), name: "Generic monthly special",
      vegetable: true, kids: "Both", frequencyNum: 1, frequencyTime: "m",
      ingredientsText: "Patate 600 g", servings: 4,
    }, ...Array.from({ length: 16 }, (_, i) => ({
      ...emptyCustomRecipe(`weekly-${i}`), name: `Generic weekly ${i}`,
      vegetable: true, kids: "Both" as const, frequencyNum: 7,
      ingredientsText: "Carote 300 g", servings: 4,
    }))];
    setCustomRecipes(customRecipesToRecipes(monthly));
    const plan = generatePlan({
      persons: state.persons, inventory: [], fixedMeals: [],
      settings: { ...state.settings, recipeSource: "mine" },
      avoidRecipeIds: ["monthly-1"],
    });
    const ids = plan.flatMap((s) =>
      slotVariants(s, state.persons).map((v) => v.recipeId));
    expect(ids).not.toContain("monthly-1");
    setCustomRecipes([]);
  });

  it("zeroWaste finishes home inventory first in every source mode", () => {
    const state = demoState();
    const book: CustomRecipe[] = [
      { ...emptyCustomRecipe("use-stock"), name: "Generic stock user",
        vegetable: true, kids: "Both", frequencyNum: 7,
        ingredientsText: "Spinaci 200 g, Yogurt 500 g", servings: 4 },
      ...Array.from({ length: 16 }, (_, i) => ({
        ...emptyCustomRecipe(`other-${i}`), name: `Generic other ${i}`,
        vegetable: true, kids: "Both" as const, frequencyNum: 7,
        ingredientsText: "Riso 300 g", servings: 4,
      })),
    ];
    setCustomRecipes(customRecipesToRecipes(book));
    for (const mode of ["mine", "both"] as const) {
      const plan = generatePlan({
        persons: state.persons, inventory: state.inventory,
        fixedMeals: state.fixedMeals,
        settings: { ...state.settings, objective: "zeroWaste", recipeSource: mode },
      });
      const coverage = inventoryCoverage(
        plan, state.persons, state.inventory, state.fixedMeals);
      expect(coverage.duplicateBuys).toBe(0);
      const ids = plan.flatMap((s) =>
        slotVariants(s, state.persons).map((v) => v.recipeId));
      expect(ids).toContain("use-stock");
    }
    setCustomRecipes([]);
  });
});

describe("CR28 card moves", () => {
  it("swaps a variant between days and updates shopping/coverage", () => {
    const state = demoState();
    setCustomRecipes(customRecipesToRecipes(state.customRecipes));
    const plan = generatePlan({
      persons: state.persons, inventory: state.inventory,
      settings: state.settings, fixedMeals: state.fixedMeals,
    });
    const dinner = [...plan].sort((a, b) => a.day - b.day).find((s) => s.meal === "dinner" && s.variants?.length
      && !s.fixedMealId && s.variants.some((v) => !v.leftover))!;
    const variant = dinner.variants!.find((v) => !v.leftover)!;
    const targetDay = [0, 1, 2, 3, 4, 6].find((d) => d !== dinner.day
      && plan.some((s) => s.day === d && s.meal === "dinner"
        && s.variants?.some((v) => !v.leftover
          && [...v.personIds].sort().join("-")
            === [...variant.personIds].sort().join("-"))))!;
    const before = buildShoppingList(plan, state.persons, state.inventory, state.fixedMeals);
    const result = moveVariantSwap(
      plan, state.persons, state.fixedMeals,
      { day: dinner.day, meal: "dinner" }, targetDay, variant.personIds);
    expect(result.error).toBeUndefined();
    const movedSlot = result.slots.find(
      (s) => s.day === targetDay && s.meal === "dinner")!;
    expect(movedSlot.variants?.some((v) => v.recipeId === variant.recipeId)).toBe(true);
    const after = buildShoppingList(
      result.slots, state.persons, state.inventory, state.fixedMeals);
    // Same dishes overall: shopping totals are recomputed, not stale.
    expect(after.map((i) => [i.ingredientId, i.needed]))
      .toEqual(before.map((i) => [i.ingredientId, i.needed]));
    setCustomRecipes([]);
  });

  it("fixed meals and leftover cards refuse to move", () => {
    const state = demoState();
    const plan = generatePlan({
      persons: state.persons, inventory: state.inventory,
      settings: state.settings, fixedMeals: state.fixedMeals,
    });
    const fixedDay = state.fixedMeals[0].day;
    expect(moveVariantSwap(plan, state.persons, state.fixedMeals,
      { day: fixedDay, meal: "dinner" }, 0,
      state.persons.map((p) => p.id)).error).toBe("fixed");
    const leftoverSlot = plan.find((s) =>
      s.variants?.some((v) => v.leftover));
    if (leftoverSlot) {
      const v = leftoverSlot.variants!.find((x) => x.leftover)!;
      const otherDay = (leftoverSlot.day + 2) % 7;
      const res = moveVariantSwap(plan, state.persons, state.fixedMeals,
        { day: leftoverSlot.day, meal: leftoverSlot.meal }, otherDay, v.personIds);
      expect(["leftover", "absent", "fixed"]).toContain(res.error);
    }
  });
});

describe("CR29 manually pinned dish", () => {
  it("Wednesday tuna pasta pin survives regeneration; shopping updates", () => {
    const state = demoState();
    const tunaPasta: CustomRecipe = {
      ...emptyCustomRecipe("pin-tuna-pasta"), name: "Generic tuna pasta",
      carbs: true, fish: true, kids: "Both", frequencyNum: 1,
      ingredientsText: "Spaghetti 320 g, Tonno 160 g", servings: 4,
    };
    setCustomRecipes(customRecipesToRecipes([tunaPasta, ...state.customRecipes]));
    const plan = generatePlan({
      persons: state.persons, inventory: state.inventory,
      settings: state.settings, fixedMeals: state.fixedMeals,
    });
    const wed = 2;
    const pinned = assignManualDish(
      plan, state.persons, wed, "dinner", "pin-tuna-pasta",
      state.persons.map((p) => p.id));
    const regenerated = generatePlan({
      persons: state.persons, inventory: state.inventory,
      settings: { ...state.settings, seed: state.settings.seed + 5 },
      existing: pinned, fixedMeals: state.fixedMeals,
    });
    const wedSlot = regenerated.find((x) => x.day === wed && x.meal === "dinner")!;
    expect(wedSlot.variants?.some(
      (v) => v.recipeId === "pin-tuna-pasta" && v.manual)).toBe(true);
    // Rest of the week is planned around it.
    const dinners = regenerated.filter((x) => x.meal === "dinner"
      && x.variants?.length);
    expect(dinners.length).toBeGreaterThanOrEqual(6);
    const shopping = buildShoppingList(
      regenerated, state.persons, state.inventory, state.fixedMeals);
    expect(shopping.some((i) => i.ingredientId === "tuna_canned")).toBe(true);
    // Unpin releases it.
    const unpinned = unpinVariant(
      regenerated, wed, "dinner", state.persons.map((p) => p.id));
    expect(unpinned.find((x) => x.day === wed && x.meal === "dinner")
      ?.variants?.some((v) => v.manual)).toBeFalsy();
    setCustomRecipes([]);
  });

  it("rule-breaking pins warn but remain the user's choice", () => {
    const state = demoState();
    const meatDish = customRecipeToRecipe({
      ...emptyCustomRecipe("pin-meat"), name: "Generic meat plate", meat: true,
    });
    const vegetarian = { ...state.persons[0], diets: ["vegetarian" as const] };
    const warnings = manualDishWarnings(meatDish, [vegetarian], [], state.persons);
    expect(warnings).toContain("incompatible");
    const kidWarnings = manualDishWarnings(
      meatDish, [state.persons[2]], [], state.persons);
    expect(kidWarnings).toContain("kid");
  });
});
