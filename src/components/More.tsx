"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { ideaPrompt, parseIdea } from "@/lib/idea";
import { importFile } from "@/lib/import";
import { ALLERGEN_NAMES, LOCALES } from "@/lib/i18n";
import { person } from "@/lib/state";
import { TAGS, type Dish, type Locale, type Person, type Rules, type State } from "@/lib/types";
import { Amounts, FoodSearch, Toggle, uid, useT, type Props } from "./ui";

const toggle = <T,>(list: T[], x: T) => list.includes(x) ? list.filter((y) => y !== x) : [...list, x];

export interface Account { inviteCode: string | null; reload: () => Promise<void> }
type SettingsProps = Props & { locale: Locale; setLocale: (l: Locale) => void; account: Account | null };

export default function More(props: SettingsProps) {
  const { t } = useT();
  const [page, setPage] = useState<"dishes" | "family" | "settings">("dishes");
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(["dishes", "family", "settings"] as const).map((p) => <Toggle key={p} on={page === p} onClick={() => setPage(p)}>{t(p)}</Toggle>)}
      </div>
      {page === "dishes" && <Dishes {...props} />}
      {page === "family" && <Family {...props} />}
      {page === "settings" && <Settings {...props} />}
    </section>
  );
}

function Dishes({ state, update }: Props) {
  const { t } = useT();
  const [editing, setEditing] = useState<Dish | null>(null);
  const [asking, setAsking] = useState(false);
  const save = (d: Dish) => {
    update((s) => ({ ...s, dishes: s.dishes.some((x) => x.id === d.id) ? s.dishes.map((x) => x.id === d.id ? d : x) : [d, ...s.dishes] }));
    setEditing(null);
  };
  if (editing) return <Editor state={state} initial={editing} onSave={save} onCancel={() => setEditing(null)}
    onRemove={() => { update((s) => ({ ...s, dishes: s.dishes.filter((d) => d.id !== editing.id) })); setEditing(null); }} />;
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button className="btn-ghost flex-1" onClick={() => setEditing({ id: `d-${uid()}`, name: "", tags: ["veg"], minutes: 25, ingredients: [], notFor: [], keeps: false, status: "ok" })}>+ {t("newDish")}</button>
        <button className="btn-ghost flex-1" onClick={() => setAsking(!asking)}>💡 {t("ask")}</button>
      </div>
      {asking && <Ask state={state} onDish={(d) => { setAsking(false); setEditing(d); }} />}
      {state.dishes.map((d) => (
        <div key={d.id} className="card flex items-center gap-2 !p-3">
          <button className="min-h-11 flex-1 text-left" onClick={() => setEditing(structuredClone(d))}>
            <span className={`block font-semibold ${d.status === "banned" ? "line-through opacity-50" : ""}`}>{d.name}</span>
            <span className="text-xs text-ink/60">{d.minutes} min · {d.tags.map((x) => t(`tag_${x}`)).join(", ")}{d.status === "new" ? ` · ${t("isNew")}` : d.status === "banned" ? ` · ${t("banned")}` : ""}</span>
          </button>
          {d.status === "banned" && <button className="chip" onClick={() => save({ ...d, status: "ok" })}>{t("restore")}</button>}
        </div>
      ))}
    </div>
  );
}

function Ask({ state, onDish }: { state: State; onDish: (d: Dish) => void }) {
  const { t } = useT();
  const [request, setRequest] = useState("");
  const [answer, setAnswer] = useState("");
  const [copied, setCopied] = useState(false);
  const [bad, setBad] = useState(false);
  return (
    <div className="card space-y-2 bg-parchment">
      <p className="text-sm">{t("askHint")}</p>
      <input className="input" placeholder={t("askWhat")} aria-label={t("askWhat")} value={request} onChange={(e) => setRequest(e.target.value)} />
      <button className="btn-ghost w-full" onClick={async () => { await navigator.clipboard.writeText(ideaPrompt(state, request)); setCopied(true); }}>{t(copied ? "copied" : "copyPrompt")}</button>
      <textarea className="input py-2" rows={4} placeholder={t("pasteAnswer")} aria-label={t("pasteAnswer")} value={answer} onChange={(e) => {
        setAnswer(e.target.value);
        const d = parseIdea(e.target.value, `d-${uid()}`);
        setBad(!d && e.target.value.trim().length > 0);
        if (d) onDish(d);
      }} />
      {bad && <p role="alert" className="text-sm text-clay">{t("badAnswer")}</p>}
    </div>
  );
}

