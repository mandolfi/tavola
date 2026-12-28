"use client";
// "Add these quantities to the pantry": the online delivery or the Saturday shop.
import { useState } from "react";
import type { Locale } from "@/lib/core";
import { t } from "@/lib/i18n";
import { addToPantry, type Arrival } from "@/lib/pantry";
import { boughtQty, rowStatus, type ShopRow } from "@/lib/shopping";
import type { HouseholdState } from "@/lib/state";
import { rowName } from "./rowName";

export const pendingRows = (rows: ShopRow[], from: "online" | "super" | "all") => rows.filter((r) => {
  if (!r.purchase || r.purchase.stocked) return false;
  const online = rowStatus(r) !== "bought";
  return from === "all" || (from === "online") === online;
});

export const arrivalFor = (locale: Locale, row: ShopRow, qty: number): Arrival =>
  ({ ingredientId: row.ingredientId, name: rowName(locale, row), qty, unit: row.unit });

/** Add to the pantry and remember it was done, so it cannot be added twice. */
export function putAway(state: HouseholdState, locale: Locale, rows: ShopRow[], qty: Record<string, number>) {
  const purchases = { ...state.purchases };
  for (const row of rows) purchases[row.key] = { ...purchases[row.key], stocked: true };
  return {
    ...state, purchases,
    inventory: addToPantry(state.inventory, rows.map((r) => arrivalFor(locale, r, qty[r.key] ?? boughtQty(r)))),
  };
}

export default function PutAway({ locale, rows, title, update }: {
  locale: Locale; rows: ShopRow[]; title: string;
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
}) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  if (!rows.length) return null;
  return (
    <div className="mt-4 rounded-2xl bg-olive/15 p-4 ring-1 ring-olive">
      <button className="btn-primary w-full sm:w-auto" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title} ({rows.length})
      </button>
      {open && (
        <>
          <ul className="mt-2 divide-y divide-sand/70">
            {rows.map((row) => (
              <li key={row.key} className="flex items-center justify-between gap-3 py-1.5">
                <span className="font-semibold">{rowName(locale, row)}</span>
                <span className="flex items-center gap-1">
                  <input type="number" min={0} inputMode="decimal" aria-label={rowName(locale, row)}
                    className="w-24 rounded-lg border border-sand bg-white px-2 py-1.5 text-right"
                    value={qty[row.key] ?? boughtQty(row)}
                    onChange={(e) => setQty({ ...qty, [row.key]: Number(e.target.value) })} />
                  <span className="w-8 text-sm text-ink/60">{row.unit ?? "pc"}</span>
                </span>
              </li>
            ))}
          </ul>
          <button className="btn-primary mt-3" onClick={() => { update((s) => putAway(s, locale, rows, qty)); setOpen(false); }}>
            {t(locale, "pantry.addThese")}
          </button>
        </>
      )}
    </div>
  );
}
