import { INGREDIENTS, RECIPES, ingredientById, type Recipe, LONG_RECIPES } from "./recipes";
import { WEEK_ROWS, weekPos } from "./week-order";
import {
  isFastFoodName, mealTypesForExternal, translateMealName,
} from "./themealdb";

// External recipes (TheMealDB) registered at runtime; local catalogue is
// always present as fallback. Kids/fixed/breakfast stay local-only because
// external recipes are never marked kidFriendly.
let extraRecipes: Recipe[] = [];
export function setExtraRecipes(recipes: Recipe[]) {
  const localIds = new Set(RECIPES.map((r) => r.id));
  extraRecipes = recipes
    .filter((r) => !localIds.has(r.id))
    // Stored external recipes from older versions: re-apply CR15 meal
    // sensibility and CR16 name translation so a saved plan upgrades
    // even before the next TheMealDB fetch lands.
    .flatMap((r) => {
      if (r.source !== "themealdb") return [r];
      const mealTypes = mealTypesForExternal(r.names.en);
      if (!mealTypes) return [];
      return [{
        ...r, mealTypes, minutes: null, kcal: null, protein: null,
        quantityBasis: "themealdb-4-servings-assumption" as const,
        fastFood: r.fastFood ?? (isFastFoodName(r.names.en) || undefined),
        names: {
          en: r.names.en,
          it: translateMealName(r.names.en, "it"),
          de: translateMealName(r.names.en, "de"),
        },
      }];
    });
}
// CR26: the household's own recipe book — primary pool when present.
let customRecipes: Recipe[] = [];
export function setCustomRecipes(recipes: Recipe[]) {
  customRecipes = recipes;
}
export function allRecipes(): Recipe[] {
  return [...customRecipes, ...RECIPES, ...extraRecipes];
}
export function recipeById(id: string | null | undefined): Recipe | undefined {
  return id ? allRecipes().find((r) => r.id === id) : undefined;
}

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
  /** CR25: dishes this person actually accepts (recipe ids). With
   *  acceptedOnly the optimizer may ONLY propose these (e.g. a child
   *  who eats a short list); dislikes still apply on top. */
  acceptedRecipeIds?: string[];
  acceptedOnly?: boolean;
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
  /** cupboard goods: running out */
  low?: boolean;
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
  patch: Partial<Pick<InventoryItem, "qty" | "unit" | "packSize" | "location" | "expiresOn" | "expiryBucket" | "low">>,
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

/** One preparation within a meal slot, for one diet-profile group.
 *  CR11: a family does not eat the intersection of everyone's diets —
 *  the low-meat parent, the standard parent and the kids each get a dish
 *  chosen for them, ideally sharing a common base. */
export interface MealVariant {
  personIds: string[];
  recipeId: string;
  leftover?: boolean;
  /** CR29: dish imposed by the user — optimizer fills around it. */
  manual?: boolean;
  /** Where the leftovers were cooked (CR15), for "avanzi di …" labels. */
  leftoverFrom?: { day: number; meal: MealType };
}

export interface PlanSlot {
  day: number; // 0 Mon .. 6 Sun
  meal: MealType;
  /** first variant's recipe (legacy field, kept for old saved plans) */
  recipeId: string | null;
  /** per-group dishes; absent in plans saved before CR11 */
  variants?: MealVariant[];
  locked: boolean;
  skipped: boolean; // eating out / skip
  servingsOverride: number | null;
  leftover: boolean; // this lunch is leftovers from previous dinner
  fixedMealId?: string; // recurring fixed meal (habit), no alternatives
  fixedBreakfast?: boolean; // habitual breakfasts, shown per person
}

export type RecipeSourceMode = "mine" | "database" | "both";
export interface PlanSettings {
  objective: Objective;
  /** CR27: which recipe pool the optimizer may use. */
  recipeSource?: RecipeSourceMode;
  /** CR25 weather (MET Norway): configurable location, Munich default. */
  lat?: number;
  lon?: number;
  city?: string;
  budget: number | null;
  maxWeekdayMinutes: number;
  /** where the online order goes */
  shop?: "picnic" | "knuspr";
  /** 👍 / 👎 per recipe */
  ratings?: Record<string, 1 | -1>;
  vegetarianDays: number;
  includeSnack: boolean;
  seed: number;
}

export const MEALS: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

/** Fixed-breakfast presets: qty per person per day (scaled by age in the
 *  shopping list). Generic presets only — no household's real data. */
export const BREAKFAST_PRESETS: { id: BreakfastPreset; icon: string; items: FixedItem[] }[] = [
  { id: "milkCereals", icon: "🥣", items: [{ ingredientId: "milk", qty: 250 }, { ingredientId: "muesli", qty: 60 }] },
  { id: "milkBiscuits", icon: "🍪", items: [{ ingredientId: "milk", qty: 250 }, { ingredientId: "biscuits", qty: 50 }] },
  { id: "coffeeCroissant", icon: "🥐", items: [{ ingredientId: "coffee", qty: 12 }, { ingredientId: "croissant", qty: 1 }] },
  { id: "yogurtFruit", icon: "🍓", items: [{ ingredientId: "yogurt_greek", qty: 150 }, { ingredientId: "banana", qty: 0.5 }] },
  { id: "breadJam", icon: "🍞", items: [{ ingredientId: "wholegrain_bread", qty: 60 }, { ingredientId: "jam", qty: 25 }, { ingredientId: "butter", qty: 8 }] },
  { id: "snackCake", icon: "🧁", items: [{ ingredientId: "snack_cake", qty: 1 }, { ingredientId: "milk", qty: 150 }] },
  { id: "none", icon: "🚫", items: [] },
  { id: "custom", icon: "✏️", items: [] },
];
export function breakfastItems(person: Person): FixedItem[] {
  const b = person.breakfast ?? { preset: "milkCereals" as BreakfastPreset };
  if (b.preset === "custom") return b.items ?? [];
  return BREAKFAST_PRESETS.find((x) => x.id === b.preset)?.items ?? [];
}

/** Recurring fixed-meal presets: qty per adult-equivalent serving.
 *  Frozen pizza assumption: 1 pizza per adult, half per child — i.e.
 *  adult-equivalent servings rounded up to the nearest half pizza. */
export const FIXED_MEAL_PRESETS: { id: FixedMealPreset; icon: string; items: FixedItem[] }[] = [
  { id: "frozenPizza", icon: "🍕", items: [{ ingredientId: "frozen_pizza", qty: 1 }] },
  { id: "takeawayPizza", icon: "🛵", items: [] },
  { id: "pastaNight", icon: "🍝", items: [{ ingredientId: "spaghetti", qty: 90 }, { ingredientId: "canned_tomato", qty: 150 }, { ingredientId: "parmesan", qty: 15 }] },
  { id: "grill", icon: "🔥", items: [{ ingredientId: "pork_sausage", qty: 1 }, { ingredientId: "bread_roll", qty: 1 }, { ingredientId: "tomato", qty: 100 }] },
  { id: "leftovers", icon: "♻️", items: [] },
  { id: "eatingOut", icon: "🍽️", items: [] },
  { id: "custom", icon: "✏️", items: [] },
];
export function fixedMealItems(fixed: FixedMeal): FixedItem[] {
  if (fixed.preset === "custom") return fixed.items ?? [];
  return FIXED_MEAL_PRESETS.find((x) => x.id === fixed.preset)?.items ?? [];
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

/* ---------------- CR11: diet-profile groups & meal variants ---------------- */

/** Hard cap on distinct preparations per meal: a family kitchen, not a
 *  restaurant. Beyond 3 diet profiles the two most similar groups merge
 *  (union of their constraints) instead of adding a fourth pan. */
export const MAX_PREPARATIONS = 3;

export interface MealGroup {
  key: string;
  persons: Person[];
  diets: Diet[];
}

/** Profile = diets + allergies + dislikes. Two people with the same
 *  profile eat the same dish; different profiles get their own. */
export function profileKey(person: Person): string {
  return [
    [...person.diets].sort().join("+") || "standard",
    [...person.allergies].sort().join("+"),
    [...person.dislikes].map((d) => d.trim().toLowerCase()).sort().join("+"),
    person.acceptedOnly ? "acc:" + [...(person.acceptedRecipeIds ?? [])].sort().join("+") : "",
  ].join("|");
}

export function groupPersons(persons: Person[]): MealGroup[] {
  const byKey = new Map<string, Person[]>();
  for (const person of persons) {
    const key = profileKey(person);
    byKey.set(key, [...(byKey.get(key) ?? []), person]);
  }
  let groups: MealGroup[] = [...byKey.entries()].map(([key, ps]) => ({
    key, persons: ps, diets: [...new Set(ps.flatMap((x) => x.diets))],
  }));
  const similarity = (a: MealGroup, b: MealGroup) => {
    const da = new Set(a.diets), db = new Set(b.diets);
    const inter = [...da].filter((d) => db.has(d)).length;
    const union = new Set([...da, ...db]).size || 1;
    return inter / union - Math.abs(a.persons.length - b.persons.length) * 0.01;
  };
  while (groups.length > MAX_PREPARATIONS) {
    let bestI = 0, bestJ = 1, bestScore = -Infinity;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const score = similarity(groups[i], groups[j])
          - (groups[i].persons.length + groups[j].persons.length) * 0.05;
        if (score > bestScore) { bestScore = score; bestI = i; bestJ = j; }
      }
    }
    const merged: MealGroup = {
      key: [groups[bestI].key, groups[bestJ].key].sort().join("~"),
      persons: [...groups[bestI].persons, ...groups[bestJ].persons],
      diets: [...new Set([...groups[bestI].diets, ...groups[bestJ].diets])],
    };
    groups = groups.filter((_, i) => i !== bestI && i !== bestJ).concat(merged);
  }
  // Adults anchor the shared base; kids adapt to it, not vice versa.
  const servings = (g: MealGroup) =>
    g.persons.reduce((a, x) => a + adultEquivalent(x.age), 0);
  const maxAge = (g: MealGroup) => Math.max(...g.persons.map((x) => x.age));
  return groups.sort((a, b) =>
    maxAge(b) - maxAge(a) || servings(b) - servings(a) || a.key.localeCompare(b.key));
}

export function groupServings(group: MealGroup): number {
  const sum = group.persons.reduce(
    (a, x) => a + adultEquivalent(x.age) * (x.diets.includes("lowCal") ? 0.85 : 1), 0);
  return Math.round(sum * 100) / 100;
}

/** Variants of a slot, synthesising one group for pre-CR11 saved plans. */
export function slotVariants(slot: PlanSlot, persons: Person[]): MealVariant[] {
  if (slot.variants?.length) return slot.variants;
  if (!slot.recipeId || slot.skipped) return [];
  return [{
    personIds: presentPersons(persons, slot.day, slot.meal).map((x) => x.id),
    recipeId: slot.recipeId,
    leftover: slot.leftover || undefined,
  }];
}

/** Servings for one variant; a slot-level override is shared pro-rata. */
export function variantServings(slot: PlanSlot, variant: MealVariant, persons: Person[]): number {
  const members = persons.filter((x) => variant.personIds.includes(x.id));
  const own = members.reduce(
    (a, x) => a + adultEquivalent(x.age) * (x.diets.includes("lowCal") ? 0.85 : 1), 0);
  if (slot.servingsOverride == null) return Math.round(own * 100) / 100;
  const total = servingsFor(persons, slot.day, slot.meal);
  if (total <= 0) return 0;
  return Math.round(slot.servingsOverride * (own / total) * 100) / 100;
}

