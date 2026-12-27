import { INGREDIENTS, RECIPES, ingredientById, type Recipe } from "./recipes";

export type Locale = "en" | "it" | "de";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type Objective = "zeroWaste" | "lowCost" | "lowCal" | "balanced" | "quick";
export type Diet =
  | "kid" | "vegan" | "vegetarian" | "lowMeat" | "glutenFree" | "lowCal"
  | "highProtein" | "lactoseFree" | "halal" | "kosher";
export type Location = "fridge" | "freezer" | "pantry";

export interface FixedItem { ingredientId: string; qty: number }

export type BreakfastPreset =
  | "milkCereals" | "milkBiscuits" | "coffeeCroissant" | "yogurtFruit"
  | "breadJam" | "snackCake" | "none" | "custom";
export interface PersonBreakfast { preset: BreakfastPreset; items?: FixedItem[] }

export type FixedMealPreset =
  | "frozenPizza" | "takeawayPizza" | "pastaNight" | "grill"
  | "leftovers" | "eatingOut" | "custom";
export interface FixedMeal {
  id: string;
  day: number; // 0 Mon .. 6 Sun
  meal: MealType;
  preset: FixedMealPreset;
  items?: FixedItem[]; // custom: qty per adult-equivalent serving
}

export interface Person {
  id: string;
  name: string;
  age: number;
  likes: string[];      // ingredient ids or free-text tokens
  dislikes: string[];   // ingredient ids or free-text tokens
  diets: Diet[];
  allergies: string[];  // allergen keys: gluten, milk, egg, nuts, soy, fish, shellfish, sesame, peanut
  /** legacy presence[meal] = [weekday, weekend]; kept for old saved states */
  presence: Record<MealType, [boolean, boolean]>;
  /** presenceDays[meal][day] — day 0 Mon .. 6 Sun. Wins over legacy when present. */
  presenceDays?: Record<MealType, boolean[]>;
  /** habitual fixed breakfast — never planned/varied by the optimizer */
  breakfast?: PersonBreakfast;
}

export interface InventoryItem {
  id: string;
  ingredientId: string; // catalog id, or "" for free text
  name: string;
  qty: number;
  unit: "g" | "ml" | "pc" | "pack";
  /** when unit is "pack": base-unit amount per pack (g/ml/pc) */
  packSize?: number;
  location: Location;
  expiresOn: string; // ISO date yyyy-mm-dd
  /** simplified expiry choice the user picked, if any */
  expiryBucket?: "thisWeek" | "nextWeek" | "afterNextWeek" | "longLife";
}

export type InventoryEditOutcome = "updated" | "removed" | "merged" | "notFound";

/** Display order of the at-home list: fridge, freezer, pantry; soonest
 *  expiry first inside each. Used by the UI and by "save & next". */
export function inventoryDisplayOrder(inventory: InventoryItem[]): InventoryItem[] {
  return (["fridge", "freezer", "pantry"] as Location[]).flatMap((loc) =>
    inventory.filter((i) => i.location === loc)
      .slice()
      .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.id.localeCompare(b.id)));
}

/**
 * Apply an edit to one inventory entry (CR9 mini popup).
 * - qty <= 0 removes the entry ("finished").
 * - Duplicates with a different expiry/location stay separate on purpose
 *   (e.g. eggs expiring this week + eggs expiring next week).
 * - If the edited entry becomes identical to another one (same ingredient
 *   or free-text name, unit, pack size, location AND expiry date), the two
 *   merge into the other entry with summed quantity — predictable, never
 *   a silent merge across different expiries.
 */
export function applyInventoryEdit(
  inventory: InventoryItem[],
  id: string,
  patch: Partial<Pick<InventoryItem, "qty" | "unit" | "packSize" | "location" | "expiresOn" | "expiryBucket">>,
): { inventory: InventoryItem[]; outcome: InventoryEditOutcome; mergedIntoId?: string } {
  const current = inventory.find((i) => i.id === id);
  if (!current) return { inventory, outcome: "notFound" };
  const edited: InventoryItem = { ...current, ...patch };
  edited.qty = Math.round(edited.qty * 100) / 100;
  if (!(edited.qty > 0)) {
    return { inventory: inventory.filter((i) => i.id !== id), outcome: "removed" };
  }
  const sameFood = (a: InventoryItem, b: InventoryItem) =>
    a.ingredientId && b.ingredientId
      ? a.ingredientId === b.ingredientId
      : a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
  const twin = inventory.find((i) =>
    i.id !== id && sameFood(i, edited)
    && i.unit === edited.unit
    && (i.packSize ?? null) === (edited.packSize ?? null)
    && i.location === edited.location
    && i.expiresOn === edited.expiresOn);
  if (twin) {
    return {
      inventory: inventory
        .filter((i) => i.id !== id)
        .map((i) => (i.id === twin.id
          ? { ...i, qty: Math.round((i.qty + edited.qty) * 100) / 100 }
          : i)),
      outcome: "merged",
      mergedIntoId: twin.id,
    };
  }
  return {
    inventory: inventory.map((i) => (i.id === id ? edited : i)),
    outcome: "updated",
  };
}

