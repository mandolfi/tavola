import { describe, expect, it } from "vitest";
import { generatePlan, isPresent, removeEater, slotVariants } from "../src/lib/core";
import { demoState, normalizeState } from "../src/lib/state";
import {
  addPersonToMeal, closeWeek, mergeWeek, planNextWeek, presenceKey, weekPersons, weekView,
} from "../src/lib/weeks";

const base = demoState();
const state = { ...base, fixedMeals: [], slots: generatePlan({ persons: base.persons, inventory: base.inventory, settings: base.settings }) };
const eaters = (slots: typeof state.slots, day: number) =>
  slotVariants(slots.find((s) => s.day === day && s.meal === "dinner")!, state.persons).flatMap((v) => v.personIds).sort();

describe("two weeks", () => {
  const next = planNextWeek(state);

  it("plans the next week and leaves the current one alone", () => {
    expect(next.slots).toBe(state.slots);
    expect(next.nextSlots.length).toBeGreaterThan(0);
    expect(next).toMatchObject({ accepted: false, purchases: {}, nextPresence: {} });
  });

  it("changes who eats for one week only", () => {
    const view = weekView(next, "next");
    const variant = slotVariants(view.slots.find((s) => s.day === 0 && s.meal === "dinner")!, view.persons)[0];
    const id = variant.personIds[0];
    const out = mergeWeek(next, view, {
      ...view, weekPresence: { [presenceKey(0, "dinner", id)]: false },
      slots: removeEater(view.slots, view.persons, 0, "dinner", variant.personIds, id),
    }, "next");
    expect(out.persons).toBe(next.persons);
    expect(out.slots).toBe(next.slots);
    const person = weekView(out, "next").persons.find((p) => p.id === id)!;
    expect(isPresent(person, 0, "dinner")).toBe(false);
    expect(isPresent(weekView(out, "current").persons.find((p) => p.id === id)!, 0, "dinner")).toBe(true);
    // a new proposal does not bring them back
    const again = generatePlan({ persons: weekView(out, "next").persons, inventory: out.inventory, settings: { ...out.settings, seed: 99 }, existing: out.nextSlots });
    expect(eaters(again, 0)).not.toContain(id);
  });

  it("adds a person to an empty meal without touching the others", () => {
    const off = Object.fromEntries(state.persons.map((p) => [presenceKey(1, "dinner", p.id), false]));
    const persons = weekPersons(state.persons, off);
    const empty = { ...state, presence: off, slots: generatePlan({ persons, inventory: state.inventory, settings: state.settings }) };
    const view = weekView(empty, "current");
    const id = state.persons[0].id;
    const added = addPersonToMeal(view, 1, "dinner", id);
    expect(eaters(added.slots, 1)).toEqual([id]);
    const rest = (slots: typeof state.slots) => slots.filter((s) => !(s.day === 1 && s.meal === "dinner"));
    expect(rest(added.slots)).toEqual(rest(view.slots));
    expect(added.weekPresence[presenceKey(1, "dinner", id)]).toBe(true);
  });

  it("closing makes the next week current and empties the next", () => {
    const shopped = { ...next, checked: ["milk"], customItems: [{ id: "x", name: "Schwamm", qty: 1 }] };
    const closed = closeWeek(shopped);
    expect(closed.slots).toBe(next.nextSlots);
    expect(closed).toMatchObject({ nextSlots: [], nextPresence: {}, checked: [], customItems: [], purchases: {} });
    expect(closeWeek(closed)).toBe(closed);
  });

  it("reads a state saved before the change, and ignores removed people", () => {
    const old = { ...state } as Record<string, unknown>;
    delete old.nextSlots; delete old.presence; delete old.nextPresence;
    const read = normalizeState(old);
    expect(read).toMatchObject({ nextSlots: [], presence: {}, nextPresence: {} });
    expect(weekPersons(read.persons, { [presenceKey(0, "dinner", "gone")]: false })).toEqual(read.persons);
  });
});