/** Bases worth cooking once for everyone (pasta/rice/potato/… + veg). */
export const BASE_INGREDIENTS = new Set([
  "spaghetti", "penne", "rice", "potato", "sweet_potato", "couscous",
  "quinoa", "rice_noodles", "tortilla_wrap", "pizza_dough", "wholegrain_bread",
  "bread_roll", "toast_bread", "tomato", "zucchini", "carrot", "broccoli",
  "spinach", "bell_pepper", "mushroom", "cauliflower", "green_beans",
  "frozen_peas", "canned_tomato",
]);

/** Base ingredients shared by every distinct dish in the slot. */
export function sharedBaseIngredients(slot: PlanSlot, persons: Person[]): string[] {
  const recipes = [...new Set(slotVariants(slot, persons).map((v) => v.recipeId))]
    .map((id) => allRecipes().find((r) => r.id === id))
    .filter((r): r is Recipe => Boolean(r));
  if (recipes.length < 2) return [];
  const [first, ...rest] = recipes;
  return first.ingredients
    .map((i) => i.id)
    .filter((id) => BASE_INGREDIENTS.has(id)
      && rest.every((r) => r.ingredients.some((i) => i.id === id)));
}

/** Old saved plan (single dish per meal) in a multi-profile household:
 *  regenerate unlocked slots into variants, keep locked/skipped as-is. */
export function planNeedsVariantMigration(slots: PlanSlot[], persons: Person[]): boolean {
  return slots.some((slot) =>
    (slot.meal === "lunch" || slot.meal === "dinner")
    && slot.recipeId && !slot.variants?.length && !slot.locked && !slot.skipped
    && groupPersons(presentPersons(persons, slot.day, slot.meal)).length > 1);
}

const tagsCache = new Map<string, Set<string>>();
export function recipeIngredientTags(recipe: Recipe): Set<string> {
  const cacheKey = recipe.id + "|" + (recipe.extraTags ?? []).join(",");
  const cached = tagsCache.get(cacheKey);
  if (cached) return cached;
  const tags = new Set<string>(recipe.extraTags ?? []);
  for (const ing of recipe.ingredients) {
    const def = ingredientById.get(ing.id);
    def?.tags.forEach((t) => tags.add(t));
  }
  tagsCache.set(cacheKey, tags);
  return tags;
}

const allergensCache = new Map<string, Set<string>>();
export function recipeAllergens(recipe: Recipe): Set<string> {
  const cached = allergensCache.get(recipe.id);
  if (cached) return cached;
  const out = new Set<string>();
  for (const ing of recipe.ingredients) {
    ingredientById.get(ing.id)?.allergens.forEach((a) => out.add(a));
  }
  allergensCache.set(recipe.id, out);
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
  const meta = recipe.customMeta;
  if (diets.has("vegan") && !isVegan(recipe)) return false;
  if (diets.has("vegetarian") && !isVegetarian(recipe) && !meta?.vegetarianTag) return false;
  if (diets.has("glutenFree") && !meta?.glutenFreeTag
    && (tags.has("gluten") || allergens.has("gluten"))) return false;
  if (diets.has("lactoseFree") && !meta?.lactoseFreeTag && tags.has("dairy")) return false;
  // CR26 hard constraints from the household book: incompatible members
  // never get the dish; a kids dish marked for one child is only theirs.
  if (meta) {
    const nameOf = (p: Person) => p.name.replace(/\s*\(demo\)/i, "").trim().toLowerCase();
    const firstOf = (p: Person) => nameOf(p).split(" ")[0];
    for (const p of persons) {
      if (meta.incompatibleMembers.some((n) =>
        n.trim().toLowerCase() === nameOf(p) || n.trim().toLowerCase() === firstOf(p))) {
        return false;
      }
    }
    const kidsMark = meta.kids.trim().toLowerCase();
    if (kidsMark && kidsMark !== "both") {
      const kidPersons = persons.filter((p) => p.diets.includes("kid"));
      if (kidPersons.length
        && !kidPersons.every((p) => firstOf(p) === kidsMark || nameOf(p) === kidsMark)) {
        return false;
      }
    }
  }
  if (diets.has("halal") && (tags.has("pork") || tags.has("alcohol"))) return false;
  if (diets.has("kosher")) {
    if (tags.has("pork") || tags.has("shellfish")) return false;
    if (tags.has("meat") && tags.has("dairy")) return false;
  }
  for (const p of persons) {
    // CR25 accepted-only eater: hard constraint, swaps included.
    if (p.acceptedOnly && p.acceptedRecipeIds?.length
      && !p.acceptedRecipeIds.includes(recipe.id)) return false;
    for (const a of p.allergies) if (allergens.has(a)) return false;
    for (const d of p.dislikes) {
      if (recipe.ingredients.some((i) => tokenMatchesIngredient(d, i.id))) return false;
    }
  }
  return true;
}

/** Pantry staples may repeat all week; "hero" ingredients may not.
 *  Field feedback 2026-12-27: every plan proposed broccoli — reuse
 *  scoring rewarded repeating the same hero vegetable. */
const STAPLES = new Set([
  "onion", "garlic", "olive_oil", "lemon", "butter", "flour", "sugar",
  "egg", "milk", "cream", "honey", "breadcrumbs", "soy_sauce",
  "curry_paste", "mustard", "ginger", "basil", "parsley", "canned_tomato",
]);