function Editor({ state, initial, onSave, onCancel, onRemove }: { state: State; initial: Dish; onSave: (d: Dish) => void; onCancel: () => void; onRemove: () => void }) {
  const { t } = useT();
  const [d, setD] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const patch = (p: Partial<Dish>) => setD({ ...d, ...p });
  return (
    <div className="card space-y-3">
      <label className="block"><h3>{t("name")}</h3><input className="input" value={d.name} onChange={(e) => patch({ name: e.target.value })} /></label>
      <label className="block"><h3>{t("minutes")}</h3><input type="number" min={0} className="input" value={d.minutes} onChange={(e) => patch({ minutes: Number(e.target.value) })} /></label>
      <div className="flex flex-wrap gap-2">{TAGS.map((x) => <Toggle key={x} on={d.tags.includes(x)} onClick={() => patch({ tags: toggle(d.tags, x) })}>{t(`tag_${x}`)}</Toggle>)}</div>
      <div><h3>{t("portionQty")}</h3><Amounts placeholder={t("addFood")} value={d.ingredients} onChange={(ingredients) => patch({ ingredients })} /></div>
      <div><h3>{t("notFor")}</h3><div className="flex flex-wrap gap-2">{state.people.map((p) => <Toggle key={p.id} on={d.notFor.includes(p.id)} onClick={() => patch({ notFor: toggle(d.notFor, p.id) })}>{p.name}</Toggle>)}</div></div>
      <Toggle on={d.keeps} onClick={() => patch({ keeps: !d.keeps })}>{t("keeps")}</Toggle>
      <label className="block"><h3>{t("recipe")}</h3><textarea className="input py-2" rows={3} value={d.recipe ?? ""} onChange={(e) => patch({ recipe: e.target.value })} /></label>
      <button className="btn" disabled={!d.name.trim()} onClick={() => onSave({ ...d, name: d.name.trim() })}>{t("save")}</button>
      <div className="flex justify-between gap-2">
        <button className="btn-ghost" onClick={onCancel}>{t("cancel")}</button>
        <button className="btn-ghost !text-clay" onClick={() => confirm ? onRemove() : setConfirm(true)}>{t(confirm ? "sure" : "remove")}</button>
      </div>
    </div>
  );
}

export function Family({ state, update }: Props) {
  const { t, food, locale } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const patch = (id: string, p: Partial<Person>) => update((s) => ({ ...s, people: s.people.map((x) => x.id === id ? { ...x, ...p } : x) }));
  const dayName = (i: number) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(Date.UTC(2024, 0, 1 + i));
  const lang = LOCALES.indexOf(locale);
  return (
    <div className="space-y-2">
      {state.people.map((p) => (
        <div key={p.id} className="card !p-3">
          <button className="flex min-h-11 w-full items-center justify-between font-semibold" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
            <span>{p.name || "—"}</span><span>{open === p.id ? "▲" : "▼"}</span>
          </button>
          {open === p.id && (
            <div className="mt-2 space-y-3">
              <label className="block"><h3>{t("name")}</h3><input className="input" value={p.name} onChange={(e) => patch(p.id, { name: e.target.value })} /></label>
              <label className="block"><h3>{t("portion")}</h3><input type="number" min={0.2} max={2} step={0.05} className="input" value={p.portion} onChange={(e) => patch(p.id, { portion: Number(e.target.value) })} /></label>
              <div><h3>{t("dinnerAt")}</h3><div className="grid grid-cols-7 gap-1">{p.home.map((on, i) => <button key={i} aria-pressed={on} className={`chip justify-center !px-0 !text-xs ${on ? "chip-on" : ""}`} onClick={() => patch(p.id, { home: p.home.map((v, j) => j === i ? !v : v) })}>{dayName(i)}</button>)}</div></div>
              <div><h3>{t("dislikes")}</h3>
                <div className="mb-2 flex flex-wrap gap-2">{p.dislikes.map((x) => <button key={x} className="chip chip-on" onClick={() => patch(p.id, { dislikes: p.dislikes.filter((y) => y !== x) })}>{food(x)} ✕</button>)}</div>
                <FoodSearch placeholder={t("addFood")} onPick={(id) => id && !p.dislikes.includes(id) && patch(p.id, { dislikes: [...p.dislikes, id] })} />
              </div>
              <div><h3>{t("allergies")}</h3><div className="flex flex-wrap gap-2">{Object.entries(ALLERGEN_NAMES).map(([k, n]) => <Toggle key={k} on={p.allergies.includes(k)} onClick={() => patch(p.id, { allergies: toggle(p.allergies, k) })}>{n[lang]}</Toggle>)}</div></div>
              <div><h3>{t("breakfast")}</h3><Amounts placeholder={t("addFood")} value={p.breakfast} onChange={(breakfast) => patch(p.id, { breakfast })} /></div>
              <button className="btn-ghost !text-clay" onClick={() => update((s) => ({ ...s, people: s.people.filter((x) => x.id !== p.id) }))}>{t("remove")}</button>
            </div>
          )}
        </div>
      ))}
      <button className="btn-ghost w-full" onClick={() => { const id = uid(); update((s) => ({ ...s, people: [...s.people, person(id, "")] })); setOpen(id); }}>+ {t("addPerson")}</button>
    </div>
  );
}

