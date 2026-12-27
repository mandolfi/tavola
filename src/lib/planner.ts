import { addDays, daysBetween, weekday } from "./dates";
import { ingredientById } from "./ingredients";
import type { Broken, Dish, Meal, Part, Person, Plan, State, Tag } from "./types";

/** Hard constraints: never relaxed. */
export function canEat(dish: Dish, person: Person): boolean {
  if (dish.status === "banned" || dish.notFor.includes(person.id)) return false;
  return dish.ingredients.every((a) => !person.dislikes.includes(a.id)
    && !ingredientById.get(a.id)?.allergens.some((x) => person.allergies.includes(x)));
}

type Counts = Record<string, Partial<Record<Tag, number>>>;
interface Week { counts: Counts; used: Set<string>; leftovers: number; novelty: boolean; usedPantry: Set<string> }

const emptyWeek = (): Week => ({ counts: {}, used: new Set(), leftovers: 0, novelty: false, usedPantry: new Set() });

function record(week: Week, state: State, meal: Meal) {
  for (const part of meal.parts) {
    const dish = state.dishes.find((d) => d.id === part.dishId);
    if (!dish) continue;
    for (const p of part.people) {
      const c = (week.counts[p] ??= {});
      for (const tag of dish.tags) c[tag] = (c[tag] ?? 0) + 1;
    }
    week.used.add(dish.id);
    if (part.leftover) week.leftovers++;
    if (dish.status === "new") week.novelty = true;
    for (const item of expiring(state, dish, meal.date, week)) week.usedPantry.add(item);
  }
}

/** Pantry entries this dish would use up before they go bad. */
function expiring(state: State, dish: Dish, date: string, week: Week): string[] {
  return state.pantry.filter((i) => i.ingredient && i.useBy && !week.usedPantry.has(i.id)
    && daysBetween(date, i.useBy) >= -1 && daysBetween(date, i.useBy) <= 8
    && dish.ingredients.some((a) => a.id === i.ingredient)).map((i) => i.id);
}

const maxima = (state: State): [Tag, number][] => [
  ["fish", state.rules.fishMax], ["meat", state.rules.meatMax], ["pasta", state.rules.pastaMax],
  ["burger", state.rules.burgerMax], ["toast", state.rules.toastMax],
];
const minima = (state: State): [Tag, number][] => [["fish", state.rules.fishMin], ["legume", state.rules.legumeMin]];

/** Stable pseudo-random tie break, so "another menu" differs. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Days since the dish was last planned in a past week (large = long ago). */
function age(state: State, dishId: string): number {
  const i = [...state.history].reverse().findIndex((h) => h.dishIds.includes(dishId));
  return i < 0 ? 99 : i;
}

interface Option { parts: Part[]; rank: number[] }

/**
 * Ranking, most important first (lower is better): broken maxima, missing
 * vegetables, repeats, too slow; a weekly minimum that cannot wait; food
 * about to expire; pans on the stove; wanted minimums, leftovers and the
 * weekly novelty; variety of categories; eaten last week; longest not eaten;
 * tie break.
 */
