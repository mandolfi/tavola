// Tavola — Grocery assistant (CR32).
// Flow: week plan -> Picnic buys as much as possible -> the residue is
// the in-person supermarket list, grouped by department in the usual store order.
// Pure functions over the plan + inventory + recorded purchases; the UI
// persists purchases in household state. No invented quantities/prices:
// textual ingredients stay textual and are declared as such.
import {
  STAPLE_IDS, adultEquivalent, breakfastItems, buildShoppingList,
  fixedMealItems, isPresent, leftoverExtraServings, recipeById, servingsFor, slotVariants,
  variantServings,
  type FixedMeal, type InventoryItem, type Locale, type MealType,
  type Person, type PlanSlot, type ShoppingItem,
} from "./core";
import { CATALOG, catalogById, subgroupOf } from "./catalog";
import { ingredientById } from "./recipes";
import { weekPos } from "./week-order";

/* ---------------- Departments (the usual in-store order) ---------------- */

export type DepartmentId =
  | "fruit" | "vegetables" | "meatFridge" | "cheese" | "coldCuts"
  | "dairyFridge" | "eggs" | "breakfast" | "bread" | "drinks"
  | "frozen" | "canned" | "cleaning" | "other";

export const DEPARTMENTS: { id: DepartmentId; names: Record<Locale, string> }[] = [
  { id: "fruit", names: { en: "Fruit", it: "Frutta", de: "Obst" } },
  { id: "vegetables", names: { en: "Vegetables", it: "Verdura", de: "Gemüse" } },
  { id: "meatFridge", names: { en: "Meat / fridge", it: "Carne / frigorifero", de: "Fleisch / Kühlregal" } },
  { id: "cheese", names: { en: "Cheese", it: "Formaggi", de: "Käse" } },
  { id: "coldCuts", names: { en: "Cold cuts", it: "Prosciutti", de: "Aufschnitt" } },
  { id: "dairyFridge", names: { en: "Dairy fridge, yogurt, skyr…", it: "Latticini frigo, yogurt, skyr…", de: "Milchprodukte, Joghurt, Skyr…" } },
  { id: "eggs", names: { en: "Eggs", it: "Uova", de: "Eier" } },
  { id: "breakfast", names: { en: "Breakfast", it: "Colazione", de: "Frühstück" } },
  { id: "bread", names: { en: "Bread", it: "Pane", de: "Brot" } },
  { id: "drinks", names: { en: "Drinks", it: "Bibite", de: "Getränke" } },
  { id: "frozen", names: { en: "Frozen (pizza, fish, meat)", it: "Surgelati (pizze, pesce, carne)", de: "Tiefkühl (Pizza, Fisch, Fleisch)" } },
  { id: "canned", names: { en: "Canned & pantry (legumes, passata)", it: "Scatolame (legumi, lenticchie, fagioli, passate)", de: "Konserven & Vorrat (Hülsenfrüchte, Passata)" } },
  { id: "cleaning", names: { en: "Cleaning", it: "Detersivi", de: "Reinigung" } },
  { id: "other", names: { en: "Other", it: "Altro", de: "Sonstiges" } },
];

/** Catalog subgroup -> department. Pantry/pasta/spices ride with canned
 *  (same aisle walk); fresh fish/ready fridge items with meat/fridge. */
const SUBGROUP_DEPARTMENT: Record<string, DepartmentId> = {
  everydayFruit: "fruit", berries: "fruit", stoneMelon: "fruit", tropical: "fruit",
  saladsLeaves: "vegetables", rootsOnions: "vegetables", cookingVeg: "vegetables", herbs: "vegetables",
  poultry: "meatFridge", beef: "meatFridge", pork: "meatFridge", lambVeal: "meatFridge",
  sausages: "meatFridge", freshFish: "meatFridge", seafood: "meatFridge",
  freshPasta: "meatFridge", dipsSpreads: "meatFridge", plantProtein: "meatFridge",
  cheese: "cheese",
  coldCuts: "coldCuts",
  milkYogurt: "dairyFridge", eggsButter: "dairyFridge",
  cereals: "breakfast", sweetSpreads: "breakfast", snacksSweets: "breakfast",
  sweetBakery: "breakfast", coffeeTea: "breakfast",
  loavesRolls: "bread", flatbreads: "bread", crispSnacks: "bread",
  waterJuice: "drinks", softDrinks: "drinks", alcohol: "drinks",
  frozenVeg: "frozen", frozenMeals: "frozen", frozenFishMeat: "frozen", iceCreamFruit: "frozen",
  cansJars: "canned", legumes: "canned", flourBaking: "canned", nutsSeeds: "canned",
  oilsVinegars: "canned", pasta: "canned", rice: "canned", noodles: "canned",
  grains: "canned", driedSpices: "canned", herbMixes: "canned",
  saucesPastes: "canned", cannedSmoked: "canned",
  cleaning: "cleaning", paper: "cleaning", bathroom: "cleaning",
  pets: "other",
};

