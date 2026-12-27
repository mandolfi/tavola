import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { ideaPrompt, parseIdea } from "@/lib/idea";
import { importFile, importOld, isOldState } from "@/lib/import";
import { makePlan } from "@/lib/planner";
import { decryptToken, encryptToken } from "@/lib/picnic";
import { shoppingList } from "@/lib/shopping";
import { initialState, newMenu, rollover } from "@/lib/state";
import { family } from "./family";
import type { State } from "@/lib/types";

const thursday = "2026-12-31", start = "2027-01-02";
const oneDinner = (pantryQty: number): State => {
  const s = family();
  s.pantry = pantryQty ? [{ id: "p", ingredient: "penne", name: "Penne", qty: pantryQty }, { id: "z", ingredient: "zucchini", name: "Zucchine", qty: pantryQty }] : [];
  s.plan = { start, approved: true, meals: [{ date: start, parts: [{ dishId: "pasta-zucchine", people: ["a", "b"] }] }] };
  return s;
};

describe("shopping list", () => {
  it("subtracts what is at home, rounds up to packs, splits the two shops", () => {
    const { lines, staples } = shoppingList(oneDinner(100), oneDinner(100).plan!);
    const zucchini = lines.find((l) => l.id === "zucchini")!;
    expect(zucchini).toMatchObject({ need: 300, fromHome: 100, buy: 200, channel: "shop" });
    expect(lines.find((l) => l.id === "parmesan")!.channel).toBe("picnic");
    expect(lines.find((l) => l.id === "olive_oil")).toBeUndefined();
    expect(staples.map((l) => l.id)).toContain("olive_oil");
  });

  it("counts breakfasts and leftovers", () => {
    const s = oneDinner(0);
    s.people[0].breakfast = [{ id: "milk", qty: 200 }];
    s.plan!.meals.push({ date: addDays(start, 1), parts: [{ dishId: "pasta-zucchine", people: ["a"], leftover: true }] });
    const { lines } = shoppingList(s, s.plan!);
    expect(lines.find((l) => l.id === "milk")!.need).toBe(1400);
    expect(lines.find((l) => l.id === "zucchini")!.need).toBe(450);
  });
});

describe("week to week", () => {
  it("estimates the pantry from Thursday, only once, adding what was bought", () => {
    const s = oneDinner(100);
    s.done = { parmesan: true };
    expect(rollover(s, addDays(start, 4))).toBe(s);
    const after = rollover(s, addDays(start, 5));
    expect(after.pantry.map((i) => i.ingredient)).toEqual(["parmesan"]);
    expect(after.pantry[0].qty).toBeGreaterThan(0);
    expect(rollover(after, addDays(start, 6))).toBe(after);
  });

  it("plans next week, remembering the approved one", () => {
    const s = oneDinner(0);
    const next = newMenu(s, addDays(start, 5), 1);
    expect(next.plan!.start).toBe(addDays(start, 7));
    expect(next.current!.start).toBe(start);
    expect(next.history).toEqual([{ start, dishIds: ["pasta-zucchine"] }]);
    expect(newMenu(family(), thursday, 1).plan!.start).toBe(start);
  });
});