export interface PlanSlot {
  day: number; // 0 Mon .. 6 Sun
  meal: MealType;
  recipeId: string | null;
  locked: boolean;
  skipped: boolean; // eating out / skip
  servingsOverride: number | null;
  leftover: boolean; // this lunch is leftovers from previous dinner
  fixedMealId?: string; // recurring fixed meal (habit), no alternatives
  fixedBreakfast?: boolean; // habitual breakfasts, shown per person
}

export interface PlanSettings {
  objective: Objective;
  budget: number | null;
  maxWeekdayMinutes: number;
  vegetarianDays: number;
  includeSnack: boolean;
  seed: number;
}

export const MEALS: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

/** Fixed-breakfast presets: qty per person per day (scaled by age in the
 *  shopping list). Generic presets only — no household's real data. */
export const BREAKFAST_PRESETS: { id: BreakfastPreset; icon: string; kcal: number; items: FixedItem[] }[] = [
  { id: "milkCereals", icon: "🥣", kcal: 420, items: [{ ingredientId: "milk", qty: 250 }, { ingredientId: "muesli", qty: 60 }] },
  { id: "milkBiscuits", icon: "🍪", kcal: 430, items: [{ ingredientId: "milk", qty: 250 }, { ingredientId: "biscuits", qty: 50 }] },
  { id: "coffeeCroissant", icon: "🥐", kcal: 460, items: [{ ingredientId: "coffee", qty: 12 }, { ingredientId: "croissant", qty: 1 }] },
  { id: "yogurtFruit", icon: "🍓", kcal: 340, items: [{ ingredientId: "yogurt_greek", qty: 150 }, { ingredientId: "banana", qty: 0.5 }] },
  { id: "breadJam", icon: "🍞", kcal: 400, items: [{ ingredientId: "wholegrain_bread", qty: 60 }, { ingredientId: "jam", qty: 25 }, { ingredientId: "butter", qty: 8 }] },
  { id: "snackCake", icon: "🧁", kcal: 380, items: [{ ingredientId: "snack_cake", qty: 1 }, { ingredientId: "milk", qty: 150 }] },
  { id: "none", icon: "🚫", kcal: 0, items: [] },
  { id: "custom", icon: "✏️", kcal: 400, items: [] },
];
export function breakfastItems(person: Person): FixedItem[] {
  const b = person.breakfast ?? { preset: "milkCereals" as BreakfastPreset };
  if (b.preset === "custom") return b.items ?? [];
  return BREAKFAST_PRESETS.find((x) => x.id === b.preset)?.items ?? [];
}
export function breakfastKcal(person: Person): number {
  const b = person.breakfast ?? { preset: "milkCereals" as BreakfastPreset };
  return BREAKFAST_PRESETS.find((x) => x.id === b.preset)?.kcal ?? 400;
}

/** Recurring fixed-meal presets: qty per adult-equivalent serving.
 *  Frozen pizza assumption: 1 pizza per adult, half per child — i.e.
 *  adult-equivalent servings rounded up to the nearest half pizza. */
export const FIXED_MEAL_PRESETS: { id: FixedMealPreset; icon: string; kcal: number; items: FixedItem[] }[] = [
  { id: "frozenPizza", icon: "🍕", kcal: 850, items: [{ ingredientId: "frozen_pizza", qty: 1 }] },
  { id: "takeawayPizza", icon: "🛵", kcal: 900, items: [] },
  { id: "pastaNight", icon: "🍝", kcal: 700, items: [{ ingredientId: "spaghetti", qty: 90 }, { ingredientId: "canned_tomato", qty: 150 }, { ingredientId: "parmesan", qty: 15 }] },
  { id: "grill", icon: "🔥", kcal: 780, items: [{ ingredientId: "pork_sausage", qty: 1 }, { ingredientId: "bread_roll", qty: 1 }, { ingredientId: "tomato", qty: 100 }] },
  { id: "leftovers", icon: "♻️", kcal: 600, items: [] },
  { id: "eatingOut", icon: "🍽️", kcal: 800, items: [] },
  { id: "custom", icon: "✏️", kcal: 650, items: [] },
];
export function fixedMealItems(fixed: FixedMeal): FixedItem[] {
  if (fixed.preset === "custom") return fixed.items ?? [];
  return FIXED_MEAL_PRESETS.find((x) => x.id === fixed.preset)?.items ?? [];
}
export function fixedMealKcal(fixed: FixedMeal): number {
  return FIXED_MEAL_PRESETS.find((x) => x.id === fixed.preset)?.kcal ?? 650;
}

export function adultEquivalent(age: number): number {
  if (age < 4) return 0.4;
  if (age < 7) return 0.55;
  if (age < 11) return 0.7;
  if (age < 15) return 0.85;
  return 1;
}

/** Expand legacy [weekday, weekend] presence into a 7-day grid. */
export function expandPresence(person: Person): Record<MealType, boolean[]> {
  const out = {} as Record<MealType, boolean[]>;
  for (const meal of MEALS) {
    const days = person.presenceDays?.[meal];
    if (Array.isArray(days) && days.length === 7) {
      out[meal] = days.map(Boolean);
    } else {
      const [weekday, weekend] = person.presence?.[meal] ?? [true, true];
      out[meal] = [weekday, weekday, weekday, weekday, weekday, weekend, weekend];
    }
  }
  return out;
}