const INGREDIENT_DEPARTMENT_OVERRIDE: Record<string, DepartmentId> = {
  egg: "eggs",
  fish_fingers: "frozen",
  frozen_pizza: "frozen",
  snack_cake: "breakfast",
  biscuits: "breakfast",
  coffee: "breakfast",
};

export function departmentForIngredient(ingredientId: string): DepartmentId {
  const override = INGREDIENT_DEPARTMENT_OVERRIDE[ingredientId];
  if (override) return override;
  const entry = catalogById.get(ingredientId);
  if (!entry) return "other";
  return SUBGROUP_DEPARTMENT[subgroupOf(entry).id] ?? "other";
}

/** Audit: every catalog entry resolves to a real department (not Other),
 *  except the declared pet-food corner. */
export function departmentAudit(): { total: number; other: string[] } {
  const other = CATALOG
    .filter((e) => departmentForIngredient(e.id) === "other")
    .map((e) => e.id);
  return { total: CATALOG.length, other };
}

/* ---------------- Purchase state (persisted in household state) ---------------- */

export interface PicnicPurchase {
  productId?: string;
  productName?: string;
  packs?: number;
  /** online shop; absent on older records (Picnic) */
  shop?: "picnic" | "knuspr";
  /** quantity ordered in the item's unit; absent = the whole need */
  covered?: number | null;
  /** real unit price from the shop, cents; absent when marked by hand */
  priceCents?: number;
  /** real Picnic cart total after the add, cents, when returned */
  cartTotalCents?: number | null;
  manual?: boolean;
}

export interface PurchaseRecord {
  status: "picnic" | "bought";
  picnic?: PicnicPurchase;
  updatedAt: string;
  /** already added to the pantry */
  stocked?: boolean;
}

/** key = ingredientId, `custom:<id>` for manual items, `text:<norm>` textual */
export type Purchases = Record<string, PurchaseRecord>;

export function normalizePurchases(raw: unknown, legacyChecked: string[] = []): Purchases {
  const out: Purchases = {};
  if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      const r = value as Partial<PurchaseRecord> | null;
      if (r && (r.status === "picnic" || r.status === "bought")) {
        out[key] = {
          status: r.status,
          picnic: r.picnic && typeof r.picnic === "object" ? r.picnic : undefined,
          updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : "",
          ...(r.stocked ? { stocked: true } : {}),
        };
      }
    }
  }
  // Legacy in-person ticks become "bought" records (never overwrite).
  for (const id of legacyChecked) {
    const key = id.startsWith("custom:") || id.startsWith("text:") ? id : id;
    if (!out[key]) out[key] = { status: "bought", updatedAt: "" };
  }
  return out;
}

export const customKey = (id: string) => `custom:${id}`;
export const textKey = (text: string) =>
  `text:${text.trim().toLowerCase().replace(/\s+/g, " ")}`;

/* ---------------- Grocery plan ---------------- */

export type GroceryStatus = "home" | "picnic" | "supermarket" | "bought";

export interface DishRef { day: number; meal: MealType; dish: string }

