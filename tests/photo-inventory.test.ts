import { describe, expect, it } from "vitest";
import { overLimit, usdFor } from "../src/lib/ai";
import type { InventoryItem } from "../src/lib/core";
import { handle, type InventoryDb } from "../src/lib/mcp";
import { applySeen, mergeSeen, notSeen, readSeen } from "../src/lib/photo-inventory";

const today = new Date("2026-12-30T12:00:00Z");
const home = (over: Partial<InventoryItem>): InventoryItem => ({
  id: "a", ingredientId: "carrot", name: "Carote", qty: 2, unit: "pc", location: "fridge",
  expiresOn: "2027-01-10", expiryBucket: "nextWeek", ...over,
});
const seen = (raw: object[]) => readSeen(raw);

describe("from photos to the at-home list", () => {
  it("keeps what is usable and finds the ingredient by name", () => {
    const [carrots] = seen([{ name: "Carote", qty: 9, unit: "pc", location: "fridge" }]);
    expect(carrots).toMatchObject({ ingredientId: "carrot", qty: 9, expiry: null, low: false });
    expect(seen([{ name: "" }, null as unknown as object])).toEqual([]);
    expect(seen([{ name: "Cosa", qty: -3, unit: "litri", location: "cantina", expiry: "boh" }])[0])
      .toMatchObject({ qty: 1, unit: "pc", location: "fridge", expiry: null });
  });

  it("counts a thing seen in two batches once", () => {
    const all = seen([{ name: "Carote", qty: 9, location: "fridge" }, { name: "carote", qty: 6, location: "fridge" }]);
    expect(mergeSeen(all)).toHaveLength(1);
    expect(mergeSeen(all)[0].qty).toBe(9);
  });

  it("updates, adds and removes only when asked", () => {
    const inventory = [home({}), home({ id: "b", ingredientId: "", name: "Speck" })];
    const list = seen([{ name: "Carote", qty: 9, location: "fridge" }, { name: "Tonno aperto", location: "fridge", expiry: "now" }]);
    expect(notSeen(inventory, list).map((i) => i.id)).toEqual(["b"]);
    const kept = applySeen(inventory, list, [], today);
    expect(kept).toMatchObject({ added: 1, updated: 1, removed: 0 });
    expect(kept.inventory.find((i) => i.id === "a")).toMatchObject({ qty: 9, expiresOn: "2027-01-10" });
    expect(kept.inventory.find((i) => i.name === "Tonno aperto")?.expiresOn).toBe("2026-12-31");
    expect(applySeen(inventory, list, ["b"], today).inventory.map((i) => i.id)).not.toContain("b");
  });

  it("only misses things in the places photographed", () => {
    const pantry = home({ id: "p", ingredientId: "", name: "Ceci", location: "pantry" });
    expect(notSeen([pantry], seen([{ name: "Carote", location: "fridge" }]))).toEqual([]);
  });

  it("stops at the limits", () => {
    const base = { mode: "included" as const, limitUsd: null, spent: 0, spentIncluded: 0, allIncluded: 0 };
    expect(overLimit(base)).toBeNull();
    expect(overLimit({ ...base, spentIncluded: 2 })).toBe("limit_included");
    expect(overLimit({ ...base, allIncluded: 10 })).toBe("limit_included");
    expect(overLimit({ ...base, mode: "own", allIncluded: 10 })).toBeNull();
    expect(overLimit({ ...base, limitUsd: 1, spent: 1 })).toBe("limit_own");
    expect(usdFor("claude-sonnet-5-6", 10_000, 3000)).toBeCloseTo(0.05);
  });
});

describe("the family's own Claude", () => {
  let inventory = [home({})];
  const db: InventoryDb = {
    read: async () => inventory,
    async change(fn) { const r = fn(inventory); inventory = r.inventory; return r.result; },
  };
  const call = async (name: string, args = {}) => {
    const reply = await handle(db, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    return (reply as { result: { content: { text: string }[]; isError?: boolean } }).result;
  };

  it("lists, reads and saves", async () => {
    const list = await handle(db, { jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(JSON.stringify(list)).toContain("save_inventory");
    expect((await call("get_inventory")).content[0].text).toContain("Carote");
    await call("save_inventory", { items: [{ name: "Carote", qty: 5, unit: "pc", location: "fridge" }] });
    expect(inventory).toHaveLength(1);
    expect(inventory[0].qty).toBe(5);
    expect((await call("save_inventory", { items: [] })).isError).toBe(true);
    await call("save_inventory", { items: [], remove_ids: ["a"] });
    expect(inventory).toHaveLength(0);
  });
});