describe("ideas and imports", () => {
  it("builds a prompt without names and reads the answer back", () => {
    const s = family();
    s.people[0].name = "Zelda";
    s.people[0].dislikes = ["mushroom"];
    const prompt = ideaPrompt(s, "senza pasta");
    expect(prompt).not.toContain("Zelda");
    expect(prompt).toContain("senza pasta");
    const d = parseIdea('ecco:\n```json\n{"name":"Orzo","minutes":20,"tags":["veg","x"],"ingredients":[{"id":"zucchini","qty":100},{"id":"nope","qty":2}]}\n```', "i1")!;
    expect(d).toMatchObject({ name: "Orzo", tags: ["veg"], ingredients: [{ id: "zucchini", qty: 100 }], status: "new" });
    expect(parseIdea("boh", "i2")).toBeNull();
  });

  it("imports the old app export and a CSV recipe book, skipping duplicates", async () => {
    const old = JSON.stringify({
      persons: [{ id: "p1", name: "Uno", age: 40, presenceDays: { dinner: [true, true, true, true, true, true, false] } }],
      inventory: [{ id: "i", ingredientId: "spinach", name: "Spinaci", qty: 2, unit: "pack", packSize: 250, expiresOn: start }],
      customRecipes: [{ name: "Riso mio", ingredientsText: "Riso 320 g", servings: 4, vegetable: true, incompatibleMembers: ["Uno"] }],
    });
    const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
    const a = await importFile(family(), "tavola-export.json", enc(old));
    expect(a.added).toBe(1);
    expect(a.state.pantry[0]).toMatchObject({ ingredient: "spinach", qty: 500 });
    expect(a.state.people[0].home[6]).toBe(false);
    expect(a.state.dishes.at(-1)).toMatchObject({ name: "Riso mio", notFor: ["p1"], ingredients: [{ id: "rice", qty: 80 }] });
    const csv = "name,ingredients_list,servings,fish\nPesce nuovo,\"Filetto di merluzzo 600 g\",4,true\nPasta al tonno,,4,true\n";
    const b = await importFile(family(), "libro.csv", enc(csv));
    expect(b.added).toBe(1);
    expect(b.state.dishes.at(-1)!.tags).toEqual(["fish"]);
  });

  it("keeps diets and hand-written dislikes when importing", async () => {
    const old = JSON.stringify({ persons: [{ id: "p", name: "Due", age: 40, diets: ["vegetarian", "lactoseFree"], allergies: ["nuts"], dislikes: ["funghi"] }] });
    const { state } = await importFile(family(), "x.json", new TextEncoder().encode(old).buffer as ArrayBuffer);
    expect(state.people[0].dislikes).toEqual(expect.arrayContaining(["mushroom", "ham", "salmon_fillet"]));
    expect(state.people[0].allergies.sort()).toEqual(["milk", "tree_nuts"]);
  });

  it("encrypts the Picnic token", () => {
    const key = Buffer.alloc(32, 7).toString("base64");
    expect(decryptToken(encryptToken("secret", key), key)).toBe("secret");
  });
});

describe("data saved by the previous app", () => {
  const old = {
    persons: [
      { id: "p1", name: "Uno", age: 40, presence: { dinner: [true, false] as [boolean, boolean] }, breakfast: { preset: "custom", items: [{ ingredientId: "oats", qty: 50 }] } },
      { id: "p2", name: "Due", age: 6 },
    ],
    inventory: [{ id: "i", ingredientId: "", name: "Avanzi", qty: 1, unit: "pc" }],
    fixedMeals: [{ day: 5, meal: "dinner", preset: "frozenPizza" }, { day: 1, meal: "lunch", preset: "grill" }],
    customItems: [{ id: "c", name: "Candele" }],
  };

  it("is converted with family, habits and pantry", () => {
    expect(isOldState(old)).toBe(true);
    const s = importOld(family(), old);
    expect(s.people.map((p) => p.name)).toEqual(["Uno", "Due"]);
    expect(s.people[0].home).toEqual([true, true, true, true, true, false, false]);
    expect(s.people[0].breakfast).toEqual([{ id: "oats", qty: 50 }]);
    expect(s.people[1].breakfast).toEqual([{ id: "milk", qty: 250 }, { id: "muesli", qty: 60 }]);
    expect(s.fixed).toEqual({ 5: "fixed-frozenPizza" });
    expect(s.pantry[0]).toMatchObject({ ingredient: null, name: "Avanzi" });
    expect(s.extras).toEqual([{ id: "x-c", name: "Candele", channel: "shop" }]);
  });

  it("uses a fixed dinner only on its evening", () => {
    const s = importOld(family(), old);
    for (let seed = 0; seed < 10; seed++) {
      const meals = makePlan(s, "2027-01-02", seed).meals;
      expect(meals.map((m) => m.parts.some((p) => p.dishId === "fixed-frozenPizza"))).toEqual([true, false, false, false, false, false, false]);
    }
  });
});

it("ships without any person", () => {
  expect(initialState().people).toEqual([]);
});
