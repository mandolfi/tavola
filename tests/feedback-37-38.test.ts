// CR37 icon + CR38 orphan leftovers. Synthetic fixtures only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assignManualDish, generatePlan, isValidLeftover, leftoverExtraServings,
  moveVariantSwap, repairLeftovers, setCustomRecipes, slotVariants,
  swapVariantRecipe, type PlanSlot,
} from "../src/lib/core";
import { customRecipesToRecipes, emptyCustomRecipe } from "../src/lib/custom-recipes";
import { buildGroceryPlan } from "../src/lib/grocery";
import { demoState, normalizeState } from "../src/lib/state";

const slot = (day: number, meal: PlanSlot["meal"], recipeId: string,
  personIds: string[], extra: Partial<PlanSlot> = {}): PlanSlot => ({
  day, meal, recipeId, locked: false, skipped: false,
  servingsOverride: null, leftover: false,
  variants: [{ personIds, recipeId }], ...extra,
});

function squagliettosoPlan(personIds: string[]): PlanSlot[] {
  // the reported screenshot: Friday lunch leftovers of a dish never cooked.
  return [
    slot(3, "dinner", "generic-thu-dinner", personIds),
    slot(4, "lunch", "squagliettoso", personIds, {
      leftover: true,
      variants: [{
        personIds, recipeId: "squagliettoso", leftover: true,
        leftoverFrom: { day: 3, meal: "dinner" },
      }],
    }),
  ];
}

