"use client";
// The pending order; confirming it is the only moment online shopping enters the pantry.
import { useState } from "react";
import type { Locale, PlanSlot } from "@/lib/core";
import { t } from "@/lib/i18n";
import { ingredientById } from "@/lib/recipes";
import { confirmArrival, orderedKeys } from "@/lib/order";
import { boughtQty, shopRows } from "@/lib/shopping";
import type { HouseholdState } from "@/lib/state";
import { rowName } from "./rowName";

export default function Arrival({ locale, state, slots, update }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
}) {
  const needed = new Map(shopRows(state, slots).map((r) => [r.key, r]));
  // what was ordered still arrives, even if the menu changed since
  const rows = orderedKeys(state).map((key) => {
    const row = needed.get(key);
    const def = ingredientById.get(row?.ingredientId ?? key);
    const product = state.purchases[key].picnic;
    return {
      key, ingredientId: row ? row.ingredientId : def?.id ?? null, product: product?.productName,
      name: row ? rowName(locale, row) : def?.names[locale] ?? product?.productName ?? key,
      unit: row ? row.unit : def?.unit ?? null, qty: row ? boughtQty(row) : product?.covered ?? 1,
    };
  });
  const [missing, setMissing] = useState<Record<string, boolean>>({});
  const confirm = (none: boolean) => update((s) => confirmArrival(s, none ? [] : rows.filter((r) => !missing[r.key])
    .map((r) => ({ key: r.key, ingredientId: r.ingredientId, name: r.name, qty: r.qty, unit: r.unit }))));
  return (
    <div className="card mt-4 p-5">
      <h2 className="font-display text-2xl text-deepgreen">{t(locale, "today.arrival")}</h2>
      <p className="mt-1 text-sm text-ink/70">{t(locale, "today.arrivalHint")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => confirm(false)}>{t(locale, "today.arrived")}</button>
        <button className="btn-ghost" onClick={() => confirm(true)}>{t(locale, "today.notOrdered")}</button>
      </div>
      <details className="mt-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold text-deepgreen">{t(locale, "today.missing", { n: rows.length })}</summary>
      <ul className="divide-y divide-sand/70">
        {rows.map((r) => (
          <li key={r.key}>
            <label className="flex min-h-12 items-center gap-3">
              <input type="checkbox" className="h-6 w-6 accent-[#C0562F]" checked={!missing[r.key]}
                onChange={(e) => setMissing({ ...missing, [r.key]: !e.target.checked })} />
              <span className="font-semibold">{r.name}</span>
              <span className="ml-auto text-sm text-ink/55">{r.product}</span>
            </label>
          </li>
        ))}
      </ul>
      </details>
    </div>
  );
}
