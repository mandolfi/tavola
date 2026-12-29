"use client";
// The weekly check: what was eaten, what arrived, and what is really at home.
// Nothing changes until Save.
import { useState } from "react";
import type { Locale, MealType } from "@/lib/core";
import { slotVariants, recipeById } from "@/lib/core";
import { t, type DictKey } from "@/lib/i18n";
import { consume, mealKey, mealNeeds, setStock, stockLines, type StockLine } from "@/lib/pantry";
import { boughtQty, shopRows } from "@/lib/shopping";
import { closeWeek, toggleEaten, weekPersons } from "@/lib/weeks";
import { weekPos } from "@/lib/week-order";
import type { HouseholdState } from "@/lib/state";
import { pendingRows, putAway } from "./PutAway";
import { foodName, rowName } from "./rowName";

export default function CloseWeek({ locale, state, close, update, onClose }: {
  locale: Locale; state: HouseholdState;
  /** false: only the pantry check, the week stays */
  close: boolean;
  update: (fn: (s: HouseholdState) => HouseholdState) => void; onClose: () => void;
}) {
  const persons = weekPersons(state.persons, state.presence);
  const meals = close ? state.slots
    .filter((s) => s.meal !== "breakfast" && !state.eaten[mealKey(s.day, s.meal)]
      && (s.fixedMealId ? !s.skipped : slotVariants(s, persons).length > 0 && !s.skipped))
    .sort((a, b) => weekPos(a.day, a.meal) - weekPos(b.day, b.meal)) : [];
  // the shop of this cycle belongs to the week about to start
  const shopSlots = state.nextSlots.length ? state.nextSlots : state.slots;
  const pending = close ? pendingRows(shopRows(state, shopSlots), "all") : [];
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  const [left, setLeft] = useState<Record<string, boolean>>({});
  const [bought, setBought] = useState<Record<string, number>>({});
  const [now, setNow] = useState<Record<string, number>>({});
  const [votes, setVotes] = useState<Record<string, 1 | -1>>({});

  const estimate = (s: HouseholdState) => {
    let out = s;
    if (close) {
      for (const slot of meals) {
        if (!skipped[mealKey(slot.day, slot.meal)]) out = toggleEaten(out, slot.day, slot.meal);
      }
      out = { ...out, inventory: consume(out.inventory, mealNeeds(out.slots, persons, out.fixedMeals,
        (_: number, meal: MealType) => meal === "breakfast")).inventory };
      const arrived = pending.filter((r) => !left[r.key]);
      out = putAway(out, locale, arrived, bought);
    }
    return out;
  };
  const draft = estimate(state);
  const before = new Map(state.lastStock.map((l) => [l.key, l]));
  const lines = new Map<string, StockLine>(stockLines(draft.inventory).map((l) => [l.key, l]));
  for (const line of state.lastStock) if (!lines.has(line.key)) lines.set(line.key, { ...line, qty: 0 });
  const sorted = [...lines.values()].sort((a, b) =>
    foodName(locale, a.ingredientId, a.name).localeCompare(foodName(locale, b.ingredientId, b.name)));
  const unit = (u: string) => (u === "pack" ? t(locale, "home.packsUnit") : u);

  const save = () => {
    update((s) => {
      let out = estimate(s);
      for (const [key, qty] of Object.entries(now)) {
        out = { ...out, inventory: setStock(out.inventory, key, qty, lines.get(key)) };
      }
      out = { ...out, lastStock: stockLines(out.inventory), settings: { ...out.settings, ratings: { ...out.settings.ratings, ...votes } } };
      return close ? closeWeek(out) : out;
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-cream" role="dialog" aria-modal="true">
      <div className="mx-auto max-w-2xl px-4 py-5">
        <h2 className="font-display text-2xl text-deepgreen">{t(locale, close ? "week.close" : "pantry.check")}</h2>

        {meals.length > 0 && (
          <section className="card mt-4 p-4">
            <h3 className="font-display text-lg text-deepgreen">{t(locale, "close.meals")}</h3>
            <ul className="divide-y divide-sand/70">
              {meals.map((s) => {
                const key = mealKey(s.day, s.meal);
                const fixed = state.fixedMeals.find((f) => f.id === s.fixedMealId);
                const dishes = fixed ? t(locale, `fixed.${fixed.preset}` as DictKey)
                  : [...new Set(slotVariants(s, persons).map((v) => recipeById(v.recipeId)?.names[locale] ?? "—"))].join(", ");
                return (
                  <li key={key}>
                    <label className="flex min-h-11 items-center gap-3 py-1.5">
                      <input type="checkbox" className="h-6 w-6 accent-[#C0562F]" checked={!skipped[key]}
                        onChange={(e) => setSkipped({ ...skipped, [key]: !e.target.checked })} />
                      <span className="text-sm">
                        <strong>{t(locale, `day.${s.day}` as DictKey)} · {t(locale, `meal.${s.meal}` as DictKey)}</strong> {dishes}
                      </span>
                    </label>
                    {!fixed && !skipped[key] && [...new Set(slotVariants(s, persons).filter((v) => !v.leftover).map((v) => v.recipeId))].map((id) => {
                      const vote = votes[id] ?? state.settings.ratings?.[id];
                      const dish = recipeById(id)?.names[locale] ?? "";
                      return (
                        <span key={id} className="ml-9 flex items-center gap-1 pb-1">
                          {([1, -1] as const).map((v) => (
                            <button key={v} type="button" aria-pressed={vote === v} className={`chip min-h-11 ${vote === v ? "chip-on" : ""}`}
                              aria-label={`${t(locale, v === 1 ? "card.liked" : "card.disliked")}: ${dish}`}
                              onClick={() => setVotes({ ...votes, [id]: v })}>{v === 1 ? "👍" : "👎"}</button>
                          ))}
                          <span className="text-xs text-ink/55">{dish}</span>
                        </span>
                      );
                    })}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {pending.length > 0 && (
          <section className="card mt-4 p-4">
            <h3 className="font-display text-lg text-deepgreen">{t(locale, "close.arrived")}</h3>
            <ul className="divide-y divide-sand/70">
              {pending.map((row) => (
                <li key={row.key} className="flex items-center gap-3 py-1.5">
                  <input type="checkbox" className="h-6 w-6 accent-[#C0562F]" aria-label={rowName(locale, row)} checked={!left[row.key]}
                    onChange={(e) => setLeft({ ...left, [row.key]: !e.target.checked })} />
                  <span className="flex-1 text-sm font-semibold">{rowName(locale, row)}</span>
                  <input type="number" min={0} aria-label={rowName(locale, row)} className="w-24 rounded-lg border border-sand bg-white px-2 py-1.5 text-right"
                    value={bought[row.key] ?? boughtQty(row)} onChange={(e) => setBought({ ...bought, [row.key]: Number(e.target.value) })} />
                  <span className="w-8 text-sm text-ink/60">{row.unit ?? "pc"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card mt-4 p-4">
          <h3 className="font-display text-lg text-deepgreen">{t(locale, "close.atHome")}</h3>
          <table className="w-full text-sm" data-testid="pantry-check">
            <thead>
              <tr className="text-left text-xs uppercase text-olive">
                <th className="py-1">{t(locale, "col.item")}</th>
                <th>{t(locale, "close.now")}</th>
                <th className="text-right">{t(locale, "close.weekAgo")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand/70">
              {sorted.map((line) => (
                <tr key={line.key}>
                  <td className="py-1.5 pr-2 font-semibold">{foodName(locale, line.ingredientId, line.name)}</td>
                  <td>
                    <input type="number" min={0} inputMode="decimal" aria-label={foodName(locale, line.ingredientId, line.name)}
                      className="w-24 rounded-lg border border-sand bg-white px-2 py-1.5 text-right"
                      value={now[line.key] ?? Math.round(line.qty * 10) / 10}
                      onChange={(e) => setNow({ ...now, [line.key]: Number(e.target.value) })} />
                    <span className="ml-1 text-ink/60">{unit(line.unit)}</span>
                  </td>
                  <td className="text-right text-ink/60">{before.has(line.key) ? `${before.get(line.key)!.qty} ${unit(line.unit)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!sorted.length && <p className="text-sm text-ink/60">{t(locale, "home.empty")}</p>}
        </section>

        <div className="sticky bottom-0 mt-4 flex gap-2 bg-cream py-3">
          <button className="btn-primary flex-1" onClick={save}>{t(locale, close ? "close.save" : "common.save")}</button>
          <button className="btn-ghost" onClick={onClose}>{t(locale, "close.cancel")}</button>
        </div>
      </div>
    </div>
  );
}