export interface GroceryItem {
  key: string;
  ingredientId: string | null;
  /** display label for custom/textual items (catalog items use names) */
  label: string | null;
  textual: boolean;
  department: DepartmentId;
  needed: number | null;
  fromHome: number;
  toBuy: number | null;
  packs: number | null;
  packSize: number | null;
  unit: "g" | "ml" | "pc" | null;
  status: GroceryStatus;
  picnic?: PicnicPurchase;
  /** ordered online when that does not cover the whole need */
  onlineQty?: number;
  dishes: DishRef[];
  /** CR44 declared home substitutions covering part of the need. */
  substitutions?: { ingredientId: string; name: string; qty: number }[];
}

export interface DishIngredient {
  key: string;
  ingredientId: string | null;
  label: string | null;
  textual: boolean;
  needed: number | null;
  unit: "g" | "ml" | "pc" | null;
  /** allocated quantities for this dish, in plan order */
  fromHome: number;
  fromPicnic: number;
  fromBought: number;
  fromSupermarket: number;
  status: GroceryStatus;
}

export interface GroceryDish {
  day: number;
  meal: MealType;
  dish: string;
  recipeId: string | null;
  who: string[];
  leftover: boolean;
  noIngredients: boolean;
  ingredients: DishIngredient[];
}

export interface GroceryPlan {
  items: GroceryItem[];
  dishes: GroceryDish[];
  supermarket: { department: DepartmentId; items: GroceryItem[] }[];
  summary: {
    total: number; home: number; picnic: number; supermarket: number;
    bought: number; picnicTotalCents: number | null;
  };
}

export interface DishNeed {
  dish: GroceryDish;
  needs: { ingredientId: string; qty: number }[];
  textual: string[];
}

const MEAL_ORDER: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const round1 = (n: number) => Math.round(n * 10) / 10;

export function collectDishNeeds(
  slots: PlanSlot[], persons: Person[], fixedMeals: FixedMeal[],
): DishNeed[] {
  const out: DishNeed[] = [];
  const sorted = [...slots].sort(
    (a, b) => weekPos(a.day, a.meal) - weekPos(b.day, b.meal)
      || MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal));
  // Fixed breakfasts: one aggregated dish per person for the week.
  for (const person of persons) {
    const items = breakfastItems(person);
    if (!items.length) continue;
    let mornings = 0;
    for (let day = 0; day < 7; day++) {
      if (!isPresent(person, day, "breakfast")) continue;
      if (slots.find((x) => x.day === day && x.meal === "breakfast")?.skipped) continue;
      mornings++;
    }
    if (!mornings) continue;
    out.push({
      dish: {
        day: 0, meal: "breakfast", dish: `breakfast:${person.id}`,
        recipeId: null, who: [person.name], leftover: false,
        noIngredients: false, ingredients: [],
      },
      needs: items.map((i) => ({
        ingredientId: i.ingredientId,
        qty: i.qty * adultEquivalent(person.age) * mornings,
      })),
      textual: [],
    });
  }
  for (const slot of sorted) {
    if (slot.skipped) continue;
    const fixed = fixedMeals.find((f) => f.day === slot.day && f.meal === slot.meal);
    if (fixed) {
      const servings = slot.servingsOverride ?? servingsFor(persons, slot.day, slot.meal);
      if (servings <= 0) continue;
      out.push({
        dish: {
          day: slot.day, meal: slot.meal, dish: `fixed:${fixed.id}`,
          recipeId: null,
          who: persons.filter((p) => isPresent(p, slot.day, slot.meal)).map((p) => p.name),
          leftover: false, noIngredients: fixedMealItems(fixed).length === 0,
          ingredients: [],
        },
        needs: fixedMealItems(fixed).map((i) => ({
          ingredientId: i.ingredientId,
          qty: fixed.preset === "frozenPizza"
            ? Math.ceil(servings * i.qty * 2) / 2
            : i.qty * servings,
        })),
        textual: [],
      });
      continue;
    }
    if (slot.meal === "breakfast" && slot.fixedBreakfast) continue;
    for (const variant of slotVariants(slot, persons)) {
      const recipe = recipeById(variant.recipeId);
      if (!recipe) continue;
      const servings = variantServings(slot, variant, persons);
      out.push({
        dish: {
          day: slot.day, meal: slot.meal, dish: recipe.id, recipeId: recipe.id,
          who: persons.filter((p) => variant.personIds.includes(p.id)).map((p) => p.name),
          leftover: Boolean(variant.leftover),
          noIngredients: Boolean(recipe.customMeta?.noIngredients),
          ingredients: [],
        },
        // Leftovers were cooked (and shopped) with the source dish:
        // the source carries the extra servings for tomorrow (CR38).
        needs: variant.leftover ? [] : recipe.ingredients.map((i) => ({
          ingredientId: i.id,
          qty: i.qty * (servings + leftoverExtraServings(
            slots, persons, slot.day, slot.meal, recipe.id)),
        })),
        textual: variant.leftover ? [] : [...(recipe.unmappedIngredients ?? [])],
      });
    }
  }
  return out;
}

