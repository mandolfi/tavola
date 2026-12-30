// From photos (read in the app or by the family's own Claude) to the at-home list.
// Nothing is ever removed unless it is asked for: a photo does not see everything.
import { CATALOG, catalogById, expiryDateFor, type ExpiryBucket } from "./catalog";
import type { InventoryItem } from "./core";
import { ingredientById } from "./recipes";
import { estimateExpiry, isRough } from "./shelf";

export type ExpiryChoice = ExpiryBucket | "now";
export interface Seen {
  name: string;
  ingredientId: string;
  qty: number;
  unit: "g" | "ml" | "pc" | "pack";
  location: InventoryItem["location"];
  /** null: guessed from the product */
  expiry: ExpiryChoice | null;
  /** cupboard goods: nearly finished */
  low: boolean;
}

export function expiryFor(choice: ExpiryChoice, today = new Date()) {
  if (choice !== "now") return { expiresOn: expiryDateFor(choice, today), expiryBucket: choice };
  const d = new Date(today);
  d.setDate(d.getDate() + 1);
  return { expiresOn: d.toISOString().slice(0, 10), expiryBucket: "thisWeek" as const };
}

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
let byName: Map<string, string> | null = null;
export function idForName(name: string): string {
  if (!byName) {
    byName = new Map();
    for (const e of [...ingredientById.values(), ...CATALOG])
      for (const n of Object.values(e.names)) if (!byName.has(norm(n))) byName.set(norm(n), e.id);
  }
  return byName.get(norm(name)) ?? "";
}

const LOCATIONS = ["fridge", "freezer", "pantry"] as const;
const UNITS = ["g", "ml", "pc", "pack"] as const;
const EXPIRIES = ["now", "thisWeek", "nextWeek", "afterNextWeek", "longLife"] as const;

/** Model output or MCP arguments: keep what is usable, drop the rest. */
export function readSeen(raw: unknown): Seen[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 300).flatMap((r) => {
    const x = (r ?? {}) as Record<string, unknown>;
    const name = String(x.name ?? "").trim().slice(0, 80);
    if (!name) return [];
    const asked = String(x.ingredientId ?? "");
    const ingredientId = catalogById.has(asked) || ingredientById.has(asked) ? asked : idForName(name);
    const location = LOCATIONS.find((l) => l === x.location) ?? catalogById.get(ingredientId)?.location ?? "fridge";
    const unit = UNITS.find((u) => u === x.unit) ?? "pc";
    const qty = Number(x.qty);
    return [{
      name, ingredientId, location, unit,
      qty: Number.isFinite(qty) && qty > 0 ? Math.min(100000, Math.round(qty * 100) / 100) : 1,
      expiry: EXPIRIES.find((e) => e === x.expiry) ?? null,
      low: x.low === true,
    }];
  });
}

const food = (i: { ingredientId: string; name: string; location: string }) =>
  `${i.location}|${i.ingredientId || norm(i.name)}`;

/** Photo batches overlap: the same thing seen twice is one thing. */
export function mergeSeen(list: Seen[]): Seen[] {
  const out = new Map<string, Seen>();
  for (const s of list) {
    const key = `${food(s)}|${s.unit}`;
    const old = out.get(key);
    out.set(key, old ? { ...old, qty: Math.max(old.qty, s.qty), expiry: old.expiry ?? s.expiry, low: old.low && s.low } : s);
  }
  return [...out.values()];
}

/** At-home entries, in the places photographed, that nothing seen accounts for. */
export function notSeen(inventory: InventoryItem[], seen: Seen[]): InventoryItem[] {
  const places = new Set(seen.map((s) => s.location));
  const keys = new Set(seen.map(food));
  return inventory.filter((i) => places.has(i.location) && !keys.has(food(i)));
}

export function applySeen(inventory: InventoryItem[], seen: Seen[], removeIds: string[] = [], today = new Date()) {
  const gone = new Set(removeIds);
  let next = inventory.filter((i) => !gone.has(i.id));
  let added = 0, updated = 0;
  for (const s of mergeSeen(seen)) {
    const amount = {
      qty: s.qty, unit: s.unit,
      packSize: s.unit === "pack" ? (catalogById.get(s.ingredientId)?.packSize ?? 1) : undefined,
    };
    const same = next.filter((i) => food(i) === food(s));
    if (same.length) {
      // the photo shows what is there now: it replaces the lots of that food
      const [first] = same.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
      const merged: InventoryItem = {
        ...first, ...amount,
        ...(s.expiry ? expiryFor(s.expiry, today) : {}),
        ...(isRough(first) ? { low: s.low } : {}),
      };
      next = next.filter((i) => !same.includes(i) || i === first).map((i) => (i === first ? merged : i));
      updated++;
    } else {
      next.push({
        id: `ph-${Math.random().toString(36).slice(2, 10)}`,
        ingredientId: s.ingredientId, name: s.name, location: s.location, ...amount,
        ...(s.expiry ? expiryFor(s.expiry, today) : estimateExpiry(s.ingredientId, s.location, today)),
        ...(s.low ? { low: true } : {}),
      });
      added++;
    }
  }
  return { inventory: next, added, updated, removed: inventory.filter((i) => gone.has(i.id)).length };
}

export const SEEN_SCHEMA = {
  type: "object", additionalProperties: false, required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["name", "ingredientId", "qty", "unit", "location", "expiry", "low"],
        properties: {
          name: { type: "string" }, ingredientId: { type: "string" },
          qty: { type: "number" }, unit: { type: "string", enum: [...UNITS] },
          location: { type: "string", enum: [...LOCATIONS] },
          expiry: { type: "string", enum: [...EXPIRIES] }, low: { type: "boolean" },
        },
      },
    },
  },
} as const;

/** How to read a kitchen photo; used by the app and handed to the family's Claude. */
export const HOW_TO_READ = [
  "List every food and drink you can see in the photos of fridge, freezer or pantry.",
  "Count each thing once, even if it appears in more than one photo.",
  "Never guess the content of closed or opaque containers: leave them out.",
  "Fresh food: estimate the quantity (g, ml or pc). Cupboard goods (pasta, rice, cans, jars, spices): unit pack, qty = number of packs you see, low=true if nearly finished.",
  "location: fridge, freezer or pantry, from what the photo shows.",
  "expiry: now (opened tins, cooked leftovers, raw minced meat or fish), thisWeek, nextWeek, afterNextWeek, or longLife. Use a printed date when you can read it.",
].join(" ");
