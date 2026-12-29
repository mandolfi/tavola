// Two weeks: the one being eaten (`slots`) and the one being prepared
// (`nextSlots`). Who eats at home is the family default, plus exceptions that
// belong to one week only.
import {
  expandPresence, generatePlan, repairLeftovers, slotVariants, type InventoryItem, type MealType, type Person,
} from "./core";
import { consume, mealKey, mealNeeds, putBack } from "./pantry";
import type { HouseholdState } from "./state";

export type WeekId = "current" | "next";
export type Presence = Record<string, boolean>;
export interface WeekView extends HouseholdState { weekPresence: Presence }
type Weather = Parameters<typeof generatePlan>[0]["weatherByDay"];

export const presenceKey = (day: number, meal: MealType, personId: string) => `${day}-${meal}-${personId}`;

export function weekPersons(persons: Person[], presence: Presence = {}): Person[] {
  const keys = Object.keys(presence);
  if (!keys.length) return persons;
  return persons.map((person) => {
    let days: ReturnType<typeof expandPresence> | null = null;
    for (const key of keys) {
      const [day, meal, ...id] = key.split("-");
      if (id.join("-") !== person.id) continue;
      days ??= expandPresence(person);
      days[meal as MealType] = [...days[meal as MealType]];
      days[meal as MealType][Number(day)] = presence[key];
    }
    return days ? { ...person, presenceDays: days } : person;
  });
}

/** One week seen as a whole household state, so the screens need no changes. */
export function weekView(state: HouseholdState, which: WeekId): WeekView {
  const weekPresence = which === "next" ? state.nextPresence : state.presence;
  return {
    ...state, weekPresence,
    slots: which === "next" ? state.nextSlots : state.slots,
    persons: weekPersons(state.persons, weekPresence),
  };
}

/** Write an edited view back; the family itself only if it was edited. */
export function mergeWeek(state: HouseholdState, view: WeekView, edited: WeekView, which: WeekId): HouseholdState {
  const { weekPresence, slots, persons, ...rest } = edited;
  const out = { ...state, ...rest, slots: state.slots, persons: persons === view.persons ? state.persons : persons };
  return which === "next"
    ? { ...out, nextSlots: slots, nextPresence: weekPresence }
    : { ...out, slots, presence: weekPresence };
}

/** Put one person at an empty meal: only that meal gets a new dish. */
export function addPersonToMeal(
  view: WeekView, day: number, meal: MealType, personId: string, weatherByDay?: Weather,
): WeekView {
  const weekPresence = { ...view.weekPresence };
  // nobody was eating, so only the person just added does
  for (const p of view.persons) weekPresence[presenceKey(day, meal, p.id)] = p.id === personId;
  const persons = weekPersons(view.persons, weekPresence);
  const others = view.slots.filter((s) => !(s.day === day && s.meal === meal));
  const made = generatePlan({
    persons, inventory: view.inventory, settings: view.settings, fixedMeals: view.fixedMeals,
    existing: others.map((s) => ({ ...s, locked: true })), weatherByDay,
  }).find((s) => s.day === day && s.meal === meal);
  if (!made) return { ...view, weekPresence, persons };
  const had = view.slots.some((s) => s.day === day && s.meal === meal);
  const slots = had
    ? view.slots.map((s) => (s.day === day && s.meal === meal ? made : s))
    : [...view.slots, made];
  return { ...view, weekPresence, persons, slots: repairLeftovers(slots, persons).slots };
}

export function planNextWeek(state: HouseholdState, weatherByDay?: Weather): HouseholdState {
  const settings = { ...state.settings, seed: state.settings.seed + 1 };
  return {
    ...state, settings, accepted: false, purchases: {}, checked: [], packOverrides: {},
    shopChoice: {}, noHome: {}, order: null,
    nextPresence: {},
    nextSlots: generatePlan({
      persons: state.persons, inventory: projectedInventory(state), settings, fixedMeals: state.fixedMeals,
      avoidRecipeIds: [...new Set(state.slots.flatMap((x) =>
        slotVariants(x, state.persons).map((v) => v.recipeId)))],
      weatherByDay,
    }),
  };
}

/** What will be left for next week: today's stock minus this week's meals
 *  not yet marked as eaten. */
export function projectedInventory(state: HouseholdState): InventoryItem[] {
  const persons = weekPersons(state.persons, state.presence);
  return consume(state.inventory, mealNeeds(state.slots, persons, state.fixedMeals,
    (day, meal) => !state.eaten[mealKey(day, meal)])).inventory;
}

/** Mark a meal of the current week as eaten, or take the mark back. */
export function toggleEaten(state: HouseholdState, day: number, meal: MealType): HouseholdState {
  const key = mealKey(day, meal);
  const eaten = { ...state.eaten };
  if (eaten[key]) {
    const inventory = putBack(state.inventory, eaten[key]);
    delete eaten[key];
    return { ...state, eaten, inventory };
  }
  const { inventory, taken } = consume(state.inventory, mealNeeds(
    state.slots, weekPersons(state.persons, state.presence), state.fixedMeals,
    (d, m) => d === day && m === meal));
  eaten[key] = taken;
  return { ...state, eaten, inventory };
}

/** The next week becomes the current one and its shopping is over. */
export function closeWeek(state: HouseholdState): HouseholdState {
  if (!state.nextSlots.length) return state;
  return {
    ...state, slots: state.nextSlots, presence: state.nextPresence, nextSlots: [], nextPresence: {},
    purchases: {}, checked: [], packOverrides: {}, customItems: [],
    shopChoice: {}, noHome: {}, eaten: {}, order: null,
    currentSkips: Object.entries(state.shopChoice).filter(([, c]) => c === "skip").map(([k]) => k),
  };
}
