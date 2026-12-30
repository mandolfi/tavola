import { enforceFixedMeals, normalizePerson, repairLeftovers, objectiveAvailable, type FixedMeal, type InventoryItem, type Person, type PlanSettings, type PlanSlot } from "./core";
import type { Recipe } from "./recipes";
import {
  emptyCustomRecipe, normalizeCustomRecipes, type CustomRecipe,
} from "./custom-recipes";
import { normalizePurchases, type Purchases } from "./grocery";

export interface HouseholdState {
  householdName: string;
  inviteCode: string;
  role: "owner" | "member";
  persons: Person[];
  inventory: InventoryItem[];
  /** moves when the list is written from outside the app (the family's own Claude) */
  inventoryStamp?: number;
  settings: PlanSettings;
  /** the week being eaten */
  slots: PlanSlot[];
  /** the week being prepared; empty until planned */
  nextSlots: PlanSlot[];
  /** who eats at home, exceptions for one week only (see weeks.ts) */
  presence: Record<string, boolean>;
  nextPresence: Record<string, boolean>;
  /** shopping: where each line is bought, and whether home stock is ignored */
  shopChoice: Record<string, "picnic" | "knuspr" | "super" | "skip">;
  noHome: Record<string, boolean>;
  /** the product picked once for an ingredient, per shop */
  productMemory: Record<string, { picnic?: string; knuspr?: string }>;
  /** meals of the current week marked as eaten, with what they took */
  eaten: Record<string, import("./pantry").Taken[]>;
  /** the pantry as saved at the last weekly check */
  lastStock: import("./pantry").StockLine[];
  /** ingredients the current week is cooked without */
  currentSkips: string[];
  /** online order waiting for "did it arrive?" */
  order: { shop: "picnic" | "knuspr"; at: string } | null;
  accepted: boolean;
  customItems: { id: string; name: string; qty: number }[];
  checked: string[];
  packOverrides: Record<string, number>;
  onboarded: boolean;
  fixedMeals: FixedMeal[];
  /** Cached TheMealDB recipes used by the plan (survives API outages). */
  externalRecipes?: Recipe[];
  /** CR26: the household's own recipe book (import/manual), private. */
  customRecipes: CustomRecipe[];
  /** CR32 grocery assistant: per-item picnic/bought records by key. */
  purchases: Purchases;
}

