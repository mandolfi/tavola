import { ingredientById } from "./ingredients";
import { parseCsv, parseIngredientLine, parseXlsx, rowsToCustomRecipes, type CustomRecipe } from "./recipe-file";
import type { Dish, State, Tag } from "./types";

const norm = (s: string) => s.trim().toLowerCase();

const PORK = ["pork_sausage", "ham", "prosciutto", "mortadella", "bacon"];
const MEAT = [...PORK, "chicken_breast", "turkey_breast", "ground_beef"];
const FISH = ["salmon_fillet", "cod_fillet", "shrimp", "tuna_canned", "anchovies"];

/** The old app's diets become things never served. */
const DIETS: Record<string, { dislikes?: string[]; allergies?: string[] }> = {
  vegetarian: { dislikes: [...MEAT, ...FISH] },
  vegan: { dislikes: [...MEAT, ...FISH, "honey"], allergies: ["milk", "egg"] },
  glutenFree: { allergies: ["gluten"] },
  lactoseFree: { allergies: ["milk"] },
  halal: { dislikes: PORK },
  kosher: { dislikes: [...PORK, "shrimp"] },
};

const foodId = (text: string) => ingredientById.has(text) ? text : parseIngredientLine(text, 1).ingredientId;

/** A row of the family recipe book (Excel, CSV or old app) as a dish. */
export function toDish(r: CustomRecipe, state: State): Dish {
  const servings = r.servings ?? 4;
  const ingredients = r.ingredientsText.split(/[,;\n]+/).map((line) => line.trim()).filter(Boolean)
    .map((line) => parseIngredientLine(line, servings))
    .filter((p) => p.ingredientId)
    .map((p) => ({
      id: p.ingredientId!,
      // no declared quantity: one pack shared by four
      qty: p.qtyPerServing ?? Math.round((ingredientById.get(p.ingredientId!)!.pack / 4) * 10) / 10,
    }));
  const tags: Tag[] = [];
  if (r.vegetable) tags.push("veg");
  if (r.fish) tags.push("fish");
  if (r.meat) tags.push("meat");
  if (r.legume) tags.push("legume");
  if (/pasta|spaghetti|penne|tagliatelle|fusilli|maccheroni/i.test(r.name)) tags.push("pasta");
  if (/burger/i.test(r.name)) tags.push("burger");
  if (/toast/i.test(r.name)) tags.push("toast");
  const excluded = r.incompatibleMembers.map(norm);
  return {
    id: `imp-${norm(r.name).replace(/[^a-z0-9]+/g, "-")}`,
    name: r.name, tags, minutes: r.prepTime ?? 30, ingredients,
    notFor: state.people.filter((p) => excluded.includes(norm(p.name)) || excluded.includes(norm(p.name).split(" ")[0])).map((p) => p.id),
    keeps: r.mealPrep, status: "ok", recipe: r.notes || undefined,
  };
}

function addDishes(state: State, incoming: Dish[]): State {
  const names = new Set(state.dishes.map((d) => norm(d.name)));
  const fresh = incoming.filter((d) => !names.has(norm(d.name)) && names.add(norm(d.name)));
  return { ...state, dishes: [...state.dishes, ...fresh] };
}

/** Breakfast presets and fixed meals of the previous app, per portion. */
const BREAKFASTS: Record<string, string> = {
  milkCereals: "milk:250 muesli:60", milkBiscuits: "milk:250 biscuits:50", coffeeCroissant: "coffee:12 croissant:1",
  yogurtFruit: "yogurt_greek:150 banana:0.5", breadJam: "wholegrain_bread:60 jam:25 butter:8",
  snackCake: "snack_cake:1 milk:150", none: "",
};
const FIXED: Record<string, [string, string]> = {
  frozenPizza: ["Pizza surgelata", "frozen_pizza:1"], takeawayPizza: ["Pizza d'asporto", ""],
  pastaNight: ["Serata pasta", "spaghetti:90 canned_tomato:150 parmesan:15"],
  grill: ["Grigliata", "pork_sausage:1 bread_roll:1 tomato:100"], eatingOut: ["Fuori casa", ""], custom: ["Cena fissa", ""],
};
type OldItem = { ingredientId: string; qty: number };
const amounts = (text: string) => text ? text.split(" ").map((x) => ({ id: x.split(":")[0], qty: Number(x.split(":")[1]) })) : [];
const known = (items: OldItem[] = []) => items.filter((i) => ingredientById.has(i.ingredientId)).map((i) => ({ id: i.ingredientId, qty: i.qty }));