describe("CR38 orphan leftovers", () => {
  it("repairs the Squagliettoso case: orphan becomes a cooked dish", () => {
    const state = demoState();
    const ids = [state.persons[0].id];
    const { slots, changed } = repairLeftovers(squagliettosoPlan(ids), state.persons);
    expect(changed).toBe(true);
    const fri = slots.find((s) => s.day === 4)!;
    expect(fri.variants![0].leftover).toBeFalsy();
    expect(fri.variants![0].leftoverFrom).toBeUndefined();
    expect(fri.recipeId).toBe("squagliettoso");
  });

  it("saved plans are repaired on load (normalizeState)", () => {
    const state = demoState();
    const loaded = normalizeState({
      ...state, slots: squagliettosoPlan([state.persons[0].id]),
    });
    const fri = loaded.slots.find((s) => s.day === 4 && s.meal === "lunch")!;
    expect(fri.variants![0].leftover).toBeFalsy();
  });

  it("valid leftover: same dish cooked previous day, overlapping eaters", () => {
    const state = demoState();
    const [a, b] = state.persons;
    const plan: PlanSlot[] = [
      slot(3, "dinner", "dish-x", [a.id, b.id]),
      slot(4, "lunch", "dish-x", [a.id], {
        leftover: true,
        variants: [{ personIds: [a.id], recipeId: "dish-x", leftover: true,
          leftoverFrom: { day: 3, meal: "dinner" } }],
      }),
    ];
    expect(repairLeftovers(plan, state.persons).changed).toBe(false);
    expect(leftoverExtraServings(plan, state.persons, 3, "dinner", "dish-x"))
      .toBeGreaterThan(0);
    // Non-overlapping eaters: orphan even with identical dish.
    const disjoint: PlanSlot[] = [
      slot(3, "dinner", "dish-x", [b.id]),
      slot(4, "lunch", "dish-x", [a.id], {
        leftover: true,
        variants: [{ personIds: [a.id], recipeId: "dish-x", leftover: true,
          leftoverFrom: { day: 3, meal: "dinner" } }],
      }),
    ];
    expect(repairLeftovers(disjoint, state.persons).slots[1]
      .variants![0].leftover).toBeFalsy();
  });

  it("swapping, moving or pinning over the source disconnects leftovers", () => {
    const state = demoState();
    const ids = [state.persons[0].id];
    const base: PlanSlot[] = [
      slot(2, "dinner", "zucchini-ricotta-penne", ids),
      slot(3, "dinner", "penne-tomato-mozzarella", ids),
      slot(4, "lunch", "penne-tomato-mozzarella", ids, {
        leftover: true,
        variants: [{ personIds: ids, recipeId: "penne-tomato-mozzarella", leftover: true,
          leftoverFrom: { day: 3, meal: "dinner" } }],
      }),
    ];
    const swapped = swapVariantRecipe(base, state.persons, 3, "dinner", ids, "zucchini-ricotta-penne");
    expect(swapped.find((s) => s.day === 4)!.variants![0].leftover).toBeFalsy();
    const pinned = assignManualDish(base, state.persons, 3, "dinner", "zucchini-ricotta-penne", ids);
    expect(pinned.find((s) => s.day === 4)!.variants![0].leftover).toBeFalsy();
    const moved = moveVariantSwap(base, state.persons, [],
      { day: 3, meal: "dinner" }, 2, ids);
    expect(moved.error).toBeUndefined();
    expect(moved.slots.find((s) => s.day === 4)!.variants![0].leftover).toBeFalsy();
  });

  it("optimizer invariant with a user recipe book, several seeds", () => {
    const state = demoState();
    const book = Array.from({ length: 30 }, (_, i) => ({
      ...emptyCustomRecipe(`book-${i}`), name: `Generic book dish ${i}`,
      carbs: i % 2 === 0, vegetable: true, kids: "Both" as const,
      frequencyNum: 2, ingredientsText: "Spaghetti 320 g, Pomodori 400 g",
      servings: 4,
    }));
    setCustomRecipes(customRecipesToRecipes(book));
    for (const seed of [1, 7, 42, 99]) {
      const plan = generatePlan({
        persons: state.persons, inventory: state.inventory,
        settings: { ...state.settings, seed, recipeSource: "mine" },
        fixedMeals: state.fixedMeals,
      });
      for (const s of plan) {
        for (const v of slotVariants(s, state.persons)) {
          if (v.leftover) {
            expect(isValidLeftover(plan, state.persons, s, v),
              `seed ${seed} day ${s.day} ${s.meal} ${v.recipeId}`).toBe(true);
          }
        }
      }
    }
    setCustomRecipes([]);
  });

  it("grocery source dish carries the extra leftover servings", () => {
    const state = demoState();
    const dish = {
      ...emptyCustomRecipe("dish-x"), name: "Generic dish X", carbs: true,
      kids: "Both" as const, ingredientsText: "Pomodori 400 g", servings: 4,
    };
    setCustomRecipes(customRecipesToRecipes([dish]));
    const ids = [state.persons[0].id];
    const plan: PlanSlot[] = [
      slot(3, "dinner", "dish-x", ids),
      slot(4, "lunch", "dish-x", ids, {
        leftover: true,
        variants: [{ personIds: ids, recipeId: "dish-x", leftover: true,
          leftoverFrom: { day: 3, meal: "dinner" } }],
      }),
    ];
    const grocery = buildGroceryPlan({
      slots: plan, persons: state.persons, inventory: [], fixedMeals: [],
    });
    const tomato = grocery.items.find((i) => i.ingredientId === "tomato")!;
    // 100 g/serving x (1 cooked + 1 leftover serving).
    expect(tomato.needed).toBe(200);
    setCustomRecipes([]);
  });
});

describe("CR37 icon", () => {
  it("target mark in favicon, public icon and logo component", () => {
    for (const path of ["public/icon.svg", "src/app/icon.svg",
      "src/components/TavolaLogo.tsx", "src/app/apple-icon.tsx"]) {
      const text = readFileSync(path, "utf8");
      expect(text).toContain("#2D4335");
      expect(text).toContain("#F9F4E8");
      expect(text).toContain("#AE5C39");
    }
    expect(readFileSync("src/app/manifest.ts", "utf8")).toContain("/icon.svg");
  });
});