function isoPlus(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const allHome: Person["presence"] = {
  breakfast: [true, true], lunch: [true, true], dinner: [true, true], snack: [false, true],
};

/** Generic demo family — no real person's data. Profiles differ on
 *  purpose (low-meat / standard / kids) so per-group variants show. */
export function demoState(): HouseholdState {
  const persons: Person[] = [
    { id: "p1", name: "Anna (demo)", age: 38, likes: ["tomato", "spaghetti"], dislikes: [], diets: ["lowMeat"], allergies: [], presence: structuredClone(allHome), breakfast: { preset: "milkBiscuits" } },
    { id: "p2", name: "Ben (demo)", age: 40, likes: [], dislikes: ["mushroom"], diets: [], allergies: [], presence: structuredClone(allHome), breakfast: { preset: "milkCereals" } },
    {
      id: "p3", name: "Mia (demo)", age: 9, likes: ["spaghetti"], dislikes: ["spinach"], diets: ["kid"], allergies: [],
      presence: { breakfast: [true, true], lunch: [false, true], dinner: [true, true], snack: [true, true] }, breakfast: { preset: "snackCake" },
    },
    {
      id: "p4", name: "Leo (demo)", age: 6, likes: [], dislikes: [], diets: ["kid"], allergies: [],
      presence: { breakfast: [true, true], lunch: [false, true], dinner: [true, true], snack: [true, true] },
    },
  ];
  const inventory: InventoryItem[] = [
    { id: "i1", ingredientId: "chicken_breast", name: "Chicken breast", qty: 400, unit: "g", location: "fridge", expiresOn: isoPlus(1) },
    { id: "i2", ingredientId: "spinach", name: "Spinach", qty: 200, unit: "g", location: "fridge", expiresOn: isoPlus(2) },
    { id: "i3", ingredientId: "yogurt_greek", name: "Yogurt", qty: 500, unit: "g", location: "fridge", expiresOn: isoPlus(3) },
    { id: "i4", ingredientId: "spaghetti", name: "Spaghetti", qty: 500, unit: "g", location: "pantry", expiresOn: isoPlus(90) },
    { id: "i5", ingredientId: "canned_tomato", name: "Canned tomatoes", qty: 400, unit: "g", location: "pantry", expiresOn: isoPlus(60) },
    { id: "i6", ingredientId: "frozen_peas", name: "Frozen peas", qty: 300, unit: "g", location: "freezer", expiresOn: isoPlus(45) },
  ];
  return {
    householdName: "Demo household",
    inviteCode: "DEMO-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
    role: "owner",
    persons: persons.map(normalizePerson),
    inventory,
    settings: { objective: "zeroWaste", recipeSource: "both", budget: null, maxWeekdayMinutes: 40, vegetarianDays: 1, includeSnack: false, seed: 7 },
    slots: [],
    nextSlots: [],
    presence: {},
    nextPresence: {},
    shopChoice: {},
    noHome: {},
    productMemory: {},
    eaten: {},
    lastStock: [],
    currentSkips: [],
    order: null,
    accepted: false,
    customItems: [],
    checked: [],
    packOverrides: {},
    onboarded: true,
    fixedMeals: [{ id: "fm-demo-sat", day: 5, meal: "dinner", preset: "frozenPizza" }],
    // Generic demo book entries (invented, no real household data).
    purchases: {},
    customRecipes: [
      { ...emptyCustomRecipe("demo-custom-1"), source: "manual" as const,
        name: "Demo tomato pasta", carbs: true, vegetable: true,
        temperature: "WARM" as const, kids: "Both",
        ingredientsText: "Spaghetti 320 g, Pomodori 400 g, Aglio 1 spicchio, Olio 2 cucchiai",
        servings: 4, quick: true, prepTime: 20, calories: 520 },
      { ...emptyCustomRecipe("demo-custom-2"), source: "manual" as const,
        name: "Demo chicken tray", meat: true, vegetable: true,
        temperature: "WARM" as const, frequencyNum: 1, frequencyTime: "m" as const,
        ingredientsText: "Pollo 600 g, Patate 800 g, Carote 300 g",
        servings: 4, prepTime: 45 },
      { ...emptyCustomRecipe("demo-custom-3"), source: "manual" as const,
        name: "Demo mystery bake", other: true, ingredientsText: "" },
    ],
  };
}

export function emptyState(): HouseholdState {
  return {
    householdName: "",
    inviteCode: "",
    role: "owner",
    persons: [normalizePerson(
      { id: "p1", name: "", age: 35, likes: [], dislikes: [], diets: [], allergies: [], presence: structuredClone(allHome) },
    )],
    inventory: [],
    settings: { objective: "balanced", recipeSource: "both", budget: null, maxWeekdayMinutes: 40, vegetarianDays: 1, includeSnack: false, seed: 1 },
    slots: [],
    nextSlots: [],
    presence: {},
    nextPresence: {},
    shopChoice: {},
    noHome: {},
    productMemory: {},
    eaten: {},
    lastStock: [],
    currentSkips: [],
    order: null,
    accepted: false,
    customItems: [],
    checked: [],
    packOverrides: {},
    onboarded: false,
    fixedMeals: [],
    customRecipes: [],
    purchases: {},
  };
}

/**
 * Soft migration of any saved state (localStorage / household_state JSONB):
 * fills missing fields from demo defaults, expands legacy weekday/weekend
 * presence into the 7-day grid, and keeps old inventory items untouched.
 */
function pendingOrder(purchases: HouseholdState["purchases"] | undefined): HouseholdState["order"] {
  const recent = Date.now() - 6 * 24 * 3600 * 1000;
  const waiting = Object.values(purchases ?? {}).find((p) => p.status === "picnic" && !p.stocked && Date.parse(p.updatedAt) > recent);
  return waiting ? { shop: waiting.picnic?.shop ?? "picnic", at: waiting.updatedAt } : null;
}

export function normalizeState(raw: unknown): HouseholdState {
  const base = demoState();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<HouseholdState>;
  const persons = Array.isArray(r.persons) && r.persons.length
    ? r.persons.map((p) => {
        const template = { ...base.persons[0] };
        if (!p.presenceDays) delete template.presenceDays;
        if (!p.breakfast) delete template.breakfast;
        return normalizePerson({ ...template, ...p });
      })
    : base.persons.map(normalizePerson);
  const fixedMeals = Array.isArray(r.fixedMeals) ? r.fixedMeals : [];
  const rawSlots = Array.isArray(r.slots) ? r.slots : [];
  const settings = { ...base.settings, ...(r.settings ?? {}) };
  // CR24: objectives without sourced data fall back honestly.
  if (!objectiveAvailable(settings.objective, {
    quick: (r.customRecipes ?? []).some((x) => x.prepTime != null),
    lowCal: (r.customRecipes ?? []).some((x) => x.calories != null),
  })) settings.objective = "balanced";
  if (!["mine", "database", "both"].includes(settings.recipeSource ?? "")) {
    settings.recipeSource = "both";
  }
  settings.budget = null;
  return {
    ...base,
    ...r,
    persons,
    inventory: Array.isArray(r.inventory) ? r.inventory : base.inventory,
    settings,
    // CR18: a saved plan that violates a fixed meal is repaired on load.
    // CR38: orphan leftovers in saved plans are repaired on load.
    slots: repairLeftovers(enforceFixedMeals(rawSlots, fixedMeals).slots, persons).slots,
    nextSlots: Array.isArray(r.nextSlots) && r.nextSlots.length
      ? repairLeftovers(enforceFixedMeals(r.nextSlots, fixedMeals).slots, persons).slots : [],
    presence: r.presence ?? {},
    nextPresence: r.nextPresence ?? {},
    shopChoice: r.shopChoice ?? {},
    noHome: r.noHome ?? {},
    productMemory: r.productMemory ?? {},
    eaten: r.eaten ?? {},
    lastStock: Array.isArray(r.lastStock) ? r.lastStock : [],
    currentSkips: Array.isArray(r.currentSkips) ? r.currentSkips : [],
    order: r.order !== undefined ? r.order : pendingOrder(r.purchases),
    customItems: Array.isArray(r.customItems) ? r.customItems : [],
    checked: Array.isArray(r.checked) ? r.checked : [],
    packOverrides: r.packOverrides ?? {},
    fixedMeals,
    externalRecipes: Array.isArray(r.externalRecipes) ? r.externalRecipes : [],
    customRecipes: normalizeCustomRecipes(r.customRecipes),
    purchases: normalizePurchases(r.purchases, Array.isArray(r.checked) ? r.checked : []),
  };
}