function rank(state: State, week: Week, date: string, daysLeft: number, parts: Part[], seed: number): number[] {
  let max = 0, veg = 0, repeat = 0, slow = 0, urgent = 0, wanted = 0, recent = 0, old = 0, same = 0, extraLeftover = 0;
  const saved = new Set<string>();
  for (const part of parts) {
    const dish = state.dishes.find((d) => d.id === part.dishId)!;
    for (const p of part.people) {
      const c = week.counts[p] ?? {};
      for (const [tag, limit] of maxima(state)) if (dish.tags.includes(tag) && (c[tag] ?? 0) >= limit) max++;
      for (const [tag, min] of minima(state)) {
        const missing = min - (c[tag] ?? 0);
        if (missing > 0 && dish.tags.includes(tag)) { wanted++; if (missing * 2 >= daysLeft) urgent++; }
      }
    }
    if (state.rules.vegAlways && !dish.tags.includes("veg")) veg++;
    if (!part.leftover) {
      if (week.used.has(dish.id) && !parts.some((x) => x !== part && x.dishId === dish.id)) repeat++;
      if (dish.minutes > state.rules.maxMinutes) slow++;
      recent += age(state, dish.id) === 0 ? 1 : 0;
      old += age(state, dish.id);
      if (dish.status === "new") {
        if (week.novelty) max++; else if (daysLeft <= 3) wanted += 2;
      }
    } else if (week.leftovers < state.rules.leftoverMin) wanted += 2;
    else extraLeftover++;
    // spread the categories over the week instead of repeating one
    for (const p of part.people) for (const tag of dish.tags) {
      if (tag === "fish" || tag === "meat" || tag === "legume" || tag === "pasta") same += week.counts[p]?.[tag] ?? -1; // -1: not had yet
    }
    expiring(state, dish, date, week).forEach((x) => saved.add(x));
  }
  const pans = parts.filter((p) => !p.leftover).length;
  const eaters = parts.reduce((n, p) => n + p.people.length, 0) || 1;
  const mean = pans ? old / pans : 99;
  // leftovers beyond the wanted number count like another pan
  return [max, veg, repeat, slow, -urgent, -saved.size, pans + extraLeftover, -wanted, same / eaters, recent, -mean,
    hash(seed + date + parts.map((p) => p.dishId).join())];
}

const compare = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};

/** One dish for everyone, or two dishes with each person on one of them. */
function options(state: State, week: Week, date: string, daysLeft: number, eaters: Person[], previous: Meal | undefined, seed: number): Option[] {
  const out: Option[] = [];
  const add = (parts: Part[]) => out.push({ parts, rank: rank(state, week, date, daysLeft, parts, seed) });
  const leftovers = (previous?.parts ?? []).filter((p) => !p.leftover && state.dishes.find((d) => d.id === p.dishId)?.keeps);
  const choices: { dish: Dish; leftover?: boolean; who: Person[] }[] = [
    ...state.dishes.filter((d) => !d.habitOnly).map((dish) => ({ dish, who: eaters.filter((p) => canEat(dish, p)) })),
    // leftovers only go to people who ate that dish yesterday
    ...leftovers.map((part) => {
      const dish = state.dishes.find((d) => d.id === part.dishId)!;
      return { dish, leftover: true, who: eaters.filter((p) => part.people.includes(p.id) && canEat(dish, p)) };
    }),
  ].filter((c) => c.who.length);
  const part = (c: (typeof choices)[number], people: Person[]): Part =>
    ({ dishId: c.dish.id, people: people.map((p) => p.id), ...(c.leftover ? { leftover: true } : {}) });
  for (const a of choices) {
    if (a.who.length === eaters.length) add([part(a, a.who)]);
    else for (const b of choices) {
      const rest = eaters.filter((p) => !a.who.includes(p));
      if (b.dish.id !== a.dish.id && rest.every((p) => b.who.includes(p))) add([part(a, a.who), part(b, rest)]);
    }
    // a second dish can also be a deliberate choice for some of the table
    for (const b of choices) {
      if (a.dish.id >= b.dish.id || a.who.length !== eaters.length || !(a.leftover || b.leftover)) continue;
      const [left, other] = a.leftover ? [a, b] : [b, a];
      const eating = eaters.filter((p) => previous?.parts.some((x) => x.dishId === left.dish.id && x.people.includes(p.id)));
      const rest = eaters.filter((p) => !eating.includes(p));
      if (eating.length && rest.length && rest.every((p) => other.who.includes(p))) add([part(left, eating), part(other, rest)]);
    }
  }
  return out.sort((x, y) => compare(x.rank, y.rank));
}

function broken(rankValues: number[]): Broken[] {
  const names: Broken[] = ["max", "veg", "repeat", "minutes"];
  return names.filter((_, i) => rankValues[i] > 0);
}