function Settings({ state, update, locale, setLocale, account }: SettingsProps) {
  const { t, day } = useT();
  const [message, setMessage] = useState("");
  const numbers = ["fishMin", "fishMax", "legumeMin", "meatMax", "pastaMax", "burgerMax", "toastMax", "maxMinutes", "leftoverMin"] as const;
  const rule = (p: Partial<Rules>) => update((s) => ({ ...s, rules: { ...s.rules, ...p } }));
  return (
    <div className="space-y-3">
      <div className="card space-y-2">
        <h3>{t("rules")}</h3>
        {numbers.map((k) => (
          <label key={k} className="flex items-center justify-between gap-2 text-sm">{t(k)}
            <input type="number" min={0} className="input !w-20" value={state.rules[k]} onChange={(e) => rule({ [k]: Number(e.target.value) })} />
          </label>
        ))}
        <Toggle on={state.rules.vegAlways} onClick={() => rule({ vegAlways: !state.rules.vegAlways })}>{t("vegAlways")}</Toggle>
      </div>
      <div className="card space-y-2">
        <h3>{t("fixedTitle")}</h3>
        {[5, 6, 0, 1, 2, 3, 4].map((wd) => (
          <label key={wd} className="flex items-center gap-2 text-sm">
            <span className="w-24 capitalize">{day(`2024-01-0${1 + wd}`).split(/[ ,]/)[0]}</span>
            <select className="input" value={state.fixed[wd] ?? ""} onChange={(e) => update((s) => {
              const fixed = { ...s.fixed };
              if (e.target.value) fixed[wd] = e.target.value; else delete fixed[wd];
              return { ...s, fixed };
            })}>
              <option value="">{t("none")}</option>
              {state.dishes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className="card space-y-2">
        <div className="flex gap-2">{LOCALES.map((l) => <Toggle key={l} on={locale === l} onClick={() => setLocale(l)}>{l.toUpperCase()}</Toggle>)}</div>
        <label className="btn-ghost w-full cursor-pointer text-center">{t("import")}
          <input type="file" accept=".json,.xlsx,.csv" className="sr-only" onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const result = await importFile(state, file.name, await file.arrayBuffer());
              update(() => result.state);
              setMessage(t("imported", { n: result.added }));
            } catch { setMessage(t("importFailed")); }
          }} />
        </label>
        <button className="btn-ghost w-full" onClick={() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }));
          a.download = "tavola.json"; a.click(); URL.revokeObjectURL(a.href);
        }}>{t("export")}</button>
        {message && <p role="status" className="text-sm font-semibold">{message}</p>}
      </div>
      {account && <Sharing {...account} />}
    </div>
  );
}

export function Sharing({ inviteCode, reload }: Account) {
  const { t } = useT();
  const [code, setCode] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <div className="card space-y-2">
      {inviteCode && <p className="text-sm">{t("inviteCode")}: <b className="select-all">{inviteCode}</b></p>}
      <form className="space-y-2" onSubmit={async (e) => {
        e.preventDefault();
        const res = await fetch("/api/invite", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
        setBad(!res.ok);
        if (res.ok) { setCode(""); await reload(); }
      }}>
        <input className="input" aria-label={t("join")} placeholder={t("join")} value={code} onChange={(e) => setCode(e.target.value)} />
        {code && <><p className="text-xs text-clay">{t("joinHint")}</p><button className="btn-ghost w-full">{t("join")}</button></>}
        {bad && <p role="alert" className="text-sm text-clay">{t("badCode")}</p>}
      </form>
      <button className="btn-ghost w-full" onClick={async () => { await authClient.signOut(); window.location.assign("/"); }}>{t("signOut")}</button>
    </div>
  );
}