export interface OldExport {
  persons?: { id: string; name: string; age: number; dislikes?: string[]; allergies?: string[]; diets?: string[]; presenceDays?: { dinner?: boolean[] }; presence?: { dinner?: [boolean, boolean] }; breakfast?: { preset: string; items?: OldItem[] } }[];
  fixedMeals?: { day: number; meal: string; preset: string; items?: OldItem[] }[];
  customItems?: { id: string; name: string }[];
  inventory?: { id: string; ingredientId?: string; name: string; qty: number; unit: string; packSize?: number; expiresOn?: string }[];
  customRecipes?: CustomRecipe[];
}

/** The "export" file of the previous app: family, pantry and recipe book. */
export function importOld(state: State, raw: OldExport): State {
  const people = raw.persons?.length ? raw.persons.map((p) => ({
    id: p.id, name: p.name, portion: p.age < 7 ? 0.55 : p.age < 11 ? 0.7 : p.age < 15 ? 0.85 : 1,
    dislikes: [...new Set([
      ...(p.dislikes ?? []).map(foodId).filter((d): d is string => Boolean(d)),
      ...(p.diets ?? []).flatMap((d) => DIETS[d]?.dislikes ?? []),
    ])],
    allergies: [...new Set([
      ...(p.allergies ?? []).map((a) => a === "nuts" ? "tree_nuts" : a),
      ...(p.diets ?? []).flatMap((d) => DIETS[d]?.allergies ?? []),
    ])],
    home: p.presenceDays?.dinner?.length === 7 ? p.presenceDays.dinner
      // older data: [weekdays, weekend]
      : Array.from({ length: 7 }, (_, d) => p.presence?.dinner?.[d < 5 ? 0 : 1] ?? true),
    breakfast: p.breakfast?.preset === "custom" ? known(p.breakfast.items) : amounts(BREAKFASTS[p.breakfast?.preset ?? "milkCereals"] ?? ""),
  })) : state.people;
  const pantry = raw.inventory ? raw.inventory.map((i) => {
    const known = ingredientById.get(i.ingredientId ?? "");
    return {
      id: i.id, ingredient: known?.id ?? null, name: i.name,
      qty: i.unit === "pack" ? i.qty * (i.packSize ?? known?.pack ?? 1) : i.qty,
      useBy: i.expiresOn,
    };
  }) : state.pantry;
  const dishes = [...state.dishes];
  const fixed = { ...state.fixed };
  for (const meal of raw.fixedMeals ?? []) {
    const preset = FIXED[meal.preset];
    if (meal.meal !== "dinner" || !preset) continue;
    const id = meal.preset === "custom" ? `fixed-${meal.day}` : `fixed-${meal.preset}`;
    if (!dishes.some((d) => d.id === id)) {
      dishes.push({ id, name: preset[0], tags: [], minutes: 15, notFor: [], keeps: false, status: "ok", habitOnly: true,
        ingredients: meal.preset === "custom" ? known(meal.items) : amounts(preset[1]) });
    }
    fixed[meal.day] = id;
  }
  const extras = (raw.customItems ?? []).map((i) => ({ id: `x-${i.id}`, name: i.name, channel: "shop" as const }));
  const next = { ...state, people, pantry, dishes, fixed, extras: [...state.extras, ...extras], plan: null, current: null };
  return addDishes(next, (raw.customRecipes ?? []).filter((r) => r.name).map((r) => toDish({ ...r, incompatibleMembers: r.incompatibleMembers ?? [], ingredientsText: r.ingredientsText ?? "" }, next)));
}

/** Data saved by the previous app, found in place of the new format. */
export const isOldState = (x: unknown): x is OldExport => Array.isArray((x as OldExport | null)?.persons);

export async function importFile(state: State, name: string, data: ArrayBuffer): Promise<{ state: State; added: number }> {
  let next: State;
  if (/\.json$/i.test(name)) next = importOld(state, JSON.parse(new TextDecoder().decode(data)) as OldExport);
  else {
    const rows = /\.xlsx$/i.test(name) ? await parseXlsx(data) : parseCsv(new TextDecoder().decode(data));
    next = addDishes(state, rowsToCustomRecipes(rows).recipes.map((r) => toDish(r, state)));
  }
  return { state: next, added: next.dishes.length - state.dishes.length };
}