/** Ingredients that define a dish (biggest components), staples excluded. */
const heroCache = new Map<string, string[]>();
export function heroIngredients(recipe: Recipe): string[] {
  const cached = heroCache.get(recipe.id);
  if (cached) return cached;
  const heroes = recipe.ingredients
    .filter((i) => {
      if (STAPLES.has(i.id)) return false;
      const def = ingredientById.get(i.id);
      return def?.unit === "pc" ? i.qty >= 0.5 : i.qty >= 70;
    })
    .map((i) => i.id);
  heroCache.set(recipe.id, heroes);
  return heroes;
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

/** Kid-friendly dishes that are also real adult/family food: adults may
 *  choose them and the kids share the same preparation (CR15). */
const ADULT_FAMILY_DISHES = new Set([
  "spaghetti-bolognese", "pizza-margherita", "ham-pizza",
  "pesto-pea-penne", "schinkennudeln", "minestrone", "chicken-rice-soup",
  "penne-cream-ham", "roast-chicken-potatoes", "turkey-meatballs-penne",
  "chicken-schnitzel", "tomato-basil-spaghetti", "chicken-carrot-pilaf",
]);

export const UNAVAILABLE_OBJECTIVES: Objective[] = ["lowCost", "lowCal", "quick"];
/** CR24/CR26: no sourced prices in the catalogue (lowCost stays off);
 *  quick/lowCal only optimize when the household book declares
 *  prep_time/calories — and then only on those recipes, declared in UI. */
export function objectiveAvailable(
  objective: Objective,
  sourced?: { quick?: boolean; lowCal?: boolean },
): boolean {
  if (objective === "quick") return Boolean(sourced?.quick);
  if (objective === "lowCal") return Boolean(sourced?.lowCal);
  return !UNAVAILABLE_OBJECTIVES.includes(objective);
}
interface Weights { reuse: number; expiry: number; variety: number }
const WEIGHTS: Record<Objective, Weights> = {
  zeroWaste: { reuse: 3.2, expiry: 7, variety: 0.8 },
  lowCost:   { reuse: 2.2, expiry: 2.5, variety: 0.7 },
  lowCal:    { reuse: 1.0, expiry: 1.5, variety: 1.0 },
  balanced:  { reuse: 1.6, expiry: 2.5, variety: 2.2 },
  quick:     { reuse: 1.2, expiry: 2.0, variety: 1.0 },
};

export interface GenerateInput {
  persons: Person[];
  inventory: InventoryItem[];
  settings: PlanSettings;
  existing?: PlanSlot[]; // locked/skipped slots are preserved
  fixedMeals?: FixedMeal[]; // recurring habits, always respected
  today?: Date;
  /** CR25 history: dishes cooked last week are avoided. */
  avoidRecipeIds?: string[];
  /** CR25 weather: max temp °C per plan day (0 Mon..6 Sun) from MET
   *  Norway; null/absent = no weather influence, never invented. */
  weatherByDay?: (number | null)[];
  /** CR27 recipe pool; defaults to settings.recipeSource ?? "both". */
  recipeSource?: RecipeSourceMode;
}

export function recipeInSourceMode(recipe: Recipe, mode: RecipeSourceMode): boolean {
  if (mode === "mine") return recipe.source === "custom";
  if (mode === "database") return recipe.source !== "custom";
  return true;
}

function daysUntil(dateIso: string, today: Date): number {
  const d = new Date(dateIso + "T12:00:00");
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}


/* ---------------- CR25: inventory first ----------------
 * Rule: "prima finisci tutto quello che abbiamo a casa, poi compriamo".
 * Diagnosis of the old scoring: inventory only entered as a per-ingredient
 * urgency bonus (balanced: max ~2.5 points per ingredient, long-life 0.25),
 * with no quantities, no stock depletion during the week, and no penalty
 * for buying what is already at home. Sharing (+11.5), the meat nudge
 * (+15), randomness/affinity (~4.4) and the TheMealDB preference (+1.6)
 * routinely outvoted it; salmon expiring tomorrow could be ignored.
 * Now: stock lots with quantities and expiry urgency are consumed as the
 * plan is built, coverage is the primary score, and buying uncovered
 * ingredients is penalised. Staples are assumed at home and never bought. */

/** Assumed always at home: never on the shopping list, shown as a
 *  "check at home" note with the needed quantity instead. */
export const STAPLE_IDS = new Set([
  "spaghetti", "penne", "rice", "flour", "sugar", "garlic", "onion",
  "butter", "olive_oil", "breadcrumbs", "soy_sauce", "mustard",
  "curry_paste", "honey", "coffee", "tea", "salt", "black_pepper",
]);

export type InventoryTag = "expiredCheck" | "useSoon" | "useThisWeek" | "staple" | "normal";

/** Expiry tag for one inventory entry (CR25). Recently expired perishables
 *  are priority but flagged "check first" — never silently planned as safe. */
export function inventoryTag(item: InventoryItem, today = new Date()): InventoryTag {
  const id = item.ingredientId || recipeIdForInventoryName(item.name) || "";
  const days = daysUntil(item.expiresOn, today);
  if (days < 0) return item.location === "fridge" ? "expiredCheck" : "useSoon";
  if (STAPLE_IDS.has(id) || item.expiryBucket === "longLife") return "staple";
  if (days <= 3) return "useSoon";
  if (days <= 7) return "useThisWeek";
  return "normal";
}

/** CR44 substitute families: prosciutto crudo, prosciutto cotto and
 *  mortadella are DISTINCT ingredients end to end. A home lot may cover
 *  a different recipe ingredient only as a declared substitution,
 *  accounted on the true lot (never renamed to the recipe ingredient):
 *  crudo at home can cover a cotto recipe and vice versa, mortadella
 *  covers either prosciutto; provolone covers sliced cheese. */
export const SUBSTITUTES: Record<string, string[]> = {
  prosciutto: ["ham"], ham: ["prosciutto"],
  mortadella: ["ham", "prosciutto"], fleischwurst: ["ham", "mortadella"],
  salami: ["ham"], provolone: ["gouda"], emmental: ["gouda"], edam: ["gouda"],
};
export const SUBSTITUTE_FAMILY: Record<string, string> = Object.fromEntries(
  Object.entries(SUBSTITUTES).map(([k, v]) => [k, v[0]]));

/** Does this home lot cover a recipe need (exact, or declared substitute)? */
export function lotCovers(lot: { ingredientId: string }, needId: string): boolean {
  return lot.ingredientId === needId
    || (SUBSTITUTES[lot.ingredientId] ?? []).includes(needId);
}

/** Lots covering a need, exact ingredient first, then earliest expiry. */
export function lotsCovering<T extends StockLot>(lots: T[], needId: string): T[] {
  return lots.filter((l) => lotCovers(l, needId))
    .sort((a, b) => Number(a.ingredientId !== needId) - Number(b.ingredientId !== needId)
      || a.days - b.days);
}

export interface StockLot {
  itemId: string;
  ingredientId: string;
  name: string;
  qty: number;       // base units (g/ml/pc)
  remaining: number; // base units, mutated while planning
  expiresOn: string;
  days: number;      // days until expiry from `today`
  location: Location;
  tag: InventoryTag;
}

/** Resolve inventory entries to stock lots in base units. Free-text and
 *  catalogue names map to recipe ingredients when they coincide; unit
 *  mismatches that cannot be converted are reported as unmapped instead
 *  of being silently dropped. */
export function stockLots(
  inventory: InventoryItem[], today = new Date(),
): { lots: StockLot[]; unmapped: InventoryItem[] } {
  const lots: StockLot[] = [];
  const unmapped: InventoryItem[] = [];
  for (const item of inventory) {
    const rawId = item.ingredientId || recipeIdForInventoryName(item.name);
    // CR44: keep the lot's true identity (crudo stays crudo, mortadella
    // stays mortadella); substitution happens at allocation, declared.
    const id = rawId ?? recipeIdForInventoryName(item.name);
    const def = id
      ? ingredientById.get(id) ?? ingredientById.get(SUBSTITUTE_FAMILY[id] ?? "")
      : undefined;
    if (!id || !def) { unmapped.push(item); continue; }
    const baseQty = item.unit === "pack"
      ? item.qty * (item.packSize ?? def.packSize)
      : item.unit === def.unit ? item.qty : 0;
    if (!(baseQty > 0)) { unmapped.push(item); continue; }
    lots.push({
      itemId: item.id, ingredientId: id, name: item.name,
      qty: baseQty, remaining: baseQty, expiresOn: item.expiresOn,
      days: daysUntil(item.expiresOn, today), location: item.location,
      tag: inventoryTag(item, today),
    });
  }
  lots.sort((a, b) => a.days - b.days);
  return { lots, unmapped };
}

/** How much using this lot now is worth: this week >> next >> long life.
 *  Staples barely drive the menu (they are assumed present anyway). */
function urgencyWeight(lot: StockLot): number {
  if (STAPLE_IDS.has(lot.ingredientId)) return 0.12;
  if (lot.days <= 3) return 3;
  if (lot.days <= 7) return 2.2;
  if (lot.days <= 14) return 1.2;
  if (lot.days <= 30) return 0.7;
  return 0.45;
}

const PASTA_IDS = new Set(["spaghetti", "penne"]);
export function isPastaRecipe(recipe: Recipe): boolean {
  if (recipe.ingredients.some((i) => PASTA_IDS.has(i.id) && i.qty >= 50)) return true;
  return recipe.source === "custom"
    && /pasta|spaghetti|penne|tagliatelle|fusilli|rigatoni|maccheroni/i.test(recipe.names.en);
}
const NO_COOK_RE = /salad|wrap|sandwich|toast|roll|insalata|panino/i;
export function isNoCookRecipe(recipe: Recipe): boolean {
  return NO_COOK_RE.test(recipe.id) || NO_COOK_RE.test(recipe.names.en);
}
const HOT_DISH_RE = /soup|stew|curry|risotto|bake|quiche|chili|parmigiana|minestrone|zuppa|eintopf/i;
const COLD_DISH_RE = /salad|wrap|sandwich|toast|roll|bowl|insalata/i;
/** Fresh meat/fish: bought at the weekend shop, cooked by Tuesday. */
const FRESH_PROTEIN_IDS = new Set([
  "chicken_breast", "turkey_breast", "ground_beef",
  "salmon_fillet", "cod_fillet", "shrimp",
]);

export interface InventoryCoverage {
  /** % of the week's (non-staple) ingredient need covered from home,
   *  weighted in pack equivalents so units are comparable. */
  coveragePct: number;
  coveragePctWithStaples: number;
  entriesTotal: number;
  entriesUsed: number;
  entriesExhausted: number;
  urgentTotal: number;   // expiring within 7 days (or expired)
  urgentUsed: number;
  /** Urgent entries the plan does not use: "da usare subito". */
  toUseNow: { itemId: string; ingredientId: string; name: string; tag: InventoryTag; expiresOn: string;
    reason: "noRecipe" | "notChosen" }[];
  /** Recently expired perishables: "da controllare" before use. */
  toCheck: { itemId: string; ingredientId: string; name: string; expiresOn: string }[];
  /** Entries still untouched after the week: "still to use". */
  stillToUse: { itemId: string; ingredientId: string; name: string; expiresOn: string }[];
  /** Buying an ingredient already sufficiently stocked (must stay 0). */
  /** Urgent entries the plan uses, by their true name (CR44). */
  urgentUsedItems: { itemId: string; ingredientId: string; name: string; expiresOn: string }[];
  /** Declared substitutions: home lot X covers recipe ingredient Y. */
  substitutions: { needId: string; lotIngredientId: string; name: string; qty: number; unit: "g" | "ml" | "pc" }[];
  duplicateBuys: number;
  /** Buying a top-up of something partially stocked. */
  topUps: number;
  shoppingItems: number;
  stapleCheck: { ingredientId: string; needed: number; unit: "g" | "ml" | "pc" }[];
}

/** Measurable inventory-first outcome of a plan (CR25), shown in UI. */
export function inventoryCoverage(
  slots: PlanSlot[], persons: Person[], inventory: InventoryItem[],
  fixedMeals: FixedMeal[] = [], today = new Date(),
  recipeSource: RecipeSourceMode = "both",
): InventoryCoverage {
  const needed = computeNeeds(slots, persons, fixedMeals);
  const { lots, unmapped } = stockLots(inventory, today);
  const substitutions: InventoryCoverage["substitutions"] = [];
  // Allocate needs FIFO by expiry, staples assumed covered at home.
  let needEq = 0, coveredEq = 0, needEqAll = 0, coveredEqAll = 0;
  let duplicateBuys = 0, topUps = 0, shoppingItems = 0;
  const stapleCheck: InventoryCoverage["stapleCheck"] = [];
  for (const [id, need] of needed) {
    const def = ingredientById.get(id);
    if (!def || need <= 0) continue;
    const lotsFor = lotsCovering(lots, id);
    const stock = lotsFor.reduce((a, l) => a + l.qty, 0);
    let left = need;
    const takeFrom = (lot: StockLot, qty: number) => {
      if (qty <= 0) return;
      lot.remaining -= qty; left -= qty;
      if (lot.ingredientId !== id) {
        const hit = substitutions.find(
          (x) => x.needId === id && x.lotIngredientId === lot.ingredientId);
        if (hit) hit.qty = Math.round((hit.qty + qty) * 10) / 10;
        else substitutions.push({
          needId: id, lotIngredientId: lot.ingredientId, name: lot.name,
          qty: Math.round(qty * 10) / 10, unit: def.unit,
        });
      }
    };
    // CR43: share the need across urgent lots first (prosciutto cotto
    // AND crudo both enter the dish) instead of FIFO exhausting one.
    const urgentLots = lotsFor.filter((l) => l.days <= 7 && (l.ingredientId === id
        || ((id === "ham" || id === "prosciutto")
          && (l.ingredientId === "ham" || l.ingredientId === "prosciutto"))));
    if (urgentLots.length > 1) {
      const share = need / urgentLots.length;
      for (const lot of urgentLots) {
        takeFrom(lot, Math.min(left, lot.remaining, share));
      }
    }
    for (const lot of lotsFor) {
      if (left <= 0) break;
      takeFrom(lot, Math.min(left, lot.remaining));
    }
    const covered = need - left;
    needEqAll += need / def.packSize;
    coveredEqAll += (STAPLE_IDS.has(id) ? need : covered) / def.packSize;
    if (STAPLE_IDS.has(id)) {
      stapleCheck.push({ ingredientId: id, needed: Math.round(need * 10) / 10, unit: def.unit });
      continue;
    }
    needEq += need / def.packSize;
    coveredEq += covered / def.packSize;
    if (left > 0) {
      shoppingItems++;
      if (stock >= need) duplicateBuys++;
      else if (stock > 0) topUps++;
    }
  }
  const urgent = lots.filter((l) => l.days <= 7 && !STAPLE_IDS.has(l.ingredientId));
  const used = (l: StockLot) => l.remaining < l.qty - 1e-9;
  const brief = (l: StockLot) => ({
    itemId: l.itemId, ingredientId: l.ingredientId, name: l.name,
    tag: l.tag, expiresOn: l.expiresOn,
  });
  // CR44: complete urgent accounting — catalogue extras / unmapped items
  // expiring within 7 days are declared too, never silent.
  const unmappedBrief = unmapped.map((item) => ({
    itemId: item.id, ingredientId: item.ingredientId ?? "",
    name: item.name, tag: inventoryTag(item, today),
    expiresOn: item.expiresOn, days: daysUntil(item.expiresOn, today),
  })).filter((x) => !STAPLE_IDS.has(x.ingredientId));
  const urgentUnmapped = unmappedBrief.filter((x) => x.days <= 7);
  const reasonFor = (ingredientId: string) =>
    allRecipes().some((r) => recipeInSourceMode(r, recipeSource)
      && r.ingredients.some((i) => i.id === ingredientId
        || (SUBSTITUTES[ingredientId] ?? []).includes(i.id)))
      ? "notChosen" as const : "noRecipe" as const;
  return {
    coveragePct: needEq > 0 ? Math.round((100 * coveredEq) / needEq) : 100,
    coveragePctWithStaples: needEqAll > 0 ? Math.round((100 * coveredEqAll) / needEqAll) : 100,
    entriesTotal: lots.length + unmapped.length,
    entriesUsed: lots.filter(used).length,
    entriesExhausted: lots.filter((l) => l.remaining <= 1e-9).length,
    urgentTotal: urgent.length + urgentUnmapped.length,
    urgentUsed: urgent.filter(used).length,
    urgentUsedItems: urgent.filter(used).map((l) => ({
      itemId: l.itemId, ingredientId: l.ingredientId, name: l.name,
      expiresOn: l.expiresOn,
    })),
    substitutions,
    toUseNow: [
      ...urgent.filter((l) => !used(l) && l.tag !== "expiredCheck").map((l) => ({
        ...brief(l), reason: reasonFor(l.ingredientId),
      })),
      ...urgentUnmapped.filter((x) => x.tag !== "expiredCheck").map((x) => ({
        itemId: x.itemId, ingredientId: x.ingredientId, name: x.name,
        tag: x.tag, expiresOn: x.expiresOn, reason: reasonFor(x.ingredientId),
      })),
    ],
    toCheck: [
      ...lots.filter((l) => l.tag === "expiredCheck").map(brief),
      ...urgentUnmapped.filter((x) => x.tag === "expiredCheck").map((x) => ({
        itemId: x.itemId, ingredientId: x.ingredientId, name: x.name,
        tag: x.tag, expiresOn: x.expiresOn,
      })),
    ],
    stillToUse: [
      ...lots.filter((l) => !used(l) && l.days > 7).map(brief),
      ...unmappedBrief.filter((x) => x.days > 7).map((x) => ({
        itemId: x.itemId, ingredientId: x.ingredientId, name: x.name,
        tag: x.tag, expiresOn: x.expiresOn,
      })),
    ],
    duplicateBuys, topUps, shoppingItems,
    stapleCheck: stapleCheck.sort((a, b) => a.ingredientId.localeCompare(b.ingredientId)),
  };
}

const ASSEMBLY_RE = /wrap|taco|fajita|pizza|burrito|bowl|piadina|quesadilla|burger|hot-dog/;

export function generatePlan(input: GenerateInput): PlanSlot[] {
  const { persons, inventory, settings } = input;
  const today = input.today ?? new Date();
  const w = WEIGHTS[settings.objective];
  const vegDaySet = new Set([1, 3, 5, 0, 2, 4, 6].slice(0, settings.vegetarianDays));

  const { lots: baseLots } = stockLots(inventory, today);
  const expiring = new Map<string, number>(); // ingredientId -> urgency 0..1 (legacy reliefs)
  for (const lot of baseLots) {
    const urgency = lot.days <= 0 ? 1 : lot.days <= 2 ? 0.9 : lot.days <= 5 ? 0.6 : lot.days <= 10 ? 0.3 : 0.1;
    expiring.set(lot.ingredientId, Math.max(expiring.get(lot.ingredientId) ?? 0, urgency));
  }
  const avoid = new Set(input.avoidRecipeIds ?? []);
  const sourceMode: RecipeSourceMode = input.recipeSource ?? settings.recipeSource ?? "both";

  const meals: MealType[] = settings.includeSnack
    ? ["breakfast", "lunch", "snack", "dinner"]
    : ["breakfast", "lunch", "dinner"];

  const preserved = new Map<string, PlanSlot>();
  for (const s of input.existing ?? []) {
    if (s.locked || s.skipped) preserved.set(`${s.day}-${s.meal}`, s);
  }

  const hasBook = allRecipes().filter((r) => r.source === "custom" && r.mealTypes.includes("dinner")).length >= 6;
  const hasKids = persons.some((p) => p.diets.includes("kid"));
  const candidateCache = new Map<string, Recipe[]>();
  let best: { slots: PlanSlot[]; score: number } | null = null;
  const iterations = 24;
  // Per-seed recipe affinity: regenerating (seed+1) genuinely reshuffles
  // which good recipes win, instead of converging on the same optimum.
  const affinityRand = mulberry32(settings.seed * 2654435761);
  const affinitySeed = new Map(allRecipes().map((r) => [r.id, affinityRand()]));
  // Affinity differs per profile group, otherwise every group converges
  // on the same "optimal" dish and variants collapse into one.
  const affinityFor = (groupKey: string, recipeId: string) => {
    let h = settings.seed;
    const str = groupKey + ":" + recipeId;
    for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
    // CR15 cook-less: affinity is mostly shared, so compatible groups
    // converge on the same dish instead of each cooking their own.
    return ((Math.abs(h) % 1000) / 1000) * 0.35 + (affinitySeed.get(recipeId) ?? 0) * 2;
  };

  for (let iter = 0; iter < iterations; iter++) {
    const rand = mulberry32(settings.seed * 1000 + iter * 7919);
    const slots: PlanSlot[] = [];
    const usedIngredients = new Map<string, number>();
    // Variety is tracked PER diet-profile group: the reported week, another's
    // week and the kids' week must each be varied on their own.
    const groupUsedRecipes = new Map<string, Map<string, number>>();
    const groupHeroUse = new Map<string, Map<string, number>>();
    const groupProteinUse = new Map<string, Map<string, number>>();
    const groupCuisineUse = new Map<string, Map<string, number>>();
    const groupMeatDinners = new Map<string, number>();
    const groupPrevDinner = new Map<string, { protein: string; cuisine: string }>();
    let leftoverCount = 0;
    // with a household book, the database only brings one or two new ideas
    const newIdeas = new Set<string>();
    let prevDayVariants: { variants: MealVariant[]; from: { day: number; meal: MealType } }[] = [];
    let todayCookedVariants: { variants: MealVariant[]; from: { day: number; meal: MealType } }[] = [];
    // CR15: recipes already COOKED this week (any group, any meal).
    // Cooking the same dish twice is the worst outcome — leftovers are
    // the only sanctioned repeat.
    const cookedRecipes = new Map<string, number>();
    const lastLeftoverDay = new Map<string, number>();
    let totalScore = 0;
    // CR25 stock, consumed as the week is built (FIFO by expiry).
    const lots: StockLot[] = baseLots.map((l) => ({ ...l }));
    const usableLots = (id: string, day: number) =>
      lotsCovering(lots, id).filter((l) => l.remaining > 0 && l.days >= day - 1);
    const deductStock = (id: string, qty: number, day: number) => {
      let left = qty;
      const urgentLots = usableLots(id, day).filter((l) => l.days <= 7 && (l.ingredientId === id
        || ((id === "ham" || id === "prosciutto")
          && (l.ingredientId === "ham" || l.ingredientId === "prosciutto"))));
      if (urgentLots.length > 1) {
        const share = qty / urgentLots.length;
        for (const lot of urgentLots) {
          const take = Math.min(left, lot.remaining, share);
          lot.remaining -= take; left -= take;
        }
      }
      for (const lot of usableLots(id, day)) {
        const take = Math.min(left, lot.remaining);
        lot.remaining -= take;
        left -= take;
        if (left <= 0) break;
      }
    };
    const deductRecipe = (r: Recipe, servings: number, day: number) => {
      for (const i of r.ingredients) deductStock(i.id, i.qty * servings, day);
    };
    // Fixed breakfasts and fixed meals eat from stock first.
    for (const person of persons) {
      let mornings = 0;
      for (let day = 0; day < 7; day++) if (isPresent(person, day, "breakfast")) mornings++;
      for (const item of breakfastItems(person)) {
        deductStock(item.ingredientId, item.qty * adultEquivalent(person.age) * mornings, 0);
      }
    }
    for (const fixed of input.fixedMeals ?? []) {
      const servings = servingsFor(persons, fixed.day, fixed.meal);
      for (const item of fixedMealItems(fixed)) {
        deductStock(item.ingredientId, item.qty * servings, weekPos(fixed.day, fixed.meal));
      }
    }
    /** CR25 primary score: how much of this dish is already at home,
     *  weighted by quantity covered and expiry urgency, minus a penalty
     *  for the part that must be bought. */
    const inventoryScore = (r: Recipe, servings: number, day: number): number => {
      let impTotal = 0, coveredScore = 0, uncoveredImp = 0, exhaustBonus = 0, urgentFirstUse = 0;
      const heroes = new Set(heroIngredients(r));
      for (const i of r.ingredients) {
        const need = i.qty * servings;
        if (need <= 0) continue;
        const imp = heroes.has(i.id) || BASE_INGREDIENTS.has(i.id) ? 1
          : STAPLE_IDS.has(i.id) ? 0.25 : 0.6;
        impTotal += imp;
        let left = need, covered = 0, weighted = 0;
        for (const lot of usableLots(i.id, day)) {
          const take = Math.min(left, lot.remaining);
          covered += take;
          weighted += take * urgencyWeight(lot);
          if (take > 0 && lot.remaining - take <= 1e-9 && lot.days <= 7
            && !STAPLE_IDS.has(i.id)) exhaustBonus += 2;
          // CR43: an untouched urgent lot (prosciutto crudo expiring
          // this week) must enter the plan: first use wins over
          // variety/frequency nudges, declared via lot name in UI.
          if (take > 0 && lot.days <= 7 && lot.remaining >= lot.qty - 1e-9
            && !STAPLE_IDS.has(i.id)) urgentFirstUse += 15;
          left -= take;
          if (left <= 0) break;
        }
        if (covered > 0) {
          coveredScore += imp * (covered / need) * (0.5 + weighted / covered);
        }
        uncoveredImp += imp * (left / need);
      }
      if (!impTotal) return 0;
      // CR40: scaled so home stock beats frequency/sharing/meat
      // nudges (each <= ~18): a dish built from expiring home
      // ingredients must win over a marginally more varied one.
      return 26 * (coveredScore / impTotal)
        - 16 * (uncoveredImp / impTotal)
        + Math.min(10, exhaustBonus) + Math.min(50, urgentFirstUse);
    };
    // CR25 family rules tracked per group / week.
    const groupPastaSlots = new Map<string, number>();
    const groupDishSlots = new Map<string, Map<string, number>>();
    let freshDinnerSlots = 0;

    const bump = (outer: Map<string, Map<string, number>>, key: string, id: string) => {
      const inner = outer.get(key) ?? new Map<string, number>();
      inner.set(id, (inner.get(id) ?? 0) + 1);
      outer.set(key, inner);
    };
    const noteUse = (groupKey: string, r: Recipe) => {
      bump(groupUsedRecipes, groupKey, r.id);
      bump(groupDishSlots, groupKey, r.id);
      if (isPastaRecipe(r)) {
        groupPastaSlots.set(groupKey, (groupPastaSlots.get(groupKey) ?? 0) + 1);
      }
      for (const i of r.ingredients) usedIngredients.set(i.id, (usedIngredients.get(i.id) ?? 0) + 1);
      for (const h of heroIngredients(r)) bump(groupHeroUse, groupKey, h);
      bump(groupProteinUse, groupKey, r.mainProtein);
      bump(groupCuisineUse, groupKey, r.cuisine);
    };

    for (const row of WEEK_ROWS) {
      const day = row.day;
      const dayProteinByGroup = new Map<string, string>();
      for (const meal of meals.filter((m) => row.meals.includes(m))) {
        const key = `${day}-${meal}`;
        const pos = weekPos(day, meal);
        if (servingsFor(persons, day, meal) <= 0) {
          slots.push({ day, meal, recipeId: null, locked: false, skipped: true, servingsOverride: null, leftover: false });
          continue;
        }
        // Habitual breakfast: fixed per person, never varied/planned.
        if (meal === "breakfast") {
          slots.push({ day, meal, recipeId: null, locked: true, skipped: false, servingsOverride: null, leftover: false, fixedBreakfast: true });
          continue;
        }
        // Recurring fixed meal (e.g. Saturday frozen pizza): respected as-is,
        // one shared habit — not split into variants.
        const fixed = (input.fixedMeals ?? []).find((f) => f.day === day && f.meal === meal);
        if (fixed) {
          slots.push({ day, meal, recipeId: null, locked: true, skipped: fixed.preset === "eatingOut", servingsOverride: null, leftover: fixed.preset === "leftovers", fixedMealId: fixed.id });
          // Fixed meals are never a leftover source and never overwritten.
          continue;
        }
        const keep = preserved.get(key);
        if (keep) {
          slots.push({ ...keep });
          for (const v of slotVariants(keep, persons)) {
            const r = allRecipes().find((x) => x.id === v.recipeId);
            if (!r) continue;
            const gk = groupPersons(persons.filter((p) => v.personIds.includes(p.id)))[0]?.key ?? "standard";
            noteUse(gk, r);
            if (meal === "dinner" && hasMeat(r)) {
              groupMeatDinners.set(gk, (groupMeatDinners.get(gk) ?? 0) + 1);
            }
          }
          for (const v of slotVariants(keep, persons)) {
            if (!v.leftover) cookedRecipes.set(v.recipeId, (cookedRecipes.get(v.recipeId) ?? 0) + 1);
            const r = allRecipes().find((x) => x.id === v.recipeId);
            if (r) deductRecipe(r, variantServings(keep, v, persons), pos);
          }
          if (meal === "lunch" || meal === "dinner") {
            todayCookedVariants.push({ variants: slotVariants(keep, persons), from: { day, meal } });
          }
          continue;
        }

        // CR29: manually pinned dishes survive regeneration; the rest
        // of the meal/week is planned around them (stock, leftovers,
        // frequencies all count the pin).
        const existingSlot = (input.existing ?? [])
          .find((x) => x.day === day && x.meal === meal);
        const pinned = existingSlot
          ? slotVariants(existingSlot, persons).filter((v) => v.manual && !v.leftover)
          : [];
        const pinnedPersonIds = new Set(pinned.flatMap((v) => v.personIds));
        // CR11: one dish per diet-profile group present at this meal.
        const groups = groupPersons(presentPersons(persons, day, meal)
          .filter((p) => !pinnedPersonIds.has(p.id)));
        const variants: MealVariant[] = [];
        const chosenRecipes: Recipe[] = [];
        for (const pin of pinned) {
          const r = allRecipes().find((x) => x.id === pin.recipeId);
          if (!r) continue;
          const eaters = persons.filter((p) => pin.personIds.includes(p.id)
            && isPresent(p, day, meal));
          if (!eaters.length) continue;
          const variant = { ...pin, personIds: eaters.map((p) => p.id) };
          variants.push(variant);
          chosenRecipes.push(r);
          const gk = groupPersons(eaters)[0]?.key ?? "standard";
          noteUse(gk, r);
          deductRecipe(r, eaters.reduce((a, p) => a + adultEquivalent(p.age), 0), pos);
          if (meal === "dinner") {
            groupPrevDinner.set(gk, { protein: r.mainProtein, cuisine: r.cuisine });
            if (hasMeat(r)) {
              groupMeatDinners.set(gk, (groupMeatDinners.get(gk) ?? 0) + 1);
            }
          }
        }

        for (const group of groups) {
          const gk = group.key;
          const diets = new Set(group.diets);
          const kidGroup = diets.has("kid");
          const lowMeatGroup = diets.has("lowMeat");
          const highProteinGroup = diets.has("highProtein");
          const lowCalGroup = diets.has("lowCal");
          const unrestricted = group.diets.length === 0;

          // Planned leftovers (CR15+CR19): only from the PREVIOUS day.
          // Same-day lunch -> dinner leftovers are forbidden.
          const leftoverOptions = pos > 0 && (meal === "lunch" || meal === "dinner")
            ? prevDayVariants : [];
          const leftoverSource = leftoverOptions.length
            ? {
                variants: leftoverOptions.flatMap((x) => x.variants.map((v) => ({ ...v, leftoverFrom: x.from }))),
                from: leftoverOptions[0].from,
              }
            : null;
          if (leftoverSource && leftoverCount < 5
            && (lastLeftoverDay.get(gk) ?? -9) < pos - 1) {
            const options = leftoverSource.variants
              .filter((v) => !v.leftover)
              .map((v) => ({ v, r: allRecipes().find((x) => x.id === v.recipeId) }))
              // CR38: leftovers only for a group overlapping the source
              // eaters — never a dish cooked for somebody else entirely.
              .filter(({ v }) => v.personIds.some((id) =>
                group.persons.some((p) => p.id === id)))
              .filter(({ r }) => r?.leftover && recipeInSourceMode(r, sourceMode)
                && recipeAllowed(r, group.persons)
                && (!kidGroup || r.kidFriendly)
                && !variants.some((x) => x.recipeId === r.id && x.leftover))
              .sort((a, b) => {
                const cross = (x: typeof a) =>
                  x.v.personIds.some((id) => group.persons.some((p) => p.id === id)) ? 0 : 1;
                return cross(b) - cross(a);
              });
            const pick = options[0];
            if (pick?.r) {
              const crossGroup = !pick.v.personIds.some(
                (id) => group.persons.some((p) => p.id === id));
              // Adults rarely want the kids' leftover tomato rice.
              const fromKids = pick.v.personIds.every((id) =>
                persons.find((p) => p.id === id)?.diets.includes("kid"));
              // CR25: lunch is leftovers (or no-cook) by default; the same
              // main protein two dinners in a row is avoided.
              const prevDinner = groupPrevDinner.get(gk);
              const proteinRepeat = meal === "dinner" && prevDinner
                && prevDinner.protein === pick.r.mainProtein;
              const pTake = proteinRepeat ? 0.05
                : crossGroup && fromKids && !kidGroup
                  && !ADULT_FAMILY_DISHES.has(pick.r.id) ? 0.2
                : crossGroup ? 0.95
                : meal === "lunch" ? 0.95
                : settings.objective === "zeroWaste" ? 0.9
                : 0.75;
              if (rand() < pTake) {
                variants.push({
                  personIds: group.persons.map((p) => p.id),
                  recipeId: pick.r.id, leftover: true,
                  leftoverFrom: pick.v.leftoverFrom ?? leftoverSource.from,
                });
                chosenRecipes.push(pick.r);
                noteUse(gk, pick.r);
                deductRecipe(pick.r, groupServings(group), pos);
                totalScore += 16; // zero cooking beats a new preparation
                leftoverCount++;
                lastLeftoverDay.set(gk, pos);
                continue;
              }
            }
          }

          const candKey = [meal, gk, vegDaySet.has(day)].join("|");
          let candidates = candidateCache.get(candKey);
          if (!candidates) {
            candidates = allRecipes().filter(
              (r) => r.mealTypes.includes(meal) && recipeInSourceMode(r, sourceMode)
                && recipeAllowed(r, group.persons)
                // CR26: monthly/yearly book dishes cooked last plan are
                // hard-excluded, not just penalised.
                && !(avoid.has(r.id) && r.customMeta
                  && r.customMeta.frequencyTime !== "w"),
            );
            // Dieta bambino applies to the kids' variant only, not the meal.
            // Strict (CR13): kids only ever get audited kid-friendly dishes,
            // leftovers included — no fallback to adult food.
            if (kidGroup) {
              const kidOk = candidates.filter((r) => r.kidFriendly);
              if (kidOk.length) candidates = kidOk;
            }
            if (vegDaySet.has(day) && (meal === "lunch" || meal === "dinner")) {
              const veg = candidates.filter(isVegetarian);
              if (veg.length) candidates = veg;
            }
            // CR24: no sourced minutes/kcal, so no time/calorie filter.
            void lowCalGroup;
            candidateCache.set(candKey, candidates);
          }
          if (!candidates.length) continue;

          let chosen: Recipe | null = null;
          let chosenScore = -Infinity;
          const meatDinners = groupMeatDinners.get(gk) ?? 0;
          const prev = groupPrevDinner.get(gk);
          for (const r of candidates) {
            // CR25: inventory coverage is the primary criterion; local
            // and TheMealDB recipes compete on what is at home.
            let score = inventoryScore(r, groupServings(group), pos)
              * (settings.objective === "zeroWaste" ? 1.7 : 1)
              + rand() * 2.4 + affinityFor(gk, r.id);
            if (avoid.has(r.id)) score -= 70; // cooked last week (CR40 scale)
            const rating = settings.ratings?.[r.id];
            if (rating) score += rating > 0 ? 10 : -60;
            if (hasBook && r.source !== "custom" && meal === "dinner") {
              if (newIdeas.size >= 2 && !newIdeas.has(r.id)) score -= 100;
              else if (!newIdeas.size) score += 22;
            }
            // Children: dishes everyone assembles from a common base.
            if (hasKids && meal === "dinner" && ASSEMBLY_RE.test(r.id)) score += 5;
            // CR26: the household book is the primary pool.
            if (r.source === "custom") {
              score += 18;
              const meta = r.customMeta!;
              // Frequency cap from the book (batch+leftover counting is
              // approximated by dish slots; m/y dishes in last week's
              // plan are not proposed again — history is one plan deep).
              if (meta.frequencyTime === "w"
                && (groupDishSlots.get(gk)?.get(r.id) ?? 0) >= meta.frequencyNum) score -= 80;
              if (meta.frequencyTime !== "w" && avoid.has(r.id)) score -= 90;
              if (meta.noIngredients) score -= 14; // CR40: blind to home stock
              if (meta.quick && meal === "lunch") score += 4;
              // Sourced time/kcal from the book only (CR24/CR26).
              if (settings.objective === "quick" && r.minutes != null) {
                score += Math.max(0, 12 - r.minutes / 5);
              }
              if (settings.objective === "lowCal" && r.kcal != null) {
                score += Math.max(0, 12 - r.kcal / 60);
              }
            }
            // CR25 lunch = leftovers or no-cook; fresh-cooked lunch is
            // the exception, not the default.
            if (meal === "lunch" && !isNoCookRecipe(r)) score -= 18;
            // CR25 max 5 from-scratch dinner batches a week (+ fixed pizza).
            if (meal === "dinner" && freshDinnerSlots >= 5
              && !chosenRecipes.some((c) => c.id === r.id)) score -= 45;
            // CR25 pasta max 3 slots/person/week, leftovers included.
            if (isPastaRecipe(r) && (groupPastaSlots.get(gk) ?? 0) >= 3) score -= 60;
            // Same dish never in 3+ slots for a group (batch+leftover = 2).
            if ((groupDishSlots.get(gk)?.get(r.id) ?? 0) >= 2) score -= 60;
            // Fresh meat/fish bought at the weekend: cooked by Tuesday,
            // never Wed-Fri (freezer stock is exempt, it is not fresh).
            if (((day >= 2 && day <= 4) || pos === 7) && (r.ingredients.some((i) =>
              FRESH_PROTEIN_IDS.has(i.id)
              && !lotsCovering(lots, i.id).some(
                (l) => l.remaining > 0 && (l.location === "freezer" || l.days >= pos - 1)))
              || (r.source === "custom" && (r.mainProtein === "meat" || r.mainProtein === "fish")
                && !r.ingredients.length))) score -= 35;
            // Little cooking time on working days (Mon-Fri).
            if (day <= 4 && meal === "dinner" && settings.maxWeekdayMinutes <= 45) {
              if (LONG_RECIPES.has(r.id)) score -= 30;
              else if (r.source === "themealdb") score -= 6; // unknown time
            }
            // Weather (MET Norway, when available): hot -> cold dishes,
            // cold -> hot dishes. No data, no influence.
            const temp = input.weatherByDay?.[day];
            if (temp != null && (meal === "lunch" || meal === "dinner")) {
              const label = r.id + " " + r.names.en;
              const declared = r.customMeta?.temperature;
              if (temp >= 26) score += declared === "COLD" ? 8 : declared === "WARM" ? -8
                : COLD_DISH_RE.test(label) ? 6 : HOT_DISH_RE.test(label) ? -6 : 0;
              else if (temp <= 8) score += declared === "WARM" ? 8 : declared === "COLD" ? -6
                : HOT_DISH_RE.test(label) ? 6 : COLD_DISH_RE.test(label) ? -4 : 0;
            }
            // CR15 cook-less, worst case first: this dish was already
            // cooked this week for someone/some meal. Cooking it again
            // instead of sharing it then (or eating its leftovers) is
            // nearly forbidden — a different dish always wins.
            const cookedBefore = cookedRecipes.get(r.id) ?? 0;
            if (cookedBefore > 0 && !chosenRecipes.some((c) => c.id === r.id)) {
              score -= (meal === "snack" ? 14 : 90) * cookedBefore;
            }
            // Sandwich/burger material: fine at lunch, not a cooked dinner.
            if (r.fastFood) score -= meal === "dinner" ? 16 : 4;
            // Adults do not eat the kids' menu just to save a pan: a
            // kid dish only wins for adults when it is a real family
            // dish everyone eats (bolognese, pizza, pesto penne...),
            // in which case the kids can share that preparation.
            if (!kidGroup && r.kidFriendly && meal === "dinner"
              && !ADULT_FAMILY_DISHES.has(r.id)) score -= 7;
            // Reuse bonus ONLY for staples / expiring stock (CR5 lesson).
            let reuse = 0;
            for (const i of r.ingredients) {
              if (usedIngredients.has(i.id) && (STAPLES.has(i.id) || (expiring.get(i.id) ?? 0) >= 0.6)) reuse++;
            }
            score += w.reuse * (reuse / Math.max(1, r.ingredients.length)) * 2;
            let expiry = 0;
            for (const i of r.ingredients) expiry += expiring.get(i.id) ?? 0;
            score += w.expiry * expiry;
            // Variety per group (CR5): same recipe is a last resort, hero
            // ingredient max ~2×/week unless expiring (zero-waste relief).
            const recipeUsed = groupUsedRecipes.get(gk)?.get(r.id) ?? 0;
            if (recipeUsed > 0) {
              const scale = 1;
              score -= (meal === "snack" ? recipeUsed * 3 : 7 + (recipeUsed - 1) * 18) * scale;
            }
            for (const h of heroIngredients(r)) {
              const used = groupHeroUse.get(gk)?.get(h) ?? 0;
              if (used >= 2) {
                // CR25: variety yields to using up stocked heroes.
                const urgency = expiring.get(h) ?? 0;
                const stocked = usableLots(h, pos).length > 0;
                const relief = stocked && urgency >= 0.6 ? 0.3
                  : settings.objective === "zeroWaste" ? 1 - urgency * 0.5 : 1;
                score -= (used - 1) * (used - 1) * 22 * relief;
              }
            }
            const proteinUsed = groupProteinUse.get(gk)?.get(r.mainProtein) ?? 0;
            if (proteinUsed >= 3) score -= (proteinUsed - 2) * 3;
            const cuisineUsed = groupCuisineUse.get(gk)?.get(r.cuisine) ?? 0;
            if (cuisineUsed >= 4) score -= (cuisineUsed - 3) * 2;
            if (prev && r.mainProtein === prev.protein && meal === "dinner") score -= 14;
            if (meal === "dinner" && dayProteinByGroup.get(gk) === r.mainProtein) score -= 3.5;
            if (prev && r.cuisine === prev.cuisine && meal === "dinner") score -= 0.8;
            void highProteinGroup; // no sourced protein data (CR24)
            for (const person of group.persons) {
              for (const like of person.likes) {
                if (r.ingredients.some((i) => tokenMatchesIngredient(like, i.id))) score += 0.8;
              }
            }
            if (kidGroup) {
              score += r.kidFriendly ? 6 : -6;
              const strong = ["curry_paste", "sauerkraut", "olives", "feta", "shrimp", "pork_sausage"];
              if (r.ingredients.some((i) => strong.includes(i.id))) score -= 4;
            }
            // Low-meat group: meat is the exception, not the default —
            // tasty fish/egg/legume/dairy dishes win most of the week.
            if (hasMeat(r)) {
              if (lowMeatGroup) {
                score -= meal === "dinner" ? (meatDinners >= 2 ? 14 : 3.2) : 3.2;
              } else if (unrestricted && meal === "dinner") {
                // No constraints: real meat belongs in the week. Nudge
                // towards 2–3 meat dinners instead of accidental veg-only.
                score += meatDinners < 2 ? 15 : meatDinners < 3 ? 5 : -1.5;
              } else if (unrestricted && meal === "lunch") {
                score += 0.6;
              }
            }
            // Shared base with the variants already chosen for this meal:
            // one pot of pasta/rice/potatoes, different proteins on top.
            // A bonus, never a straitjacket — a bad dish stays bad.
            if (chosenRecipes.length) {
              // CR15: same dish as another group at THIS meal = one
              // preparation for everyone. The strongest bonus in the
              // optimizer, short of hard diet constraints (candidates
              // are already filtered for this group).
              if (variants.some((v) => v.recipeId === r.id && !v.leftover)) {
                // Adults sharing beats almost everything except the
                // standard adult's meat dinners; kids joining the
                // adults' family dish is welcome, not forced.
                score += meal === "snack" ? 5 : kidGroup ? 9 : 11.5;
              } else if (variants.some((v) => v.recipeId === r.id && v.leftover)) {
                score -= 40; // fresh-cooking what another group eats as leftovers
              }
              const shared = new Set<string>();
              for (const c of chosenRecipes) {
                for (const i of r.ingredients) {
                  if (BASE_INGREDIENTS.has(i.id) && c.ingredients.some((x) => x.id === i.id)) {
                    shared.add(i.id);
                  }
                }
              }
              score += Math.min(3, shared.size) * 2.1;
              // CR25 vegetarian swap on the same base: same sauce/rice/
              // tray as the non-vegetarian dish, not a separate meal.
              const vegSwap = chosenRecipes.some((c) => isVegetarian(c) !== isVegetarian(r));
              if (vegSwap) {
                const sharedAll = new Set<string>();
                for (const c of chosenRecipes) {
                  for (const i of r.ingredients) {
                    if (!FRESH_PROTEIN_IDS.has(i.id)
                      && c.ingredients.some((x) => x.id === i.id)) sharedAll.add(i.id);
                  }
                }
                score += Math.min(12, sharedAll.size * 3);
              }
              if (chosenRecipes.some((c) => c.cuisine === r.cuisine)) score += 0.4;
              // Same protein, different dish: still two pans — mild
              // penalty only, cook-less sharing already won above.
              if (chosenRecipes.some((c) => c.id !== r.id && c.mainProtein === r.mainProtein)) score -= 2.5;
            }
            if (score > chosenScore) { chosenScore = score; chosen = r; }
          }
          const r = chosen!;
          if (meal === "lunch") dayProteinByGroup.set(gk, r.mainProtein);
          variants.push({ personIds: group.persons.map((p) => p.id), recipeId: r.id });
          chosenRecipes.push(r);
          if (hasBook && r.source !== "custom" && meal === "dinner") newIdeas.add(r.id);
          noteUse(gk, r);
          deductRecipe(r, groupServings(group), pos);
          totalScore += chosenScore;
          if (meal === "dinner") {
            groupPrevDinner.set(gk, { protein: r.mainProtein, cuisine: r.cuisine });
            if (hasMeat(r)) groupMeatDinners.set(gk, meatDinners + 1);
          }
        }

        if (!variants.length) {
          slots.push({ day, meal, recipeId: null, locked: false, skipped: true, servingsOverride: null, leftover: false });
          // Fixed meals are never a leftover source and never overwritten.
          continue;
        }
        // Same dish chosen for two groups = one preparation: merge them.
        const merged: MealVariant[] = [];
        for (const v of variants) {
          const twin = merged.find((m) => m.recipeId === v.recipeId
            && Boolean(m.leftover) === Boolean(v.leftover)
            && m.leftoverFrom?.day === v.leftoverFrom?.day
            && m.leftoverFrom?.meal === v.leftoverFrom?.meal);
          if (twin) twin.personIds = [...twin.personIds, ...v.personIds];
          else merged.push({ ...v, personIds: [...v.personIds] });
        }
        slots.push({
          day, meal, recipeId: merged[0].recipeId, variants: merged,
          locked: false, skipped: false, servingsOverride: null,
          leftover: merged.some((v) => v.leftover),
        });
        for (const v of merged) {
          if (!v.leftover) cookedRecipes.set(v.recipeId, (cookedRecipes.get(v.recipeId) ?? 0) + 1);
        }
        if (meal === "dinner" && merged.some((v) => !v.leftover)) freshDinnerSlots++;
        // Cook-less at iteration level: each distinct fresh preparation
        // costs, otherwise more variants always sum to a higher score.
        totalScore -= 14 * new Set(merged.filter((v) => !v.leftover).map((v) => v.recipeId)).size;
        if (meal === "lunch" || meal === "dinner") {
          todayCookedVariants.push({ variants: merged, from: { day, meal } });
        }
      }
      prevDayVariants = todayCookedVariants;
      todayCookedVariants = [];
    }
    // CR25: an urgent lot left untouched all week is a failed plan.
    for (const lot of lots) {
      if (lot.days <= 7 && !STAPLE_IDS.has(lot.ingredientId)
        && lot.remaining >= lot.qty - 1e-9) {
        totalScore -= settings.objective === "zeroWaste" ? 45 : 22;
      }
    }
    // CR24: budget cannot pressure the plan without real retailer prices.

    if (!best || totalScore > best.score) best = { slots, score: totalScore };
  }
  return repairLeftovers(best!.slots, persons).slots;
}

export interface ShoppingItem {
  ingredientId: string;
  needed: number;
  fromInventory: number;
  toBuy: number;
  packs: number;
  packSize: number;
  unit: "g" | "ml" | "pc";
  leftoverQty: number;
  category: string;
  /** CR44 declared substitutions covering part of this need from home. */
  substitutions?: { ingredientId: string; name: string; qty: number }[];
}

export function slotServings(slot: PlanSlot, persons: Person[]): number {
  if (slot.skipped || (!slot.recipeId && !slot.variants?.length)) return 0;
  return slot.servingsOverride ?? servingsFor(persons, slot.day, slot.meal);
}

/** Total ingredient need of the week (recipes + fixed breakfasts/meals). */
export function computeNeeds(
  slots: PlanSlot[], persons: Person[], fixedMeals: FixedMeal[] = [],
): Map<string, number> {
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
    // CR18: fixed meals always contribute their products, even if a stale
    // saved plan still shows another dish in that slot.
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
  // Every variant's ingredients, portioned for its own group (CR11).
  for (const slot of slots) {
    if (slot.skipped) continue;
    if (fixedMeals.some((f) => f.day === slot.day && f.meal === slot.meal)) continue;
    for (const variant of slotVariants(slot, persons)) {
      const servings = variantServings(slot, variant, persons);
      if (!servings) continue;
      const recipe = allRecipes().find((r) => r.id === variant.recipeId);
      if (!recipe) continue;
      for (const ing of recipe.ingredients) {
        needed.set(ing.id, (needed.get(ing.id) ?? 0) + ing.qty * servings);
      }
    }
  }
  return needed;
}

/** Staples needed this week: assumed at home, never bought (CR25) —
 *  shown as a "check at home" note with quantities. */
export function stapleNeeds(
  slots: PlanSlot[], persons: Person[], fixedMeals: FixedMeal[] = [],
): { ingredientId: string; needed: number; unit: "g" | "ml" | "pc" }[] {
  return [...computeNeeds(slots, persons, fixedMeals).entries()]
    .filter(([id]) => STAPLE_IDS.has(id))
    .map(([ingredientId, needed]) => ({
      ingredientId, needed: Math.round(needed * 10) / 10,
      unit: ingredientById.get(ingredientId)!.unit,
    }))
    .sort((a, b) => a.ingredientId.localeCompare(b.ingredientId));
}

export function buildShoppingList(
  slots: PlanSlot[],
  persons: Person[],
  inventory: InventoryItem[],
  fixedMeals: FixedMeal[] = [],
): ShoppingItem[] {
  const needed = computeNeeds(slots, persons, fixedMeals);
  const lots = stockLots(inventory).lots.map((l) => ({ ...l }));
  const items: ShoppingItem[] = [];
  for (const [ingredientId, need] of needed) {
    if (STAPLE_IDS.has(ingredientId)) continue; // assumed at home (CR25)
    const def = ingredientById.get(ingredientId);
    if (!def) continue;
    // CR44: allocate exact lots first, then declared substitutes,
    // consuming the true lot so it is never double-counted.
    let left = need;
    const substitutions: NonNullable<ShoppingItem["substitutions"]> = [];
    for (const lot of lotsCovering(lots, ingredientId)) {
      if (left <= 0) break;
      const take = Math.min(left, lot.remaining);
      if (take <= 0) continue;
      lot.remaining -= take; left -= take;
      if (lot.ingredientId !== ingredientId) {
        substitutions.push({
          ingredientId: lot.ingredientId, name: lot.name,
          qty: Math.round(take * 10) / 10,
        });
      }
    }
    const fromInventory = need - left;
    const toBuy = Math.max(0, need - fromInventory);
    const packs = toBuy > 0 ? Math.ceil(toBuy / def.packSize - 1e-9) : 0;
    items.push({
      ingredientId,
      needed: Math.round(need * 10) / 10,
      fromInventory: Math.round(fromInventory * 10) / 10,
      toBuy: Math.round(toBuy * 10) / 10,
      packs,
      packSize: def.packSize,
      unit: def.unit,
      leftoverQty: Math.round((packs * def.packSize - toBuy) * 10) / 10,
      category: def.category,
      ...(substitutions.length ? { substitutions } : {}),
    });
  }
  const order = ["produce", "bakery", "meatFish", "dairy", "frozen", "pantry", "drinks", "household"];
  return items.sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.ingredientId.localeCompare(b.ingredientId),
  );
}

