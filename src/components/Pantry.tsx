"use client";
import { addDays, todayIso } from "@/lib/dates";
import { ingredientById } from "@/lib/ingredients";
import type { PantryItem } from "@/lib/types";
import { FoodSearch, uid, useT, type Props } from "./ui";

export default function Pantry({ state, update, makeMenu }: Props & { makeMenu: () => void }) {
  const { t, food } = useT();
  const patch = (id: string, p: Partial<PantryItem>) =>
    update((s) => ({ ...s, pantry: s.pantry.map((i) => i.id === id ? { ...i, ...p } : i) }));
  const items = [...state.pantry].sort((a, b) => (a.useBy ?? "9").localeCompare(b.useBy ?? "9"));
  const soon = addDays(todayIso(), 4);
  return (
    <section className="space-y-3">
      <p className="text-ink/70">{t("pantryIntro")}</p>
      <FoodSearch free placeholder={t("addFood")} onPick={(ingredient, name) => update((s) => {
        const def = ingredient ? ingredientById.get(ingredient) : null;
        return { ...s, pantry: [...s.pantry, { id: uid(), ingredient, name, qty: def?.pack ?? 1 }] };
      })} />
      {!items.length && <p className="card text-ink/60">{t("emptyPantry")}</p>}
      <ul className="space-y-2">
        {items.map((item) => {
          const unit = ingredientById.get(item.ingredient ?? "")?.unit ?? "pc";
          const name = item.ingredient ? food(item.ingredient) : item.name;
          return (
            <li key={item.id} className={`card flex flex-wrap items-center gap-2 !p-3 ${item.useBy && item.useBy <= soon ? "!ring-terracotta" : ""}`}>
              <span className="min-w-28 flex-1 font-semibold">{name}</span>
              <input type="number" min={0} step="any" className="input !w-20" aria-label={name} value={item.qty}
                onChange={(e) => patch(item.id, { qty: Number(e.target.value) })} />
              <span className="w-6 text-sm text-ink/60">{unit}</span>
              <label className="flex items-center gap-1 text-xs text-ink/60">{t("useBy")}
                <input type="date" className="input !w-36 !px-2" value={item.useBy ?? ""} onChange={(e) => patch(item.id, { useBy: e.target.value || undefined })} />
              </label>
              <button className="chip ml-auto" onClick={() => update((s) => ({ ...s, pantry: s.pantry.filter((i) => i.id !== item.id) }))}>{t("finished")}</button>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-3"><button className="btn shadow-lg" onClick={makeMenu}>{t("makeMenu")}</button></div>
    </section>
  );
}
