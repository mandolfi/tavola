"use client";
import { createContext, useContext, useState } from "react";
import { ingredientById, INGREDIENTS } from "@/lib/ingredients";
import { translate, type Key } from "@/lib/i18n";
import type { Amount, Locale, State } from "@/lib/types";

export const LocaleContext = createContext<Locale>("it");
export function useT() {
  const locale = useContext(LocaleContext);
  return {
    locale,
    t: (key: Key, vars?: Record<string, string | number>) => translate(locale, key, vars),
    food: (id: string) => ingredientById.get(id)?.names[locale] ?? id,
    day: (iso: string, style: "long" | "short" = "long") =>
      new Intl.DateTimeFormat(locale, { weekday: style, day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(iso)),
  };
}

export interface Props { state: State; update: (fn: (s: State) => State) => void }

export const uid = () => Math.random().toString(36).slice(2, 10);
export const amount = (qty: number, unit: string) =>
  unit === "pc" ? `${Math.ceil(qty - 1e-9)}`
  : qty >= 1000 ? `${Math.round(qty / 100) / 10} ${unit === "g" ? "kg" : "l"}`
  : `${Math.round(qty)} ${unit}`;

export function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`} onClick={onClick}>{children}</button>;
}

/** Search the ingredient table; calls back with the chosen id. */
export function FoodSearch({ onPick, placeholder, free }: { onPick: (id: string | null, name: string) => void; placeholder: string; free?: boolean }) {
  const { t, food, locale } = useT();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const hits = needle ? INGREDIENTS.filter((i) => Object.values(i.names).some((n) => n.toLowerCase().includes(needle))).slice(0, 8) : [];
  const pick = (id: string | null, name: string) => { onPick(id, name); setQ(""); };
  return (
    <div>
      <input className="input" placeholder={placeholder} aria-label={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      {needle && (
        <div className="mt-2 flex flex-wrap gap-2">
          {hits.map((i) => <button type="button" key={i.id} className="chip" onClick={() => pick(i.id, i.names[locale])}>+ {food(i.id)}</button>)}
          {free && !hits.some((i) => i.names[locale].toLowerCase() === needle) &&
            <button type="button" className="chip" onClick={() => pick(null, q.trim())}>+ {t("addAs", { q: q.trim() })}</button>}
        </div>
      )}
    </div>
  );
}

/** Editable list of ingredient quantities (dish portion, breakfast). */
export function Amounts({ value, onChange, placeholder }: { value: Amount[]; onChange: (v: Amount[]) => void; placeholder: string }) {
  const { t, food } = useT();
  return (
    <div className="space-y-2">
      {value.map((a) => (
        <div key={a.id} className="flex items-center gap-2">
          <span className="flex-1 text-sm">{food(a.id)}</span>
          <input type="number" min={0} step="any" className="input !w-24" aria-label={food(a.id)} value={a.qty}
            onChange={(e) => onChange(value.map((x) => x.id === a.id ? { ...x, qty: Number(e.target.value) } : x))} />
          <span className="w-6 text-sm text-ink/60">{ingredientById.get(a.id)?.unit}</span>
          <button type="button" className="chip" aria-label={`${t("remove")} ${food(a.id)}`} onClick={() => onChange(value.filter((x) => x.id !== a.id))}>✕</button>
        </div>
      ))}
      <FoodSearch placeholder={placeholder} onPick={(id) => {
        if (!id || value.some((a) => a.id === id)) return;
        const unit = ingredientById.get(id)!.unit;
        onChange([...value, { id, qty: unit === "pc" ? 1 : 100 }]);
      }} />
    </div>
  );
}