export function buildGroceryPlan(input: {
  slots: PlanSlot[];
  persons: Person[];
  inventory: InventoryItem[];
  fixedMeals?: FixedMeal[];
  purchases?: Purchases;
  customItems?: { id: string; name: string; qty: number }[];
  packOverrides?: Record<string, number>;
  /** when given, purchases older than 6 days belong to last week's shop */
  today?: Date;
}): GroceryPlan {
  const fixedMeals = input.fixedMeals ?? [];
  const since = input.today ? input.today.getTime() - 6 * 24 * 3600 * 1000 : null;
  const purchases: Purchases = Object.fromEntries(Object.entries(input.purchases ?? {})
    .filter(([, r]) => since === null || Date.parse(r.updatedAt) >= since));
  const baseItems: ShoppingItem[] = buildShoppingList(
    input.slots, input.persons, input.inventory, fixedMeals,
  ).map((item) => ({
    ...item,
    packs: input.packOverrides?.[item.ingredientId] ?? item.packs,
  }));
  const dishNeeds = collectDishNeeds(input.slots, input.persons, fixedMeals);

  const dishesByIngredient = new Map<string, DishRef[]>();
  const textualDishes = new Map<string, { label: string; dishes: DishRef[] }>();
  for (const dn of dishNeeds) {
    const ref: DishRef = { day: dn.dish.day, meal: dn.dish.meal, dish: dn.dish.dish };
    for (const need of dn.needs) {
      const list = dishesByIngredient.get(need.ingredientId) ?? [];
      if (!list.some((d) => d.day === ref.day && d.meal === ref.meal && d.dish === ref.dish)) {
        list.push(ref);
      }
      dishesByIngredient.set(need.ingredientId, list);
    }
    for (const text of dn.textual) {
      const key = textKey(text);
      const entry = textualDishes.get(key) ?? { label: text, dishes: [] };
      entry.dishes.push(ref);
      textualDishes.set(key, entry);
    }
  }

  const items: GroceryItem[] = baseItems.map((item) => {
    const record = purchases[item.ingredientId];
    const status: GroceryStatus = item.toBuy <= 0 ? "home"
      : record?.status === "picnic" ? "picnic"
      : record?.status === "bought" ? "bought"
      : "supermarket";
    return {
      key: item.ingredientId,
      ingredientId: item.ingredientId,
      label: null,
      textual: false,
      department: departmentForIngredient(item.ingredientId),
      needed: item.needed,
      fromHome: item.fromInventory,
      toBuy: item.toBuy,
      packs: item.packs,
      packSize: item.packSize,
      unit: item.unit,
      status,
      picnic: record?.picnic,
      dishes: dishesByIngredient.get(item.ingredientId) ?? [],
      ...(item.substitutions?.length ? { substitutions: item.substitutions } : {}),
    };
  });

  for (const custom of input.customItems ?? []) {
    if (custom.qty <= 0) continue;
    const key = customKey(custom.id);
    const record = purchases[key];
    items.push({
      key, ingredientId: null, label: custom.name, textual: false,
      department: "other", needed: custom.qty, fromHome: 0,
      toBuy: custom.qty, packs: custom.qty, packSize: 1, unit: "pc",
      status: record?.status === "picnic" ? "picnic"
        : record?.status === "bought" ? "bought" : "supermarket",
      picnic: record?.picnic, dishes: [],
    });
  }
  for (const [key, entry] of textualDishes) {
    const record = purchases[key];
    items.push({
      key, ingredientId: null, label: entry.label, textual: true,
      department: "other", needed: null, fromHome: 0, toBuy: null,
      packs: null, packSize: null, unit: null,
      status: record?.status === "picnic" ? "picnic"
        : record?.status === "bought" ? "bought" : "supermarket",
      picnic: record?.picnic, dishes: entry.dishes,
    });
  }

  // Ordered less than needed: the rest stays on the supermarket list.
  for (const item of items) {
    const covered = item.status === "picnic" ? item.picnic?.covered : null;
    if (covered == null || item.toBuy == null || covered >= item.toBuy - 0.05) continue;
    item.status = "supermarket";
    item.onlineQty = covered;
    item.toBuy = round1(item.toBuy - covered);
    item.packs = Math.ceil(item.toBuy / (item.packSize || 1) - 1e-9);
  }

  // Per-dish allocation in plan order: home stock first, then Picnic
  // packs, then bought-in-person, the residue is supermarket.
  const pools = new Map<string, { home: number; picnic: number; bought: number }>();
  for (const item of items) {
    if (!item.ingredientId) continue;
    const boughtQty = item.status === "bought" ? (item.toBuy ?? 0) : 0;
    const picnicQty = item.onlineQty ?? (item.status === "picnic" ? (item.toBuy ?? 0) : 0);
    pools.set(item.ingredientId, { home: item.fromHome, picnic: picnicQty, bought: boughtQty });
  }
  const dishes: GroceryDish[] = dishNeeds.map((dn) => {
    const ingredients: DishIngredient[] = dn.needs
      .filter((n) => !STAPLE_IDS.has(n.ingredientId))
      .map((need) => {
        const pool = pools.get(need.ingredientId) ?? { home: 0, picnic: 0, bought: 0 };
        let rest = need.qty;
        const fromHome = Math.min(rest, pool.home); pool.home -= fromHome; rest -= fromHome;
        const fromPicnic = Math.min(rest, pool.picnic); pool.picnic -= fromPicnic; rest -= fromPicnic;
        const fromBought = Math.min(rest, pool.bought); pool.bought -= fromBought; rest -= fromBought;
        const status: GroceryStatus = rest > 0.05 ? "supermarket"
          : fromPicnic > 0.05 ? "picnic"
          : fromBought > 0.05 ? "bought" : "home";
        return {
          key: need.ingredientId, ingredientId: need.ingredientId, label: null,
          textual: false, needed: round1(need.qty),
          unit: ingredientById.get(need.ingredientId)?.unit ?? null,
          fromHome: round1(fromHome), fromPicnic: round1(fromPicnic),
          fromBought: round1(fromBought), fromSupermarket: round1(Math.max(0, rest)),
          status,
        };
      });
    for (const text of dn.textual) {
      const key = textKey(text);
      const record = purchases[key];
      ingredients.push({
        key, ingredientId: null, label: text, textual: true,
        needed: null, unit: null, fromHome: 0, fromPicnic: 0,
        fromBought: 0, fromSupermarket: 0,
        status: record?.status === "picnic" ? "picnic"
          : record?.status === "bought" ? "bought" : "supermarket",
      });
    }
    return { ...dn.dish, ingredients };
  });

  const supermarket = DEPARTMENTS
    .map((dept) => ({
      department: dept.id,
      items: items
        .filter((i) => i.department === dept.id
          && (i.status === "supermarket" || i.status === "bought"))
        .sort((a, b) => (a.label ?? a.key).localeCompare(b.label ?? b.key)),
    }))
    .filter((g) => g.items.length > 0);

  const picnicItems = items.filter((i) => i.status === "picnic");
  const priced = picnicItems.filter((i) => i.picnic?.priceCents != null);
  return {
    items, dishes, supermarket,
    summary: {
      total: items.length,
      home: items.filter((i) => i.status === "home").length,
      picnic: picnicItems.length,
      supermarket: items.filter((i) => i.status === "supermarket").length,
      bought: items.filter((i) => i.status === "bought").length,
      picnicTotalCents: priced.length
        ? priced.reduce((a, i) => a + (i.picnic!.priceCents! * (i.picnic?.packs ?? i.packs ?? 1)), 0)
        : null,
    },
  };
}
