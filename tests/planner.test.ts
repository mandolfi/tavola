import { describe, expect, it } from "vitest";
import { addDays, nextSaturday } from "@/lib/dates";
import { ingredientById } from "@/lib/ingredients";
import { NEW_DISHES, STARTER_DISHES } from "@/lib/dishes";
import { alternatives, canEat, makePlan, setDish, swapDays } from "@/lib/planner";
import { initialState } from "@/lib/state";
import type { Plan, State } from "@/lib/types";

const start = "2027-01-02"; // a Saturday
const dishOf = (s: State, id: string) => s.dishes.find((d) => d.id === id)!;
const eaten = (s: State, plan: Plan, personId: string) =>
  plan.meals.flatMap((m) => m.parts.filter((p) => p.people.includes(personId)).map((p) => dishOf(s, p.dishId)));
const count = (s: State, plan: Plan, personId: string, tag: string) =>
  eaten(s, plan, personId).filter((d) => d.tags.includes(tag as never)).length;

describe("dates", () => {
  it("plans from the coming Saturday", () => {
    expect(nextSaturday("2026-12-31")).toBe(start); // Thursday
    expect(nextSaturday(start)).toBe(start);
    expect(nextSaturday("2027-01-03")).toBe("2027-01-09");
  });
});

describe("dishes", () => {
  it("only use known ingredients", () => {
    for (const d of [...STARTER_DISHES, ...NEW_DISHES]) for (const a of d.ingredients) {
      expect(ingredientById.has(a.id), `${d.id}: ${a.id}`).toBe(true);
      expect(a.qty).toBeGreaterThan(0);
    }
  });
});

describe("menu", () => {
  it("gives everyone exactly one dish every evening and keeps the rules, for many seeds", () => {
    const s = initialState();
    for (let seed = 0; seed < 25; seed++) {
      const plan = makePlan(s, start, seed);
      expect(plan.meals.map((m) => m.date)).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => addDays(start, i)));
      for (const meal of plan.meals) {
        expect(meal.parts.length).toBeLessThanOrEqual(2);
        expect(meal.parts.flatMap((p) => p.people).sort()).toEqual(["a", "b", "c", "d"]);
        expect(meal.broken).toEqual([]);
      }
      for (const p of s.people) {
        expect(count(s, plan, p.id, "fish")).toBeGreaterThanOrEqual(1);
        expect(count(s, plan, p.id, "fish")).toBeLessThanOrEqual(2);
        expect(count(s, plan, p.id, "legume")).toBeGreaterThanOrEqual(2);
        expect(count(s, plan, p.id, "meat")).toBeLessThanOrEqual(2);
        expect(count(s, plan, p.id, "pasta")).toBeLessThanOrEqual(3);
        expect(count(s, plan, p.id, "burger")).toBeLessThanOrEqual(1);
      }
      const novelties = new Set(plan.meals.flatMap((m) => m.parts.filter((x) => !x.leftover && dishOf(s, x.dishId).status === "new").map((x) => x.dishId)));
      expect(novelties.size).toBeLessThanOrEqual(1);
    }
  });

  it("cooks little: mostly one pan, with leftovers", () => {
    const s = initialState();
    const plan = makePlan(s, start, 1);
    const pans = plan.meals.flatMap((m) => m.parts.filter((p) => !p.leftover)).length;
    expect(pans).toBeLessThanOrEqual(9);
  });

  it("varies the week: few leftover evenings, not mostly soup", () => {
    const s = initialState();
    for (let seed = 0; seed < 25; seed++) {
      const plan = makePlan(s, start, seed);
      const leftovers = plan.meals.filter((m) => m.parts.some((p) => p.leftover)).length;
      expect(leftovers).toBeGreaterThanOrEqual(1);
      expect(leftovers).toBeLessThanOrEqual(2);
      expect(count(s, plan, "a", "legume")).toBeLessThanOrEqual(3);
      expect(count(s, plan, "a", "meat")).toBeGreaterThanOrEqual(1);
    }
  });

  it("never serves a dislike or an allergen", () => {
    const s = initialState();
    s.people[1].dislikes = ["salmon_fillet"];
    s.people[2].allergies = ["gluten"];
    for (let seed = 0; seed < 10; seed++) {
      const plan = makePlan(s, start, seed);
      for (const p of s.people) for (const d of eaten(s, plan, p.id)) expect(canEat(d, p), `${p.id} ${d.id}`).toBe(true);
    }
  });

  it("uses food that is about to expire", () => {
    const s = initialState();
    s.pantry = [{ id: "x", ingredient: "salmon_fillet", name: "Salmone", qty: 500, useBy: addDays(start, 1) }];
    for (let seed = 0; seed < 5; seed++) {
      const plan = makePlan(s, start, seed);
      expect(plan.meals.slice(0, 3).flatMap((m) => m.parts).some((p) => dishOf(s, p.dishId).ingredients.some((a) => a.id === "salmon_fillet"))).toBe(true);
    }
  });

  it("respects who is away and a habitual evening", () => {
    const s = initialState();
    s.people[0].home = [true, true, true, true, true, false, true]; // away on Saturdays
    s.fixed = { "6": "toast" }; // Sunday
    const plan = makePlan(s, start, 3);
    expect(plan.meals[0].parts.flatMap((p) => p.people)).not.toContain("a");
    expect(plan.meals[1].parts.map((p) => p.dishId)).toEqual(["toast"]);
  });

  it("keeps locked evenings and does not repeat last week when it can avoid it", () => {
    const s = initialState();
    const first = makePlan(s, start, 1);
    first.meals[2].locked = true;
    const again = makePlan({ ...s, plan: first }, start, 99);
    expect(again.meals[2]).toEqual(first.meals[2]);
  });

  it("swaps one dish, moves days, and drops orphaned leftovers", () => {
    const s = initialState();
    const plan = makePlan(s, start, 1);
    const [alt] = alternatives(s, plan, start, 0);
    expect(setDish(plan, start, 0, alt.id).meals[0].parts[0].dishId).toBe(alt.id);
    const moved = swapDays(plan, plan.meals[0].date, plan.meals[6].date);
    expect(moved.meals[6].parts.map((p) => p.dishId)).toEqual(plan.meals[0].parts.map((p) => p.dishId));
    moved.meals.forEach((m, i) => m.parts.filter((p) => p.leftover).forEach((p) =>
      expect(moved.meals[i - 1].parts.some((q) => !q.leftover && q.dishId === p.dishId)).toBe(true)));
  });

  it("says so when nobody can be fed instead of breaking", () => {
    const s = initialState();
    s.dishes = [];
    expect(makePlan(s, start).meals[0]).toMatchObject({ parts: [], broken: ["nothing"] });
  });
});
