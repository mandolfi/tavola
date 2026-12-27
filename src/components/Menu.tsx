"use client";
import { useState } from "react";
import { alternatives, setDish, swapDays } from "@/lib/planner";
import type { Dish, Meal, Part } from "@/lib/types";
import { useT, type Props } from "./ui";

export default function Menu({ state, update, makeMenu, goShop }: Props & { makeMenu: () => void; goShop: () => void }) {
  const { t, day } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const plan = state.plan;
  const dish = (id: string) => state.dishes.find((d) => d.id === id);

  if (!plan) return <section className="card space-y-4"><p>{t("noMenu")}</p><button className="btn" onClick={makeMenu}>{t("makeMenu")}</button></section>;

  const names = (part: Part) => part.people.length === state.people.length
    ? t("everyone") : part.people.map((id) => state.people.find((p) => p.id === id)?.name).filter(Boolean).join(", ");
  const rate = (id: string, status: Dish["status"]) =>
    update((s) => ({ ...s, dishes: s.dishes.map((d) => d.id === id ? { ...d, status } : d) }));
  const patchMeal = (date: string, p: Partial<Meal>) =>
    update((s) => s.plan ? { ...s, plan: { ...s.plan, meals: s.plan.meals.map((m) => m.date === date ? { ...m, ...p } : m) } } : s);

  return (
    <section className="space-y-3">
      {state.current && (
        <details className="card !p-3">
          <summary className="min-h-8 font-semibold text-deepgreen">{t("untilFriday")}</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {state.current.meals.map((m) => <li key={m.date}><b>{day(m.date, "short")}</b> · {m.parts.map((p) => dish(p.dishId)?.name).join(" / ") || "—"}</li>)}
          </ul>
        </details>
      )}
      {plan.meals.map((meal) => (
        <article key={meal.date} data-date={meal.date} className={`card !p-3 ${meal.locked ? "!ring-2 !ring-deepgreen" : ""}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="capitalize">{day(meal.date)}</h3>
            {meal.parts.length > 0 && <button aria-pressed={Boolean(meal.locked)} className={`chip ${meal.locked ? "chip-on" : ""}`} onClick={() => patchMeal(meal.date, { locked: !meal.locked })}>{meal.locked ? `🔒 ${t("locked")}` : `🔓 ${t("lock")}`}</button>}
          </div>
          {!meal.parts.length && !meal.broken?.length && <p className="text-ink/50">{t("nobody")}</p>}
          {meal.broken?.map((b) => <p key={b} className="text-xs font-semibold text-clay">{t(`broken_${b}`)}</p>)}
          {meal.parts.map((part, index) => {
            const d = dish(part.dishId);
            const key = `${meal.date}-${index}`;
            return (
              <div key={key} className="mt-2 border-t border-sand pt-2">
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <p className="text-xs font-bold text-olive">{names(part)}</p>
                    <p className="text-lg font-semibold leading-tight">{d?.name ?? "—"}</p>
                    <p className="text-xs text-ink/60">
                      {part.leftover ? `♻️ ${t("leftover")}` : d ? `${d.minutes} min` : ""}
                      {d?.status === "new" && <span className="ml-2 rounded-full bg-terracotta px-2 py-0.5 font-bold text-white">{t("isNew")}</span>}
                    </p>
                  </div>
                  <button className="chip" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>{t("change")}</button>
                </div>
                {d?.recipe && <details className="text-sm"><summary className="min-h-8 pt-1 font-semibold text-terracotta">{t("recipe")}</summary><p>{d.recipe}</p></details>}
                {d?.status === "new" && (
                  <div className="mt-1 flex gap-2">
                    <button className="chip" onClick={() => rate(d.id, "ok")}>👍 {t("keepIt")}</button>
                    <button className="chip" onClick={() => rate(d.id, "banned")}>👎 {t("never")}</button>
                  </div>
                )}
                {open === key && (
                  <div className="mt-2 space-y-2 rounded-2xl bg-parchment p-2">
                    {alternatives(state, plan, meal.date, index).map((alt) => (
                      <button key={alt.id} className="chip w-full !justify-between !rounded-xl text-left" onClick={() => { update((s) => ({ ...s, plan: setDish(s.plan!, meal.date, index, alt.id) })); setOpen(null); }}>
                        <span>{alt.name}</span><span className="text-ink/50">{alt.minutes} min</span>
                      </button>
                    ))}
                    {!alternatives(state, plan, meal.date, index).length && <p className="text-sm">{t("noChoice")}</p>}
                    <select className="input" aria-label={t("moveTo")} value="" onChange={(e) => { update((s) => ({ ...s, plan: swapDays(s.plan!, meal.date, e.target.value) })); setOpen(null); }}>
                      <option value="">{t("moveTo")}</option>
                      {plan.meals.filter((m) => m.date !== meal.date).map((m) => <option key={m.date} value={m.date}>{day(m.date)}</option>)}
                    </select>
                  </div>
                )}
              </div>
            );
          })}
        </article>
      ))}
      <button className="btn-ghost w-full" onClick={makeMenu}>{t("otherMenu")}</button>
      <div className="sticky bottom-3">
        <button className="btn shadow-lg" onClick={() => { update((s) => ({ ...s, plan: { ...s.plan!, approved: true } })); goShop(); }}>
          {plan.approved ? `✓ ${t("approved")}` : t("approve")}
        </button>
      </div>
    </section>
  );
}