/** Person with presenceDays guaranteed (soft migration of saved states). */
export function normalizePerson(person: Person): Person {
  return {
    ...person,
    presenceDays: expandPresence(person),
    breakfast: person.breakfast ?? { preset: "milkCereals" },
  };
}

export function isPresent(person: Person, day: number, meal: MealType): boolean {
  const days = person.presenceDays?.[meal];
  if (Array.isArray(days) && days.length === 7) return Boolean(days[day]);
  return Boolean(person.presence?.[meal]?.[day >= 5 ? 1 : 0]);
}

export function presentPersons(persons: Person[], day: number, meal: MealType): Person[] {
  return persons.filter((p) => isPresent(p, day, meal));
}

/** Set lunch+dinner presence for a pattern: all days / weekdays / weekend / none. */
export function presencePattern(
  person: Person, pattern: "all" | "weekdays" | "weekend" | "none",
): Record<MealType, boolean[]> {
  const days = expandPresence(person);
  const value = (day: number) =>
    pattern === "all" ? true : pattern === "none" ? false
    : pattern === "weekdays" ? day < 5 : day >= 5;
  for (const meal of ["lunch", "dinner"] as MealType[]) {
    days[meal] = [0, 1, 2, 3, 4, 5, 6].map(value);
  }
  return days;
}

export function servingsFor(persons: Person[], day: number, meal: MealType): number {
  const sum = presentPersons(persons, day, meal).reduce(
    (acc, p) => acc + adultEquivalent(p.age) * (p.diets.includes("lowCal") ? 0.85 : 1),
    0,
  );
  return Math.round(sum * 100) / 100;
}

export function recipeIngredientTags(recipe: Recipe): Set<string> {
  const tags = new Set<string>();
  for (const ing of recipe.ingredients) {
    const def = ingredientById.get(ing.id);
    def?.tags.forEach((t) => tags.add(t));
  }
  return tags;
}

export function recipeAllergens(recipe: Recipe): Set<string> {
  const out = new Set<string>();
  for (const ing of recipe.ingredients) {
    ingredientById.get(ing.id)?.allergens.forEach((a) => out.add(a));
  }
  return out;
}

export function isVegetarian(recipe: Recipe): boolean {
  const t = recipeIngredientTags(recipe);
  return !t.has("meat") && !t.has("fish") && !t.has("shellfish");
}
export function isVegan(recipe: Recipe): boolean {
  const t = recipeIngredientTags(recipe);
  return !t.has("animal") && !t.has("meat") && !t.has("fish") && !t.has("dairy") && !t.has("egg") && !t.has("honey");
}
export function hasMeat(recipe: Recipe): boolean {
  return recipeIngredientTags(recipe).has("meat");
}

function tokenMatchesIngredient(token: string, ingredientId: string): boolean {
  const def = ingredientById.get(ingredientId);
  if (!def) return false;
  const tok = token.trim().toLowerCase();
  if (!tok) return false;
  if (tok === ingredientId) return true;
  return Object.values(def.names).some((n) => n.toLowerCase().includes(tok));
}

/** Hard constraints from the whole household: diets, allergies, dislikes. */
export function recipeAllowed(recipe: Recipe, persons: Person[]): boolean {
  const tags = recipeIngredientTags(recipe);
  const allergens = recipeAllergens(recipe);
  const diets = new Set(persons.flatMap((p) => p.diets));
  if (diets.has("vegan") && !isVegan(recipe)) return false;
  if (diets.has("vegetarian") && !isVegetarian(recipe)) return false;
  if (diets.has("glutenFree") && (tags.has("gluten") || allergens.has("gluten"))) return false;
  if (diets.has("lactoseFree") && tags.has("dairy")) return false;
  if (diets.has("halal") && (tags.has("pork") || tags.has("alcohol"))) return false;
  if (diets.has("kosher")) {
    if (tags.has("pork") || tags.has("shellfish")) return false;
    if (tags.has("meat") && tags.has("dairy")) return false;
  }
  for (const p of persons) {
    for (const a of p.allergies) if (allergens.has(a)) return false;
    for (const d of p.dislikes) {
      if (recipe.ingredients.some((i) => tokenMatchesIngredient(d, i.id))) return false;
    }
  }
  return true;
}

/** Approx ingredient cost per adult-equivalent serving, pack-price based. */
export function recipeCostPerServing(recipe: Recipe): number {
  let cost = 0;
  for (const ing of recipe.ingredients) {
    const def = ingredientById.get(ing.id);
    if (!def) continue;
    cost += (ing.qty / def.packSize) * def.packPrice;
  }
  return cost;
}

/** Pantry staples may repeat all week; "hero" ingredients may not.
 *  Marco's feedback 2026-12-27: every plan proposed broccoli — reuse
 *  scoring rewarded repeating the same hero vegetable. */