/** CR15 cook-less metrics: distinct preparations cooked in the week
 *  (lunch+dinner, leftovers excluded) and repeat cooks of the same dish
 *  without a leftover relation — the number that was reported as a problem. */
export function planPreparations(
  slots: PlanSlot[], persons: Person[],
): { preparations: number; repeatCooks: number; leftoverUses: number } {
  let preparations = 0, repeatCooks = 0, leftoverUses = 0;
  const cooked = new Map<string, number>();
  for (const slot of slots) {
    if (slot.meal !== "lunch" && slot.meal !== "dinner") continue;
    if (slot.skipped || slot.fixedMealId) continue;
    const distinct = new Set<string>();
    for (const v of slotVariants(slot, persons)) {
      if (v.leftover) { leftoverUses++; continue; }
      distinct.add(v.recipeId);
    }
    preparations += distinct.size;
    for (const id of distinct) {
      const n = (cooked.get(id) ?? 0) + 1;
      cooked.set(id, n);
      if (n > 1) repeatCooks++;
    }
  }
  return { preparations, repeatCooks, leftoverUses };
}

export interface PlanTotals {
  leftoverMeals: number;
  preparations: number;
  repeatCooks: number;
  vegetarianDinners: number;
  reusedIngredients: { ingredientId: string; times: number }[];
  expiringUsed: string[];
  wasteQty: number;
}

