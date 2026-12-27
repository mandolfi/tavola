"use client";
// CR26 — "Le tue ricette": import the household Excel recipe book and
// edit every dish in-app. Data lives only in the household state.
import { useMemo, useRef, useState } from "react";
import type { Locale } from "@/lib/core";
import type { HouseholdState } from "@/lib/state";
import {
  CUSTOM_RECIPE_HEADERS, duplicateCustomRecipe, emptyCustomRecipe,
  mergeImport, parseCsv, parseXlsx, rowsToCustomRecipes,
  splitIngredientText, type CustomRecipe, type ImportPreview,
} from "@/lib/custom-recipes";
import { t, type DictKey } from "@/lib/i18n";

const uid = () => Math.random().toString(36).slice(2, 10);
type Filter = "all" | "kids" | "warm" | "cold" | "withIng" | "withoutIng";
const BOOL_FIELDS = [
  "meat", "carbs", "fish", "vegetable", "legume", "dairy", "other",
  "quick", "onePot", "comfortFood", "healthy", "mealPrep", "glutenFree",
  "lactoseFree", "vegetarian", "vegan", "mediterranean",
] as const;

export default function RecipesTab({ locale, state, update }: {
  locale: Locale; state: HouseholdState;
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<CustomRecipe | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [dupMode, setDupMode] = useState<"skip" | "replace">("skip");
  const [message, setMessage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const recipes = state.customRecipes;

  const dupCount = useMemo(() => {
    if (!preview) return 0;
    const names = new Set(recipes.map((r) => r.name.trim().toLowerCase()));
    return preview.recipes.filter((r) => names.has(r.name.trim().toLowerCase())).length;
  }, [preview, recipes]);

  const visible = recipes.filter((r) => {
    if (query && !r.name.toLowerCase().includes(query.toLowerCase())) return false;
    if (filter === "kids") return Boolean(r.kids.trim());
    if (filter === "warm") return r.temperature === "WARM" || r.temperature === "BOTH";
    if (filter === "cold") return r.temperature === "COLD" || r.temperature === "BOTH";
    if (filter === "withIng") return Boolean(r.ingredientsText.trim());
    if (filter === "withoutIng") return !r.ingredientsText.trim();
    return true;
  });

  const onFile = async (file: File) => {
    setMessage("");
    try {
      const rows = /\.xlsx$/i.test(file.name)
        ? await parseXlsx(await file.arrayBuffer())
        : parseCsv(await file.text());
      setPreview(rowsToCustomRecipes(rows, `custom-${uid()}`));
    } catch {
      setPreview(null);
      setMessage(t(locale, "recipes.importError"));
    }
  };

  const downloadTemplate = () => {
    const csv = CUSTOM_RECIPE_HEADERS.join(",") + "\n"
      + 'Example tomato pasta,FALSE,TRUE,FALSE,TRUE,FALSE,FALSE,FALSE,WARM,Both,1,w,,"Spaghetti 320 g, Tomatoes 400 g",4,TRUE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,TRUE,FALSE,FALSE,20,520,,\n';
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "tavola-recipes-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const saveRecipe = (recipe: CustomRecipe) => {
    update((s) => ({
      ...s, accepted: false,
      customRecipes: s.customRecipes.some((r) => r.id === recipe.id)
        ? s.customRecipes.map((r) => (r.id === recipe.id ? recipe : r))
        : [...s.customRecipes, recipe],
    }));
    setEditing(null);
  };

  return (
    <section className="mt-5">
      <h1 className="font-display text-3xl text-deepgreen">{t(locale, "recipes.title")}</h1>
      <p className="mt-2 max-w-2xl text-ink/70">{t(locale, "recipes.sub")}</p>
      <p className="mt-2 text-sm font-semibold text-deepgreen">
        {t(locale, "recipes.count", {
          n: recipes.length,
          withIng: recipes.filter((r) => r.ingredientsText.trim()).length,
          withoutIng: recipes.filter((r) => !r.ingredientsText.trim()).length,
        })}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden"
          aria-label={t(locale, "recipes.import")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void onFile(file);
            e.target.value = "";
          }} />
        <button className="btn-primary !px-5 !py-2.5" onClick={() => fileRef.current?.click()}>
          {t(locale, "recipes.import")}
        </button>
        <button className="btn-ghost" onClick={downloadTemplate}>
          {t(locale, "recipes.template")}
        </button>
        <button className="btn-ghost" onClick={() => setEditing(emptyCustomRecipe(`custom-${uid()}`))}>
          + {t(locale, "recipes.add")}
        </button>
      </div>

      {message && (
        <p role="alert" className="mt-4 rounded-2xl bg-amber-100 px-4 py-3 text-sm font-bold text-amber-900">
          {message}
        </p>
      )}

      {preview && (
        <div className="card mt-4 p-5" role="status">
          <p className="font-semibold text-deepgreen">
            {t(locale, "recipes.importPreview", {
              ok: preview.recipes.length,
              withIng: preview.withIngredients,
              withoutIng: preview.withoutIngredients,
              errors: preview.errors.length,
              dups: dupCount,
            })}
          </p>
          {preview.errors.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-clay">
              {preview.errors.slice(0, 12).map((e) => (
                <li key={`${e.row}-${e.code}`}>
                  {t(locale, "recipes.rowError", {
                    row: e.row,
                    code: t(locale, `recipes.err.${e.code}` as DictKey),
                  })}
                </li>
              ))}
            </ul>
          )}
          {dupCount > 0 && (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="duplicates">
              {(["skip", "replace"] as const).map((mode) => (
                <button key={mode} aria-pressed={dupMode === mode}
                  className={`chip ${dupMode === mode ? "chip-on" : ""}`}
                  onClick={() => setDupMode(mode)}>
                  {t(locale, mode === "skip" ? "recipes.importSkip" : "recipes.importReplace")}
                </button>
              ))}
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-primary !px-5 !py-2.5" onClick={() => {
              const result = mergeImport(recipes, preview.recipes, dupMode);
              update((s) => ({ ...s, accepted: false, customRecipes: result.recipes }));
              setPreview(null);
              setMessage(t(locale, "recipes.importDone", {
                added: result.added, replaced: result.replaced, skipped: result.skipped,
              }));
            }}>
              {t(locale, "recipes.importConfirm", { n: preview.recipes.length })}
            </button>
            <button className="btn-ghost" onClick={() => setPreview(null)}>
              {t(locale, "recipes.cancel")}
            </button>
          </div>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder={`🔎 ${t(locale, "recipes.search")}`}
          aria-label={t(locale, "recipes.search")} value={query}
          onChange={(e) => setQuery(e.target.value)} />
        {([
          ["all", "recipes.filterAll"], ["kids", "recipes.filterKids"],
          ["warm", "recipes.filterWarm"], ["cold", "recipes.filterCold"],
          ["withIng", "recipes.filterWithIng"], ["withoutIng", "recipes.filterWithoutIng"],
        ] as [Filter, DictKey][]).map(([f, label]) => (
          <button key={f} aria-pressed={filter === f}
            className={`chip ${filter === f ? "chip-on" : ""}`}
            onClick={() => setFilter(f)}>
            {t(locale, label)}
          </button>
        ))}
      </div>

      {!visible.length && (
        <p className="card mt-4 p-6 text-center text-ink/65">{t(locale, "recipes.empty")}</p>
      )}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {visible.map((r) => (
          <article key={r.id} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="font-display text-lg text-deepgreen">{r.name}</h2>
              <span className="rounded-full bg-olive/15 px-2 py-0.5 text-[11px] font-bold text-olive">
                {r.frequencyNum}×/{r.frequencyTime}
              </span>
            </div>
            <p className="mt-1 flex flex-wrap gap-1.5 text-xs font-semibold text-ink/60">
              {r.temperature && <span className="chip !px-2 !py-0.5 !text-xs">{r.temperature}</span>}
              {r.kids && <span className="chip !px-2 !py-0.5 !text-xs">🧒 {r.kids}</span>}
              {r.quick && <span className="chip !px-2 !py-0.5 !text-xs">⚡ quick</span>}
              {r.prepTime != null && <span className="chip !px-2 !py-0.5 !text-xs">{r.prepTime} min</span>}
              {r.calories != null && <span className="chip !px-2 !py-0.5 !text-xs">{r.calories} kcal</span>}
              {r.incompatibleMembers.length > 0 && (
                <span className="chip !px-2 !py-0.5 !text-xs">🚫 {r.incompatibleMembers.join(", ")}</span>
              )}
            </p>
            {r.ingredientsText.trim() ? (
              <p className="mt-2 line-clamp-2 text-sm text-ink/70">
                {splitIngredientText(r.ingredientsText).join(" · ")}
              </p>
            ) : (
              <p className="mt-2 text-sm font-semibold text-clay">
                {t(locale, "recipes.noIngredients")}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="chip" onClick={() => setEditing(structuredClone(r))}>
                {t(locale, "recipes.edit")}
              </button>
              <button className="chip" onClick={() =>
                update((s) => ({
                  ...s,
                  customRecipes: [...s.customRecipes, duplicateCustomRecipe(r, `custom-${uid()}`)],
                }))}>
                {t(locale, "recipes.duplicate")}
              </button>
              <button className="chip" onClick={() => {
                if (window.confirm(t(locale, "recipes.deleteConfirm"))) {
                  update((s) => ({
                    ...s, accepted: false,
                    customRecipes: s.customRecipes.filter((x) => x.id !== r.id),
                  }));
                }
              }}>
                {t(locale, "recipes.delete")}
              </button>
              {r.url && (
                <a className="chip" href={r.url} target="_blank" rel="noreferrer">
                  {t(locale, "recipe.original")} ↗
                </a>
              )}
            </div>
          </article>
        ))}
      </div>

      {editing && (
        <RecipeEditor locale={locale} recipe={editing} persons={state.persons}
          onCancel={() => setEditing(null)} onSave={saveRecipe} />
      )}
    </section>
  );
}

function RecipeEditor({ locale, recipe: initial, persons, onCancel, onSave }: {
  locale: Locale; recipe: CustomRecipe;
  persons: HouseholdState["persons"];
  onCancel: () => void; onSave: (r: CustomRecipe) => void;
}) {
  const [r, setR] = useState<CustomRecipe>(() => ({
    ...initial,
    ingredientsText: splitIngredientText(initial.ingredientsText).join("\n"),
  }));
  const patch = (p: Partial<CustomRecipe>) => setR((prev) => ({ ...prev, ...p }));
  const numOrNull = (v: string) => {
    const n = Number(v.replace(",", "."));
    return v.trim() && Number.isFinite(n) && n > 0 ? n : null;
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-ink/50 sm:items-center sm:justify-center"
      role="dialog" aria-modal="true" aria-label={t(locale, "recipes.edit")}>
      <div className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-cream p-6 sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl text-deepgreen">
            {r.name || t(locale, "recipes.add")}
          </h2>
          <button onClick={onCancel} className="btn-ghost !px-3 !py-1"
            aria-label={t(locale, "recipes.cancel")}>✕</button>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="cr-name">{t(locale, "recipes.name")}</label>
            <input id="cr-name" className="input" value={r.name}
              onChange={(e) => patch({ name: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="cr-temp">{t(locale, "recipes.temperature")}</label>
            <select id="cr-temp" className="input" value={r.temperature}
              onChange={(e) => patch({ temperature: e.target.value as CustomRecipe["temperature"] })}>
              <option value="">—</option><option value="WARM">WARM</option>
              <option value="COLD">COLD</option><option value="BOTH">BOTH</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="cr-kids">{t(locale, "recipes.kids")}</label>
            <input id="cr-kids" className="input" value={r.kids} list="cr-kids-list"
              onChange={(e) => patch({ kids: e.target.value })} />
            <datalist id="cr-kids-list">
              <option value="Both" />
              {persons.map((p) => <option key={p.id} value={p.name.split(" ")[0]} />)}
            </datalist>
          </div>
          <div>
            <span className="label">{t(locale, "recipes.frequency")}</span>
            <div className="flex gap-2">
              <input className="input w-24" type="number" min={1} max={14}
                aria-label={t(locale, "recipes.frequency")} value={r.frequencyNum}
                onChange={(e) => patch({ frequencyNum: Math.max(1, Number(e.target.value) || 1) })} />
              <select className="input" aria-label={t(locale, "recipes.frequency")}
                value={r.frequencyTime}
                onChange={(e) => patch({ frequencyTime: e.target.value as CustomRecipe["frequencyTime"] })}>
                <option value="w">{t(locale, "recipes.perWeek")}</option>
                <option value="m">{t(locale, "recipes.perMonth")}</option>
                <option value="y">{t(locale, "recipes.perYear")}</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="cr-url">{t(locale, "recipes.url")}</label>
            <input id="cr-url" className="input" type="url" value={r.url}
              onChange={(e) => patch({ url: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="cr-ing">{t(locale, "recipes.ingredients")}</label>
            <textarea id="cr-ing" className="input min-h-32" value={r.ingredientsText}
              onChange={(e) => patch({ ingredientsText: e.target.value })} />
            <p className="mt-1 text-xs text-ink/55">{t(locale, "recipes.ingredientsHint")}</p>
          </div>
          <div>
            <label className="label" htmlFor="cr-serv">{t(locale, "recipes.servings")}</label>
            <input id="cr-serv" className="input" type="number" min={1}
              value={r.servings ?? ""} onChange={(e) => patch({ servings: numOrNull(e.target.value) })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="cr-prep">{t(locale, "recipes.prepTime")}</label>
              <input id="cr-prep" className="input" type="number" min={0}
                value={r.prepTime ?? ""} onChange={(e) => patch({ prepTime: numOrNull(e.target.value) })} />
            </div>
            <div>
              <label className="label" htmlFor="cr-cal">{t(locale, "recipes.calories")}</label>
              <input id="cr-cal" className="input" type="number" min={0}
                value={r.calories ?? ""} onChange={(e) => patch({ calories: numOrNull(e.target.value) })} />
            </div>
          </div>
          <div className="sm:col-span-2">
            <span className="label">{t(locale, "recipes.incompatible")}</span>
            <div className="flex flex-wrap gap-2">
              {persons.map((p) => {
                const first = p.name.replace(/\s*\(demo\)/i, "").split(" ")[0];
                const on = r.incompatibleMembers.some(
                  (n) => n.toLowerCase() === first.toLowerCase());
                return (
                  <button key={p.id} aria-pressed={on}
                    className={`chip ${on ? "chip-on" : ""}`}
                    onClick={() => patch({
                      incompatibleMembers: on
                        ? r.incompatibleMembers.filter((n) => n.toLowerCase() !== first.toLowerCase())
                        : [...r.incompatibleMembers, first],
                    })}>
                    {first}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="sm:col-span-2">
            <span className="label">{t(locale, "recipes.tags")}</span>
            <div className="flex flex-wrap gap-2">
              {BOOL_FIELDS.map((field) => (
                <button key={field} aria-pressed={r[field]}
                  className={`chip ${r[field] ? "chip-on" : ""}`}
                  onClick={() => patch({ [field]: !r[field] } as Partial<CustomRecipe>)}>
                  {field}
                </button>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="cr-notes">{t(locale, "recipes.notes")}</label>
            <textarea id="cr-notes" className="input min-h-20" value={r.notes}
              onChange={(e) => patch({ notes: e.target.value })} />
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <button className="btn-primary !px-5 !py-2.5" disabled={!r.name.trim()}
            onClick={() => onSave({ ...r, name: r.name.trim() })}>
            {t(locale, "recipes.save")}
          </button>
          <button className="btn-ghost" onClick={onCancel}>
            {t(locale, "recipes.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