export function eatersOn(state: State, date: string): Person[] {
  return state.people.filter((p) => p.home[weekday(date)]);
}

/** Build the seven dinners from `start` (a Saturday). Locked evenings stay. */
export function makePlan(state: State, start: string, seed = 0): Plan {
  const week = emptyWeek();
  const locked = new Map((state.plan?.start === start ? state.plan.meals : [])
    .filter((m) => m.locked).map((m) => [m.date, m]));
  // locked and habitual evenings count before anything else is chosen
  const given = new Map<string, Meal>();
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    const keep = locked.get(date);
    const habit = state.dishes.find((d) => d.id === state.fixed[weekday(date)]);
    const people = habit ? eatersOn(state, date).filter((p) => canEat(habit, p)) : [];
    const meal = keep ?? (habit && people.length ? { date, parts: [{ dishId: habit.id, people: people.map((p) => p.id) }] } : null);
    if (meal) { given.set(date, meal); record(week, state, meal); }
  }
  const meals: Meal[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    const fixed = given.get(date);
    const eaters = eatersOn(state, date).filter((p) => !fixed?.parts.some((x) => x.people.includes(p.id)));
    if (fixed && (fixed.locked || !eaters.length)) { meals.push(fixed); continue; }
    if (!eaters.length) { meals.push({ date, parts: [] }); continue; }
    const best = options(state, week, date, 7 - i, eaters, meals[i - 1], seed)[0];
    const meal: Meal = best
      ? { date, parts: [...(fixed?.parts ?? []), ...best.parts], broken: broken(best.rank) }
      : { date, parts: fixed?.parts ?? [], broken: ["nothing"] };
    record(week, state, { ...meal, parts: best?.parts ?? [] });
    meals.push(meal);
  }
  return { start, meals, approved: false };
}

/** Best other dishes for one part of one evening. */
export function alternatives(state: State, plan: Plan, date: string, index: number, limit = 3): Dish[] {
  const meal = plan.meals.find((m) => m.date === date);
  const part = meal?.parts[index];
  if (!part) return [];
  const week = emptyWeek();
  for (const m of plan.meals) if (m.date !== date) record(week, state, m);
  const people = state.people.filter((p) => part.people.includes(p.id));
  return state.dishes
    .filter((d) => d.id !== part.dishId && !d.habitOnly && people.every((p) => canEat(d, p)))
    .map((d) => ({ d, r: rank(state, week, date, 4, [{ dishId: d.id, people: part.people }], 0) }))
    .sort((a, b) => compare(a.r, b.r))
    .slice(0, limit)
    .map((x) => x.d);
}

/** A leftover is only real if the same people's dish was cooked the day before. */
export function fixLeftovers(plan: Plan): Plan {
  return {
    ...plan,
    meals: plan.meals.map((meal, i) => ({
      ...meal,
      parts: meal.parts.map((part) => {
        if (!part.leftover) return part;
        const source = plan.meals[i - 1]?.parts.some((p) => !p.leftover && p.dishId === part.dishId);
        return source ? part : { dishId: part.dishId, people: part.people };
      }),
    })),
  };
}

export function setDish(plan: Plan, date: string, index: number, dishId: string): Plan {
  return fixLeftovers({
    ...plan, approved: false,
    meals: plan.meals.map((m) => m.date !== date ? m : {
      ...m, broken: [], parts: m.parts.map((p, i) => i === index ? { dishId, people: p.people } : p),
    }),
  });
}

export function swapDays(plan: Plan, a: string, b: string): Plan {
  const x = plan.meals.find((m) => m.date === a), y = plan.meals.find((m) => m.date === b);
  if (!x || !y) return plan;
  return fixLeftovers({
    ...plan, approved: false,
    meals: plan.meals.map((m) => m.date === a ? { ...y, date: a } : m.date === b ? { ...x, date: b } : m),
  });
}
