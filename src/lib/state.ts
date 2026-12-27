import { addDays, nextSaturday } from "./dates";
import { NEW_DISHES, STARTER_DISHES } from "./dishes";
import { ingredientById, STAPLES } from "./ingredients";
import { makePlan } from "./planner";
import { needs, shoppingList } from "./shopping";
import type { Person, State } from "./types";

export const person = (id: string, name: string, portion = 1): Person =>
  ({ id, name, portion, dislikes: [], allergies: [], home: Array(7).fill(true), breakfast: [] });

export function initialState(): State {
  return {
    v: 1,
    people: [person("a", "Adulto 1"), person("b", "Adulto 2"), person("c", "Bambino 1", 0.6), person("d", "Bambino 2", 0.6)],
    pantry: [],
    dishes: structuredClone([...STARTER_DISHES, ...NEW_DISHES]),
    rules: { fishMin: 1, fishMax: 2, legumeMin: 2, meatMax: 2, pastaMax: 3, burgerMax: 1, toastMax: 1, maxMinutes: 30, vegAlways: true, leftoverMin: 1 },
    fixed: {}, plan: null, current: null, history: [], channel: {}, done: {}, extras: [],
  };
}

export const isState = (x: unknown): x is State => {
  const s = x as State;
  return Boolean(s && s.v === 1 && Array.isArray(s.people) && Array.isArray(s.pantry) && Array.isArray(s.dishes));
};

/** "Fai il menu": plan the week from next Saturday. */
export function newMenu(state: State, today: string, seed: number): State {
  const start = nextSaturday(today);
  const old = state.plan && state.plan.start !== start ? state.plan : null;
  const history = old?.approved
    ? [...state.history, { start: old.start, dishIds: old.meals.flatMap((m) => m.parts.map((p) => p.dishId)) }].slice(-4)
    : state.history;
  const next = { ...state, history, current: old?.approved ? old : state.current };
  return { ...next, plan: makePlan(next, start, seed), done: old ? {} : state.done };
}

/**
 * From Thursday of an approved week, estimate what is left: add what was
 * ticked as bought, remove what the week eats. The user corrects the rest.
 */
export function rollover(state: State, today: string): State {
  const plan = state.plan;
  if (!plan?.approved || plan.rolled || today < addDays(plan.start, 5)) return state;
  let pantry = state.pantry.map((i) => ({ ...i }));
  for (const line of shoppingList(state, plan).lines) {
    if (!state.done[line.id]) continue;
    pantry.push({ id: `${plan.start}-${line.id}`, ingredient: line.id, name: line.ingredient.names.it, qty: line.packs * line.ingredient.pack });
  }
  for (const [id, need] of needs(state, plan)) {
    if (STAPLES.has(id) || !ingredientById.has(id)) continue;
    let left = need;
    for (const item of pantry.filter((i) => i.ingredient === id).sort((a, b) => (a.useBy ?? "9").localeCompare(b.useBy ?? "9"))) {
      const take = Math.min(left, item.qty);
      item.qty = Math.round((item.qty - take) * 10) / 10;
      left -= take;
    }
  }
  pantry = pantry.filter((i) => i.qty > 0);
  return { ...state, pantry, plan: { ...plan, rolled: true }, done: {}, extras: [] };
}