/** Only counts derived from the plan itself (CR24): no invented cost,
 *  kcal or cooking-time totals. */
export function planTotals(
  slots: PlanSlot[], persons: Person[], inventory: InventoryItem[], fixedMeals: FixedMeal[] = [],
): PlanTotals {
  const list = buildShoppingList(slots, persons, inventory, fixedMeals);
  let leftoverMeals = 0;
  let vegetarianDinners = 0;
  const ingredientUse = new Map<string, number>();
  for (const slot of slots) {
    if (slot.fixedMealId) {
      const fixed = fixedMeals.find((f) => f.id === slot.fixedMealId);
      if (fixed?.preset === "leftovers") leftoverMeals++;
      continue;
    }
    if (slot.skipped || slot.fixedBreakfast) continue;
    if (fixedMeals.some((f) => f.day === slot.day && f.meal === slot.meal)) continue;
    const variants = slotVariants(slot, persons);
    if (!variants.length) continue;
    const distinct = new Set<string>();
    let allVegetarian = true;
    for (const variant of variants) {
      const recipe = allRecipes().find((r) => r.id === variant.recipeId);
      if (!recipe) continue;
      if (!variant.leftover) distinct.add(recipe.id);
      if (!isVegetarian(recipe)) allVegetarian = false;
      for (const i of recipe.ingredients) ingredientUse.set(i.id, (ingredientUse.get(i.id) ?? 0) + 1);
    }
    if (slot.leftover) leftoverMeals++;
    if (slot.meal === "dinner" && allVegetarian && distinct.size) vegetarianDinners++;
  }
  const expiringIds = new Set(inventory.filter((i) => i.ingredientId).map((i) => i.ingredientId));
  const prep = planPreparations(slots, persons);
  return {
    leftoverMeals,
    preparations: prep.preparations,
    repeatCooks: prep.repeatCooks,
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

/* ---------------- Retailers: real quotes only (CR22-24) ----------------
 * Verified 2026-12-27:
 * - Picnic: real cart via the unofficial picnic-api library, only with
 *   the user's own connected account (server-side, encrypted token).
 * - Knuspr: official MCP exists but initialize without OAuth returns
 *   401 Authentication required; no public price search without account.
 * - REWE: public shop search returns products with empty article lists
 *   (no prices without a chosen market/session); cart needs a logged-in
 *   browser. No mTLS/APK certificates, no Cloudflare bypass.
 * Therefore there is no cross-retailer price comparison until at least
 * two real, sourced quotes exist. Invented factors are deleted. */

export type RetailerId = "picnic" | "knuspr" | "rewe";
export interface RetailerDef {
  id: RetailerId;
  name: string;
  integration: "unofficial-account" | "official-mcp-oauth" | "handoff-only";
}
export const RETAILERS: RetailerDef[] = [
  { id: "picnic", name: "Picnic", integration: "unofficial-account" },
  { id: "knuspr", name: "Knuspr", integration: "official-mcp-oauth" },
  { id: "rewe", name: "REWE", integration: "handoff-only" },
];

/** A total actually returned by a retailer for this exact list. */
export interface RetailerQuote {
  retailer: RetailerId;
  totalCents: number;
  source: string;
  retrievedAt: string;
}
export interface ComparisonResult {
  carts: RetailerQuote[];
  cheapest: RetailerId | null;
}
/** Compare only real quotes; with fewer than two there is no winner. */
export function compareRetailerQuotes(quotes: RetailerQuote[]): ComparisonResult {
  const carts = [...quotes].sort((a, b) => a.totalCents - b.totalCents);
  return { carts, cheapest: carts.length >= 2 ? carts[0].retailer : null };
}

export function alternativesFor(
  slot: PlanSlot,
  persons: Person[],
  settings: PlanSettings,
  limit = 4,
  personIds?: string[],
  inventory: InventoryItem[] = [],
  sourceMode: RecipeSourceMode = settings.recipeSource ?? "both",
): { recipe: Recipe }[] {
  void settings; // no sourced cost/kcal/time to rank swaps by (CR24)
  const group = personIds?.length
    ? persons.filter((p) => personIds.includes(p.id))
    : persons;
  const currentId = personIds?.length
    ? slotVariants(slot, persons).find((v) =>
        v.personIds.some((id) => personIds.includes(id)))?.recipeId
    : slot.recipeId;
  const kidGroup = group.some((p) => p.diets.includes("kid"));
  return allRecipes().filter(
    (r) => r.mealTypes.includes(slot.meal) && r.id !== currentId
      && recipeInSourceMode(r, sourceMode)
      && recipeAllowed(r, group)
      && (!kidGroup || r.kidFriendly),
  )
    .map((recipe) => ({
      recipe,
      score:
        // CR25 swaps also prefer what is already at home.
        recipe.ingredients.filter((i) =>
          stockLots(inventory).lots.some((l) => lotCovers(l, i.id))).length * 2 +
        (group.some((p) => p.diets.includes("lowMeat")) && hasMeat(recipe) ? -2.5 : 0) +
        (recipe.fastFood ? (slot.meal === "dinner" ? -8 : -2) : 0) +
        (group.length && group.every((p) => p.diets.length === 0) && hasMeat(recipe) ? 0.7 : 0) +
        (recipe.source === "custom" ? 6 : recipe.source === "themealdb" ? 0.5 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ recipe }) => ({ recipe }));
}

/* ---------------- CR38: leftover invariant ---------------- */
/** A leftover variant is valid only when the SAME recipe was cooked
 *  (not itself leftovers) the previous day at lunch or dinner for an
 *  overlapping group of eaters. Anything else is an orphan — the
 *  "Squagliettoso leftovers of a dish never cooked" bug. */
export function leftoverSourceFor(
  slots: PlanSlot[], persons: Person[], slot: PlanSlot, variant: MealVariant,
): { day: number; meal: MealType } | null {
  const pos = weekPos(slot.day, slot.meal);
  if (pos <= 0) return null;
  for (const meal of ["dinner", "lunch"] as MealType[]) {
    const source = slots.find((x) => x.meal === meal && weekPos(x.day, x.meal) === pos - 1);
    if (!source || source.skipped || source.fixedMealId || source.fixedBreakfast) continue;
    const hit = slotVariants(source, persons).some((v) =>
      !v.leftover && v.recipeId === variant.recipeId
      && v.personIds.some((id) => variant.personIds.includes(id)));
    if (hit) return { day: source.day, meal };
  }
  return null;
}

export function isValidLeftover(
  slots: PlanSlot[], persons: Person[], slot: PlanSlot, variant: MealVariant,
): boolean {
  if (!variant.leftover) return true;
  const source = leftoverSourceFor(slots, persons, slot, variant);
  return Boolean(source && variant.leftoverFrom
    && variant.leftoverFrom.day === source.day
    && variant.leftoverFrom.meal === source.meal);
}

/** Repair every orphan leftover: relink when an identical dish was
 *  cooked the day before, otherwise convert it into a freshly cooked
 *  dish (same recipe, shopping quantities already counted it). */
export function repairLeftovers(
  slots: PlanSlot[], persons: Person[],
): { slots: PlanSlot[]; changed: boolean } {
  let changed = false;
  const out = slots.map((slot) => {
    const variants = slotVariants(slot, persons);
    if (!variants.some((v) => v.leftover)) return slot;
    const next = variants.map((v) => {
      if (!v.leftover) return v;
      const source = leftoverSourceFor(slots, persons, slot, v);
      if (source && v.leftoverFrom?.day === source.day
        && v.leftoverFrom?.meal === source.meal) return v;
      changed = true;
      return source
        ? { ...v, leftoverFrom: source }
        : { ...v, leftover: undefined, leftoverFrom: undefined };
    });
    return {
      ...slot, variants: next,
      recipeId: next[0]?.recipeId ?? slot.recipeId,
      leftover: next.some((v) => v.leftover),
    };
  });
  return { slots: out, changed };
}

/** Extra servings to cook at a source slot so tomorrow's valid
 *  leftovers exist — declared in the UI, counted in shopping. */
export function leftoverExtraServings(
  slots: PlanSlot[], persons: Person[],
  day: number, meal: MealType, recipeId: string,
): number {
  let extra = 0;
  for (const slot of slots) {
    if (weekPos(slot.day, slot.meal) !== weekPos(day, meal) + 1) continue;
    for (const v of slotVariants(slot, persons)) {
      if (v.leftover && v.recipeId === recipeId
        && v.leftoverFrom?.day === day && v.leftoverFrom?.meal === meal
        && isValidLeftover(slots, persons, slot, v)) {
        extra += variantServings(slot, v, persons);
      }
    }
  }
  return Math.round(extra * 100) / 100;
}

/** Swap one variant's recipe, then repair dependent leftovers. */
export function swapVariantRecipe(
  slots: PlanSlot[], persons: Person[],
  day: number, meal: MealType, personIds: string[], recipeId: string,
): PlanSlot[] {
  const key = [...personIds].sort().join("-");
  const next = slots.map((slot) => {
    if (slot.day !== day || slot.meal !== meal) return slot;
    const variants = slotVariants(slot, persons).map((v) =>
      [...v.personIds].sort().join("-") === key
        ? { ...v, recipeId, leftover: undefined, leftoverFrom: undefined }
        : v);
    return {
      ...slot, variants, recipeId: variants[0]?.recipeId ?? null,
      skipped: false, leftover: variants.some((v) => v.leftover),
    };
  });
  return repairLeftovers(next, persons).slots;
}

/** CR18/CR19 repair of a saved plan: fixed meals always win over any
 *  optimizer/leftover/swap result; same-day leftovers are invalid.
 *  Returns repaired slots plus whether anything changed (UI regenerates
 *  invalid leftover slots instead of silently keeping them). */
export function enforceFixedMeals(
  slots: PlanSlot[], fixedMeals: FixedMeal[],
): { slots: PlanSlot[]; changed: boolean } {
  let changed = false;
  const out = slots.map((slot) => {
    const fixed = fixedMeals.find((f) => f.day === slot.day && f.meal === slot.meal);
    if (!fixed) return slot;
    if (slot.fixedMealId === fixed.id && !slot.recipeId && !slot.variants?.length) return slot;
    changed = true;
    return {
      ...slot,
      recipeId: null,
      variants: undefined,
      locked: true,
      skipped: fixed.preset === "eatingOut",
      leftover: fixed.preset === "leftovers",
      fixedMealId: fixed.id,
      fixedBreakfast: undefined,
    };
  });
  // A fixed meal that has no slot yet (plan predates it) gets one.
  for (const fixed of fixedMeals) {
    if (!out.some((s) => s.day === fixed.day && s.meal === fixed.meal)) {
      changed = true;
      out.push({
        day: fixed.day, meal: fixed.meal, recipeId: null, locked: true,
        skipped: fixed.preset === "eatingOut", servingsOverride: null,
        leftover: fixed.preset === "leftovers", fixedMealId: fixed.id,
      });
    }
  }
  return { slots: out, changed };
}

export function planNeedsRepair(
  slots: PlanSlot[], fixedMeals: FixedMeal[], persons: Person[] = [],
): boolean {
  if (enforceFixedMeals(slots, fixedMeals).changed) return true;
  if (persons.length && repairLeftovers(slots, persons).changed) return true;
  return slots.some((slot) =>
    (slot.variants ?? []).some((v) =>
      v.leftover && v.leftoverFrom
        && weekPos(v.leftoverFrom.day, v.leftoverFrom.meal) >= weekPos(slot.day, slot.meal)));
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

/* ---------------- CR28: move a dish card between days ---------------- */
export type MoveError = "fixed" | "leftover" | "incompatible" | "absent" | "sameDay" | "notFound";
/** Swap one variant (same eaters) between two slots of the same meal on
 *  different days. Fixed meals and leftover cards never move; both
 *  dishes must be allowed for the eaters at the destination. */
export function moveVariantSwap(
  slots: PlanSlot[], persons: Person[], fixedMeals: FixedMeal[],
  from: { day: number; meal: MealType }, toDay: number, personIds: string[],
): { slots: PlanSlot[]; error?: MoveError } {
  if (from.day === toDay) return { slots, error: "sameDay" };
  const isFixed = (day: number) =>
    fixedMeals.some((f) => f.day === day && f.meal === from.meal);
  if (isFixed(from.day) || isFixed(toDay)) return { slots, error: "fixed" };
  const fromSlot = slots.find((x) => x.day === from.day && x.meal === from.meal);
  const toSlot = slots.find((x) => x.day === toDay && x.meal === from.meal);
  if (!fromSlot || !toSlot || fromSlot.fixedMealId || toSlot.fixedMealId
    || fromSlot.fixedBreakfast || toSlot.fixedBreakfast) {
    return { slots, error: "fixed" };
  }
  const key = [...personIds].sort().join("-");
  const fromVariant = slotVariants(fromSlot, persons)
    .find((v) => [...v.personIds].sort().join("-") === key);
  if (!fromVariant) return { slots, error: "absent" };
  if (fromVariant.leftover) return { slots, error: "leftover" };
  const eaters = persons.filter((p) => personIds.includes(p.id));
  if (!eaters.every((p) => isPresent(p, toDay, from.meal)
    && isPresent(p, from.day, from.meal))) return { slots, error: "absent" };
  // The two evenings can be grouped differently: swap per person.
  const theirs = slotVariants(toSlot, persons)
    .map((v) => ({ ...v, personIds: v.personIds.filter((id) => personIds.includes(id)) }))
    .filter((v) => v.personIds.length);
  if (!personIds.every((id) => theirs.some((v) => v.personIds.includes(id)))) {
    return { slots, error: "absent" };
  }
  if (theirs.some((v) => v.leftover)) return { slots, error: "leftover" };
  for (const v of [fromVariant, ...theirs]) {
    const recipe = recipeById(v.recipeId);
    if (!recipe) return { slots, error: "notFound" };
    const who = persons.filter((p) => v.personIds.includes(p.id));
    if (!recipeAllowed(recipe, who)
      || (who.some((p) => p.diets.includes("kid")) && !recipe.kidFriendly)) {
      return { slots, error: "incompatible" };
    }
  }
  const swapIn = (slot: PlanSlot, incoming: MealVariant[]): PlanSlot => {
    const variants = slotVariants(slot, persons)
      .map((v) => ({ ...v, personIds: v.personIds.filter((id) => !personIds.includes(id)) }))
      .filter((v) => v.personIds.length);
    for (const next of incoming) {
      const same = variants.find((v) => v.recipeId === next.recipeId
        && !v.leftover && Boolean(v.manual) === Boolean(next.manual));
      if (same) same.personIds = [...same.personIds, ...next.personIds];
      else variants.push({ ...next });
    }
    return { ...slot, variants, recipeId: variants[0]?.recipeId ?? null, skipped: false };
  };
  // CR38: moving a source dish disconnects its next-day leftovers
  // (converted to a cooked dish) instead of orphaning them.
  return {
    slots: repairLeftovers(slots.map((slot) =>
      slot.day === from.day && slot.meal === from.meal ? swapIn(slot, theirs)
      : slot.day === toDay && slot.meal === from.meal ? swapIn(slot, [fromVariant])
      : slot), persons).slots,
  };
}

/* ---------------- CR29: manually imposed dish ---------------- */
/** Assign a pinned dish to eaters at a slot; other variants keep the
 *  remaining eaters. Works on empty slots too (pin before generating). */
export function assignManualDish(
  slots: PlanSlot[], persons: Person[],
  day: number, meal: MealType, recipeId: string, personIds: string[],
): PlanSlot[] {
  const existing = slots.find((x) => x.day === day && x.meal === meal);
  const kept: MealVariant[] = [];
  if (existing && !existing.fixedMealId && !existing.fixedBreakfast) {
    for (const v of slotVariants(existing, persons)) {
      const rest = v.personIds.filter((id) => !personIds.includes(id));
      if (rest.length) kept.push({ ...v, personIds: rest });
    }
  }
  const variants = [...kept, { personIds, recipeId, manual: true }];
  const slot: PlanSlot = {
    day, meal, recipeId: variants[0].recipeId, variants,
    locked: false, skipped: false,
    servingsOverride: existing?.servingsOverride ?? null,
    leftover: variants.some((v) => v.leftover),
  };
  return repairLeftovers(existing
    ? slots.map((x) => (x.day === day && x.meal === meal ? slot : x))
    : [...slots, slot], persons).slots;
}

export function unpinVariant(
  slots: PlanSlot[], day: number, meal: MealType, personIds: string[],
): PlanSlot[] {
  const key = [...personIds].sort().join("-");
  return slots.map((slot) => slot.day === day && slot.meal === meal
    ? {
        ...slot,
        variants: slot.variants?.map((v) =>
          [...v.personIds].sort().join("-") === key
            ? { ...v, manual: undefined } : v),
      }
    : slot);
}

/** CR39 — lock/unlock the dish already on a card: flips the manual
 *  pin, so a locked dish survives regeneration with the "your
 *  choice" badge, exactly like a dish imposed via the pin dialog.
 *  Leftover variants are derived, never lockable: no-op. */
export function toggleVariantPin(
  slots: PlanSlot[], day: number, meal: MealType, personIds: string[],
): PlanSlot[] {
  const key = [...personIds].sort().join("-");
  return slots.map((slot) => slot.day === day && slot.meal === meal
    ? {
        ...slot,
        variants: slot.variants?.map((v) =>
          [...v.personIds].sort().join("-") === key && !v.leftover
            ? { ...v, manual: v.manual ? undefined : true } : v),
      }
    : slot);
}

/** Why a manual dish breaks rules (user may confirm anyway, CR29). */
export function manualDishWarnings(
  recipe: Recipe, eaters: Person[], slots: PlanSlot[], persons: Person[],
): string[] {
  const warnings: string[] = [];
  if (!recipeAllowed(recipe, eaters)) warnings.push("incompatible");
  if (eaters.some((p) => p.diets.includes("kid")) && !recipe.kidFriendly) {
    warnings.push("kid");
  }
  const meta = recipe.customMeta;
  if (meta) {
    const count = slots.flatMap((s) => slotVariants(s, persons))
      .filter((v) => v.recipeId === recipe.id && !v.leftover).length;
    if (meta.frequencyTime === "w" && count >= meta.frequencyNum) {
      warnings.push("frequency");
    }
  }
  return [...new Set(warnings)];
}

/** One more person eats a dish: they leave whatever they had at that meal. */
/** Take one person off a dish; with nobody left the meal stays empty. */
export function removeEater(
  slots: PlanSlot[], persons: Person[],
  day: number, meal: MealType, variantPersonIds: string[], personId: string,
): PlanSlot[] {
  const key = [...variantPersonIds].sort().join("-");
  const changed = slots.map((slot) => {
    if (slot.day !== day || slot.meal !== meal) return slot;
    const current = slotVariants(slot, persons);
    if (!current.some((v) => [...v.personIds].sort().join("-") === key)) return slot;
    const variants = current
      .map((v) => [...v.personIds].sort().join("-") === key
        ? { ...v, personIds: v.personIds.filter((id) => id !== personId), manual: v.leftover ? v.manual : true }
        : v)
      .filter((v) => v.personIds.length);
    return { ...slot, variants, recipeId: variants[0]?.recipeId ?? null, skipped: !variants.length };
  });
  return repairLeftovers(changed, persons).slots;
}

export function addEater(
  slots: PlanSlot[], persons: Person[],
  day: number, meal: MealType, variantPersonIds: string[], personId: string,
): PlanSlot[] {
  const key = [...variantPersonIds].sort().join("-");
  const changed = slots.map((slot) => {
    if (slot.day !== day || slot.meal !== meal) return slot;
    const current = slotVariants(slot, persons);
    if (!current.some((v) => [...v.personIds].sort().join("-") === key)) return slot;
    const variants = current
      .map((v) => [...v.personIds].sort().join("-") === key
        // cooked dishes stay through regeneration; leftovers cannot be pinned
        ? { ...v, personIds: [...v.personIds, personId], manual: v.leftover ? v.manual : true }
        : { ...v, personIds: v.personIds.filter((id) => id !== personId) })
      .filter((v) => v.personIds.length);
    return { ...slot, variants, recipeId: variants[0].recipeId };
  });
  return repairLeftovers(changed, persons).slots;
}
