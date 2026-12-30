// The tools the family's own Claude gets: read the at-home list and update it. Nothing else.
import { applySeen, HOW_TO_READ, readSeen, SEEN_SCHEMA } from "./photo-inventory";
import type { InventoryItem } from "./core";

export interface InventoryDb {
  read(): Promise<InventoryItem[] | null>;
  /** applies the change to the latest list and saves it */
  change<T>(fn: (inventory: InventoryItem[]) => { inventory: InventoryItem[]; result: T }): Promise<T | null>;
}

const itemSchema = {
  ...SEEN_SCHEMA.properties.items.items,
  required: ["name", "qty", "unit", "location"],
};

export const TOOLS = [
  {
    name: "get_inventory",
    description: "The food at home: id, name, quantity, location and expiry date of each entry.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "save_inventory",
    description: "Add or update entries of the food at home, for example after reading photos. Same food in the same location is updated, not duplicated. Entries are removed only when their id is in remove_ids.",
    inputSchema: {
      type: "object", required: ["items"], additionalProperties: false,
      properties: {
        items: { type: "array", items: itemSchema },
        remove_ids: { type: "array", items: { type: "string" }, description: "ids from get_inventory that the user said to remove" },
      },
    },
  },
];

export const INSTRUCTIONS =
  "Tavola keeps a family's food at home. When the user sends photos of fridge, freezer or pantry: "
  + HOW_TO_READ
  + " Then call get_inventory, show the user the list you are going to save and, separately, the entries of the photographed places that you did not see; save with save_inventory only after the user confirms. Never remove an entry the user did not agree to remove. Speak the user's language and write names in it.";

const text = (value: unknown, isError = false) => ({
  content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
  ...(isError ? { isError: true } : {}),
});
const NO_HOME = "Open the Tavola app once first: there is no household data yet.";

async function call(db: InventoryDb, name: string, args: Record<string, unknown>) {
  if (name === "get_inventory") {
    const inventory = await db.read();
    return inventory ? text(inventory.map((i) => ({
      id: i.id, name: i.name, qty: i.qty, unit: i.unit, location: i.location, expiresOn: i.expiresOn,
      ...(i.low ? { low: true } : {}),
    }))) : text(NO_HOME, true);
  }
  if (name === "save_inventory") {
    const items = readSeen(args.items);
    const remove = Array.isArray(args.remove_ids) ? args.remove_ids.map(String) : [];
    if (!items.length && !remove.length) return text("Nothing usable to save.", true);
    const done = await db.change((inventory) => {
      const { inventory: next, ...result } = applySeen(inventory, items, remove);
      return { inventory: next, result };
    });
    return done ? text(done) : text(NO_HOME, true);
  }
  return text(`Unknown tool: ${name}`, true);
}

export interface Rpc { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: { name?: string; arguments?: Record<string, unknown> } }

export async function handle(db: InventoryDb, msg: Rpc) {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id, result });
  switch (msg.method) {
    case "initialize":
      return ok({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "tavola", version: "1.0.0" }, instructions: INSTRUCTIONS });
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "tools/call": return ok(await call(db, msg.params?.name ?? "", msg.params?.arguments ?? {}));
    default: return { jsonrpc: "2.0", id: msg.id ?? null, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  }
}