const STAPLES = new Set([
  "onion", "garlic", "olive_oil", "lemon", "butter", "flour", "sugar",
  "egg", "milk", "cream", "honey", "breadcrumbs", "soy_sauce",
  "curry_paste", "mustard", "ginger", "basil", "parsley", "canned_tomato",
]);

/** Ingredients that define a dish (biggest components), staples excluded. */
export function heroIngredients(recipe: Recipe): string[] {
  return recipe.ingredients
    .filter((i) => {
      if (STAPLES.has(i.id)) return false;
      const def = ingredientById.get(i.id);
      return def?.unit === "pc" ? i.qty >= 0.5 : i.qty >= 70;
    })
    .map((i) => i.id);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KCAL_TARGET: Record<MealType, number> = {
  breakfast: 380, lunch: 550, dinner: 620, snack: 160,
};

interface Weights { reuse: number; expiry: number; cost: number; kcal: number; variety: number; time: number; protein: number }
const WEIGHTS: Record<Objective, Weights> = {
  zeroWaste: { reuse: 3.2, expiry: 7, cost: 0.6, kcal: 0.15, variety: 0.8, time: 0.4, protein: 0.4 },
  lowCost:   { reuse: 2.2, expiry: 2.5, cost: 4.5, kcal: 0.1, variety: 0.7, time: 0.3, protein: 0.2 },
  lowCal:    { reuse: 1.0, expiry: 1.5, cost: 0.5, kcal: 9, variety: 1.0, time: 0.3, protein: 0.8 },
  balanced:  { reuse: 1.6, expiry: 2.5, cost: 1.2, kcal: 0.8, variety: 2.2, time: 0.6, protein: 0.8 },
  quick:     { reuse: 1.2, expiry: 2.0, cost: 0.8, kcal: 0.4, variety: 1.0, time: 4.0, protein: 0.4 },
};

export interface GenerateInput {
  persons: Person[];
  inventory: InventoryItem[];
  settings: PlanSettings;
  existing?: PlanSlot[]; // locked/skipped slots are preserved
  fixedMeals?: FixedMeal[]; // recurring habits, always respected
  today?: Date;
}

function daysUntil(dateIso: string, today: Date): number {
  const d = new Date(dateIso + "T12:00:00");
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

export function generatePlan(input: GenerateInput): PlanSlot[] {
  const { persons, inventory, settings } = input;
  const today = input.today ?? new Date();
  const w = WEIGHTS[settings.objective];
  const vegDaySet = new Set([1, 3, 5, 0, 2, 4, 6].slice(0, settings.vegetarianDays));
  const lowMeat = persons.some((p) => p.diets.includes("lowMeat"));
  const highProtein = persons.some((p) => p.diets.includes("highProtein"));
  const likes = persons.flatMap((p) => p.likes);

  const expiring = new Map<string, number>(); // ingredientId -> urgency 0..1
  for (const item of inventory) {
    if (!item.ingredientId) continue;
    const d = daysUntil(item.expiresOn, today);
    const urgency = d <= 0 ? 1 : d <= 2 ? 0.9 : d <= 5 ? 0.6 : d <= 10 ? 0.3 : 0.1;
    expiring.set(item.ingredientId, Math.max(expiring.get(item.ingredientId) ?? 0, urgency));
  }

  const meals: MealType[] = settings.includeSnack
    ? ["breakfast", "lunch", "snack", "dinner"]
    : ["breakfast", "lunch", "dinner"];

  const preserved = new Map<string, PlanSlot>();
  for (const s of input.existing ?? []) {
    if (s.locked || s.skipped) preserved.set(`${s.day}-${s.meal}`, s);
  }

  let best: { slots: PlanSlot[]; score: number } | null = null;
  const iterations = 36;
  // Per-seed recipe affinity: regenerating (seed+1) genuinely reshuffles
  // which good recipes win, instead of converging on the same optimum.
  const affinityRand = mulberry32(settings.seed * 2654435761);
  const affinity = new Map(RECIPES.map((r) => [r.id, affinityRand() * 3]));

  for (let iter = 0; iter < iterations; iter++) {
    const rand = mulberry32(settings.seed * 1000 + iter * 7919);
    const slots: PlanSlot[] = [];
    const usedIngredients = new Map<string, number>();
    const usedRecipes = new Map<string, number>();
    const heroUse = new Map<string, number>();
    const proteinUse = new Map<string, number>();
    const cuisineUse = new Map<string, number>();
    let leftoverCount = 0;
    let meatDinners = 0;
    let prevDinner: Recipe | null = null;
    let prevProtein = "";
    let prevCuisine = "";
    let totalScore = 0;

    const noteUse = (r: Recipe) => {
      usedRecipes.set(r.id, (usedRecipes.get(r.id) ?? 0) + 1);
      for (const i of r.ingredients) usedIngredients.set(i.id, (usedIngredients.get(i.id) ?? 0) + 1);
      for (const h of heroIngredients(r)) heroUse.set(h, (heroUse.get(h) ?? 0) + 1);
      proteinUse.set(r.mainProtein, (proteinUse.get(r.mainProtein) ?? 0) + 1);
      cuisineUse.set(r.cuisine, (cuisineUse.get(r.cuisine) ?? 0) + 1);
    };

    for (let day = 0; day < 7; day++) {
      for (const meal of meals) {
        const key = `${day}-${meal}`;
        if (servingsFor(persons, day, meal) <= 0) {
          slots.push({ day, meal, recipeId: null, locked: false, skipped: true, servingsOverride: null, leftover: false });
          continue;
        }
        // Habitual breakfast: fixed per person, never varied/planned.
        if (meal === "breakfast") {
          slots.push({ day, meal, recipeId: null, locked: true, skipped: false, servingsOverride: null, leftover: false, fixedBreakfast: true });
          continue;
        }
        // Recurring fixed meal (e.g. Saturday frozen pizza): respected as-is.
        const fixed = (input.fixedMeals ?? []).find((f) => f.day === day && f.meal === meal);
        if (fixed) {
          slots.push({ day, meal, recipeId: null, locked: true, skipped: fixed.preset === "eatingOut", servingsOverride: null, leftover: fixed.preset === "leftovers", fixedMealId: fixed.id });
          continue;
        }
        const keep = preserved.get(key);
        if (keep) {
          slots.push({ ...keep });
          const r = RECIPES.find((x) => x.id === keep.recipeId);
          if (r) { noteUse(r); if (meal === "dinner") { prevDinner = r; if (hasMeat(r)) meatDinners++; } }
          continue;
        }
        const servings = servingsFor(persons, day, meal);
        if (servings <= 0) {
          slots.push({ day, meal, recipeId: null, locked: false, skipped: true, servingsOverride: null, leftover: false });
          continue;
        }
        // Planned leftovers: yesterday's dinner becomes today's lunch.
        if (
          meal === "lunch" && prevDinner?.leftover && day > 0 && leftoverCount < 2 &&
          (settings.objective === "zeroWaste" || settings.objective === "lowCost") &&
          rand() < (settings.objective === "zeroWaste" ? 0.85 : 0.55)
        ) {
          slots.push({ day, meal, recipeId: prevDinner.id, locked: false, skipped: false, servingsOverride: null, leftover: true });
          totalScore += 2.5 * w.reuse;
          leftoverCount++;
          continue;
        }

        let candidates = RECIPES.filter(
          (r) => r.mealTypes.includes(meal) && recipeAllowed(r, persons),
        );
        // Dieta bambino: if a kid-diet member eats this meal, the dish must
        // be genuinely kid-friendly (mild, familiar) when choice allows.
        const kidPresent = presentPersons(persons, day, meal)
          .some((p) => p.diets.includes("kid"));
        if (kidPresent && meal !== "snack") {
          const kidOk = candidates.filter((r) => r.kidFriendly);
          if (kidOk.length >= 3) candidates = kidOk;
        }
        if (vegDaySet.has(day) && (meal === "lunch" || meal === "dinner")) {
          const veg = candidates.filter(isVegetarian);
          if (veg.length) candidates = veg;
        }
        if (day < 5) {
          const fast = candidates.filter((r) => r.minutes <= settings.maxWeekdayMinutes);
          if (fast.length >= 3) candidates = fast;
        }
        if (settings.objective === "lowCal") {
          const light = candidates.filter((r) => r.kcal <= KCAL_TARGET[meal] + 90);
          if (light.length >= 4) candidates = light;
        }
        if (!candidates.length) {
          slots.push({ day, meal, recipeId: null, locked: false, skipped: true, servingsOverride: null, leftover: false });
          continue;
        }

        let chosen: Recipe | null = null;
        let chosenScore = -Infinity;
        for (const r of candidates) {
          let score = rand() * 2.4 + (affinity.get(r.id) ?? 0) * (settings.objective === "lowCal" ? 0.2 : settings.objective === "lowCost" ? 0.45 : 1);
          // Reuse bonus ONLY for staples / expiring stock. Rewarding hero
          // reuse is what put broccoli (and lentils, chicken…) in every plan.
          let reuse = 0;
          for (const i of r.ingredients) {
            if (usedIngredients.has(i.id) && (STAPLES.has(i.id) || (expiring.get(i.id) ?? 0) >= 0.6)) reuse++;
          }
          score += w.reuse * (reuse / Math.max(1, r.ingredients.length)) * 2;
          // use what expires first
          let expiry = 0;
          for (const i of r.ingredients) expiry += expiring.get(i.id) ?? 0;
          score += w.expiry * expiry;
          // cost
          score -= w.cost * recipeCostPerServing(r);
          // calories vs target
          const kcalDev = Math.abs(r.kcal - KCAL_TARGET[meal]) / KCAL_TARGET[meal];
          score -= w.kcal * kcalDev * 3;
          if (settings.objective === "lowCal") score -= Math.max(0, r.kcal - KCAL_TARGET[meal]) / 42 + r.kcal / 45;
          // Variety, hard-edged for every objective (even lowCost):
          // same recipe again is a last resort, hero ingredient max ~2×/week
          // unless it is expiring in the fridge (zero-waste exception).
          const recipeUsed = usedRecipes.get(r.id) ?? 0;
          if (recipeUsed > 0) {
            const scale = settings.objective === "lowCal" ? 0.45 : 1;
            score -= (meal === "snack" ? recipeUsed * 3 : 7 + (recipeUsed - 1) * 18) * scale;
          }
          for (const h of heroIngredients(r)) {
            const used = heroUse.get(h) ?? 0;
            if (used >= 2) {
              const urgency = expiring.get(h) ?? 0;
              const relief = settings.objective === "zeroWaste" ? 1 - urgency * 0.5 : 1;
              score -= (used - 1) * (used - 1) * 10 * relief;
            }
          }
          const proteinUsed = proteinUse.get(r.mainProtein) ?? 0;
          if (proteinUsed >= 3) score -= (proteinUsed - 2) * 3;
          const cuisineUsed = cuisineUse.get(r.cuisine) ?? 0;
          if (cuisineUsed >= 4) score -= (cuisineUsed - 3) * 2;
          if (r.mainProtein === prevProtein && meal === "dinner") score -= 1.5;
          if (r.cuisine === prevCuisine && meal === "dinner") score -= 0.8;
          // time
          score -= w.time * (r.minutes / 30);
          // protein preference
          if (highProtein) score += w.protein * (r.protein / 25);
          // likes
          for (const like of likes) {
            if (r.ingredients.some((i) => tokenMatchesIngredient(like, i.id))) score += 0.8;
          }
          if (kidPresent) {
            score += r.kidFriendly ? 6 : -6;
            // extra: strong/spicy/sour flavours kids typically reject
            const strong = ["curry_paste", "sauerkraut", "olives", "feta", "shrimp", "pork_sausage"];
            if (r.ingredients.some((i) => strong.includes(i.id))) score -= 4;
          } else if (r.kidFriendly && persons.some((p) => p.age < 13)) score += 0.5;
          // low-meat cap
          if (meal === "dinner" && hasMeat(r)) {
            if (lowMeat && meatDinners >= 3) score -= 8;
            else if (lowMeat) score -= 1.2;
          }
          if (score > chosenScore) { chosenScore = score; chosen = r; }
        }
        const r = chosen!;
        slots.push({ day, meal, recipeId: r.id, locked: false, skipped: false, servingsOverride: null, leftover: false });
        noteUse(r);
        totalScore += chosenScore;
        if (meal === "dinner") {
          prevDinner = r; prevProtein = r.mainProtein; prevCuisine = r.cuisine;
          if (hasMeat(r)) meatDinners++;
        }
      }
    }

    // Budget pressure on the whole candidate plan (estimated pack cost).
    if (settings.budget) {
      const list = buildShoppingList(slots, persons, inventory, input.fixedMeals ?? []);
      const cost = list.reduce((a, i) => a + i.estCost, 0);
      if (cost > settings.budget) totalScore -= (cost - settings.budget) * 0.35;
    }

    if (!best || totalScore > best.score) best = { slots, score: totalScore };
  }
  return best!.slots;
}

export interface ShoppingItem {
  ingredientId: string;
  needed: number;
  fromInventory: number;
  toBuy: number;
  packs: number;
  packSize: number;
  unit: "g" | "ml" | "pc";
  estCost: number;
  leftoverQty: number;
  category: string;
}

export function slotServings(slot: PlanSlot, persons: Person[]): number {
  if (slot.skipped || !slot.recipeId) return 0;
  return slot.servingsOverride ?? servingsFor(persons, slot.day, slot.meal);
}

export function buildShoppingList(
  slots: PlanSlot[],
  persons: Person[],
  inventory: InventoryItem[],
  fixedMeals: FixedMeal[] = [],
): ShoppingItem[] {
  const needed = new Map<string, number>();
  const addNeed = (id: string, qty: number) => {
    if (qty > 0 && ingredientById.has(id)) needed.set(id, (needed.get(id) ?? 0) + qty);
  };
  // Fixed breakfasts: recurring weekly need = per-day qty × age scale ×
  // mornings present (and not manually skipped in the plan).
  for (const person of persons) {
    const items = breakfastItems(person);
    if (!items.length) continue;
    let mornings = 0;
    for (let day = 0; day < 7; day++) {
      if (!isPresent(person, day, "breakfast")) continue;
      const slot = slots.find((x) => x.day === day && x.meal === "breakfast");
      if (slot?.skipped) continue;
      mornings++;
    }
    for (const item of items) addNeed(item.ingredientId, item.qty * adultEquivalent(person.age) * mornings);
  }
  // Recurring fixed meals: per-serving qty × adult-equivalent servings.
  for (const fixed of fixedMeals) {
    const slot = slots.find((x) => x.day === fixed.day && x.meal === fixed.meal);
    if (slots.length && slot && slot.fixedMealId !== fixed.id && !slot.skipped) continue;
    if (slot?.skipped && fixed.preset !== "eatingOut") continue;
    const servings = slot?.servingsOverride ?? servingsFor(persons, fixed.day, fixed.meal);
    if (servings <= 0) continue;
    for (const item of fixedMealItems(fixed)) {
      // frozen pizza: round up to nearest half pizza (1 adult / ½ child)
      const qty = fixed.preset === "frozenPizza"
        ? Math.ceil(servings * item.qty * 2) / 2
        : item.qty * servings;
      addNeed(item.ingredientId, qty);
    }
  }
  for (const slot of slots) {
    const servings = slotServings(slot, persons);
    if (!servings || !slot.recipeId) continue;
    const recipe = RECIPES.find((r) => r.id === slot.recipeId);
    if (!recipe) continue;
    for (const ing of recipe.ingredients) {
      needed.set(ing.id, (needed.get(ing.id) ?? 0) + ing.qty * servings);
    }
  }
  const stock = new Map<string, number>();
  for (const item of inventory) {
    const id = item.ingredientId && ingredientById.has(item.ingredientId)
      ? item.ingredientId
      : recipeIdForInventoryName(item.name);
    if (!id) continue;
    const def = ingredientById.get(id)!;
    const baseQty = item.unit === "pack"
      ? item.qty * (item.packSize ?? def.packSize)
      : item.unit === def.unit ? item.qty : 0;
    if (baseQty > 0) stock.set(id, (stock.get(id) ?? 0) + baseQty);
  }
  const items: ShoppingItem[] = [];
  for (const [ingredientId, need] of needed) {
    const def = ingredientById.get(ingredientId);
    if (!def) continue;
    const fromInventory = Math.min(need, stock.get(ingredientId) ?? 0);
    const toBuy = Math.max(0, need - fromInventory);
    const packs = toBuy > 0 ? Math.ceil(toBuy / def.packSize - 1e-9) : 0;
    items.push({
      ingredientId,
      needed: Math.round(need),
      fromInventory: Math.round(fromInventory),
      toBuy: Math.round(toBuy),
      packs,
      packSize: def.packSize,
      unit: def.unit,
      estCost: Math.round(packs * def.packPrice * 100) / 100,
      leftoverQty: Math.round(packs * def.packSize - toBuy),
      category: def.category,
    });
  }
  const order = ["produce", "bakery", "meatFish", "dairy", "frozen", "pantry", "drinks", "household"];
  return items.sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.ingredientId.localeCompare(b.ingredientId),
  );
}

export interface PlanTotals {
  estCost: number;
  avgKcalPerPersonDay: number;
  totalMinutes: number;
  leftoverMeals: number;
  vegetarianDinners: number;
  reusedIngredients: { ingredientId: string; times: number }[];
  expiringUsed: string[];
  wasteQty: number;
}

export function planTotals(
  slots: PlanSlot[], persons: Person[], inventory: InventoryItem[], fixedMeals: FixedMeal[] = [],
): PlanTotals {
  const list = buildShoppingList(slots, persons, inventory, fixedMeals);
  const estCost = list.reduce((a, i) => a + i.estCost, 0);
  let kcalWeighted = 0;
  let servingsTotal = 0;
  let totalMinutes = 0;
  let leftoverMeals = 0;
  let vegetarianDinners = 0;
  const ingredientUse = new Map<string, number>();
  for (const slot of slots) {
    if (slot.fixedBreakfast && !slot.skipped) {
      for (const p of presentPersons(persons, slot.day, "breakfast")) {
        kcalWeighted += breakfastKcal(p) * adultEquivalent(p.age);
        servingsTotal += adultEquivalent(p.age);
      }
      continue;
    }
    if (slot.fixedMealId) {
      const fixed = fixedMeals.find((f) => f.id === slot.fixedMealId);
      const servings = slotServings(slot, persons) || servingsFor(persons, slot.day, slot.meal);
      if (fixed && servings > 0) {
        kcalWeighted += fixedMealKcal(fixed) * servings;
        servingsTotal += servings;
        if (fixed.preset === "leftovers") leftoverMeals++;
      }
      continue;
    }
    if (!slot.recipeId || slot.skipped) continue;
    const recipe = RECIPES.find((r) => r.id === slot.recipeId);
    if (!recipe) continue;
    const servings = slotServings(slot, persons);
    kcalWeighted += recipe.kcal * servings;
    servingsTotal += servings;
    if (!slot.leftover) totalMinutes += recipe.minutes;
    if (slot.leftover) leftoverMeals++;
    if (slot.meal === "dinner" && isVegetarian(recipe)) vegetarianDinners++;
    for (const i of recipe.ingredients) ingredientUse.set(i.id, (ingredientUse.get(i.id) ?? 0) + 1);
  }
  const adultEqTotal = persons.reduce((a, p) => a + adultEquivalent(p.age), 0) || 1;
  const expiringIds = new Set(inventory.filter((i) => i.ingredientId).map((i) => i.ingredientId));
  return {
    estCost: Math.round(estCost * 100) / 100,
    avgKcalPerPersonDay: Math.round(kcalWeighted / adultEqTotal / 7),
    totalMinutes,
    leftoverMeals,
    vegetarianDinners,
    reusedIngredients: [...ingredientUse.entries()]
      .filter(([, n]) => n >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([ingredientId, times]) => ({ ingredientId, times })),
    expiringUsed: [...expiringIds].filter((id) => ingredientUse.has(id)).slice(0, 6),
    wasteQty: list.reduce((a, i) => a + (i.unit === "pc" ? 0 : i.leftoverQty), 0),
  };
}

/* ---------------- Retailers (estimated until live integration) ---------------- */

export type RetailerId = "picnic" | "knuspr" | "rewe";
export interface RetailerDef {
  id: RetailerId;
  name: string;
  priceFactor: number;
  deliveryFee: number;
  minOrder: number;
  integration: "official-mcp" | "none";
}
/** Estimated assumptions for comparison only — NOT live prices. See docs/PRD.md. */
export const RETAILERS: RetailerDef[] = [
  { id: "picnic", name: "Picnic", priceFactor: 0.98, deliveryFee: 0, minOrder: 35, integration: "none" },
  { id: "knuspr", name: "Knuspr", priceFactor: 1.06, deliveryFee: 4.9, minOrder: 50, integration: "official-mcp" },
  { id: "rewe", name: "REWE", priceFactor: 1.0, deliveryFee: 5.9, minOrder: 50, integration: "none" },
];

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Deterministic per-item price variation so split-cart math is meaningful. */
export function retailerItemPrice(item: ShoppingItem, retailer: RetailerDef): number {
  const variation = 1 + ((hashCode(item.ingredientId + retailer.id) % 9) - 4) / 100; // ±4%
  return Math.round(item.estCost * retailer.priceFactor * variation * 100) / 100;
}

export interface CartComparison {
  retailer: RetailerDef;
  itemsTotal: number;
  deliveryFee: number;
  total: number;
  belowMinBy: number;
}
export interface ComparisonResult {
  carts: CartComparison[];
  cheapest: RetailerId;
  split: { pair: [RetailerId, RetailerId]; total: number; savesVsCheapest: number } | null;
}

export function compareRetailers(items: ShoppingItem[]): ComparisonResult {
  const buyable = items.filter((i) => i.packs > 0);
  const carts = RETAILERS.map((retailer) => {
    const itemsTotal = Math.round(buyable.reduce((a, i) => a + retailerItemPrice(i, retailer), 0) * 100) / 100;
    return {
      retailer,
      itemsTotal,
      deliveryFee: retailer.deliveryFee,
      total: Math.round((itemsTotal + retailer.deliveryFee) * 100) / 100,
      belowMinBy: Math.max(0, Math.round((retailer.minOrder - itemsTotal) * 100) / 100),
    };
  });
  const cheapest = [...carts].sort((a, b) => a.total - b.total)[0];
  let split: ComparisonResult["split"] = null;
  for (let i = 0; i < RETAILERS.length; i++) {
    for (let j = i + 1; j < RETAILERS.length; j++) {
      const a = RETAILERS[i], b = RETAILERS[j];
      const itemsTotal = buyable.reduce(
        (acc, item) => acc + Math.min(retailerItemPrice(item, a), retailerItemPrice(item, b)),
        0,
      );
      const total = Math.round((itemsTotal + a.deliveryFee + b.deliveryFee) * 100) / 100;
      if (!split || total < split.total) {
        split = { pair: [a.id, b.id], total, savesVsCheapest: Math.round((cheapest.total - total) * 100) / 100 };
      }
    }
  }
  if (split && split.savesVsCheapest <= 0) split = null;
  return { carts, cheapest: cheapest.retailer.id, split };
}

export function alternativesFor(
  slot: PlanSlot,
  persons: Person[],
  settings: PlanSettings,
  limit = 4,
): { recipe: Recipe; costDelta: number; kcalDelta: number }[] {
  const current = RECIPES.find((r) => r.id === slot.recipeId);
  const servings = slotServings(slot, persons) || 1;
  return RECIPES.filter(
    (r) => r.mealTypes.includes(slot.meal) && r.id !== slot.recipeId && recipeAllowed(r, persons),
  )
    .map((recipe) => ({
      recipe,
      costDelta: Math.round((recipeCostPerServing(recipe) - (current ? recipeCostPerServing(current) : 0)) * servings * 100) / 100,
      kcalDelta: recipe.kcal - (current?.kcal ?? 0),
      score:
        (settings.objective === "lowCost" ? -recipeCostPerServing(recipe) * 3 : 0) +
        (settings.objective === "lowCal" ? -recipe.kcal / 80 : 0) +
        (settings.objective === "quick" ? -recipe.minutes / 10 : 0) -
        recipe.minutes / 60,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ recipe, costDelta, kcalDelta }) => ({ recipe, costDelta, kcalDelta }));
}

export const ALL_INGREDIENTS = INGREDIENTS;
export const ALL_RECIPES = RECIPES;

const normName = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/** Free-text / catalogue-only inventory names that coincide with a recipe
 *  ingredient (any locale) still subtract from the shopping list. */
export function recipeIdForInventoryName(name: string): string | null {
  const q = normName(name ?? "");
  if (!q) return null;
  const asId = q.replace(/\s+/g, "_");
  if (ingredientById.has(asId)) return asId;
  for (const def of INGREDIENTS) {
    if (Object.values(def.names).some((n) => normName(n) === q)) return def.id;
  }
  return null;
}
