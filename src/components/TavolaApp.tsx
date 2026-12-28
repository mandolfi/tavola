"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ALL_INGREDIENTS, BREAKFAST_PRESETS, FIXED_MEAL_PRESETS, MEALS, alternativesFor,
  ALL_RECIPES as LOCAL_RECIPES, applyInventoryEdit, buildShoppingList,
  inventoryCoverage, inventoryDisplayOrder, inventoryTag, stapleNeeds,
  expandPresence, generatePlan, normalizePerson, objectiveAvailable,
  planNeedsRepair, planNeedsVariantMigration, repairLeftovers,
  planTotals, presencePattern, presentPersons, servingsFor, sharedBaseIngredients,
  recipeById, setCustomRecipes, setExtraRecipes, slotVariants, toggleVariantPin, variantServings,
  type BreakfastPreset, type Diet, type FixedItem, type FixedMeal,
  type FixedMealPreset, type InventoryItem, type Locale, type MealType, type Objective,
  type MealVariant, type Person, type PlanSlot, type RecipeSourceMode, type ShoppingItem,
} from "@/lib/core";
import { ingredientById, type Recipe } from "@/lib/recipes";
import { demoState, emptyState, normalizeState, type HouseholdState } from "@/lib/state";
import {
  CATALOG, CATALOG_CATEGORIES, EXPIRY_BUCKETS, bucketForDate, catalogById,
  catalogInCategory, expiryDateFor, frequentEntries, iconFor, searchCatalog,
  subgroupsInCategory,
  type CatalogCategory, type CatalogEntry, type ExpiryBucket,
} from "@/lib/catalog";
import { t, type DictKey } from "@/lib/i18n";
import { authClient } from "@/lib/auth/client";
import LanguageSwitcher, { rememberLocale } from "./LanguageSwitcher";
import TavolaLogo from "./TavolaLogo";
import { SHOP_URLS } from "@/lib/retailers";
import { translateUnmappedIngredient } from "@/lib/themealdb";
import { customRecipesToRecipes } from "@/lib/custom-recipes";
import RecipesTab from "./RecipesTab";
import WeekGrid, { LockButton } from "./WeekGrid";
import type { WeatherResult } from "@/lib/weather";
import type { City } from "@/lib/geocode";
import {
  DEPARTMENTS, buildGroceryPlan,
  type GroceryItem, type GroceryStatus, type PurchaseRecord,
} from "@/lib/grocery";

const OBJECTIVES: Objective[] = ["zeroWaste", "lowCost", "lowCal", "balanced", "quick"];
const DIETS: Diet[] = ["kid", "vegan", "vegetarian", "lowMeat", "glutenFree", "lowCal", "highProtein", "lactoseFree", "halal", "kosher"];
const ALLERGENS: Record<Locale, Record<string, string>> = {
  en: { gluten: "Gluten", milk: "Milk", egg: "Egg", tree_nuts: "Tree nuts", peanut: "Peanut", soy: "Soy", fish: "Fish", shellfish: "Shellfish", sesame: "Sesame", mustard: "Mustard" },
  it: { gluten: "Glutine", milk: "Latte", egg: "Uova", tree_nuts: "Frutta a guscio", peanut: "Arachidi", soy: "Soia", fish: "Pesce", shellfish: "Crostacei", sesame: "Sesamo", mustard: "Senape" },
  de: { gluten: "Gluten", milk: "Milch", egg: "Ei", tree_nuts: "Schalenfrüchte", peanut: "Erdnuss", soy: "Soja", fish: "Fisch", shellfish: "Schalentiere", sesame: "Sesam", mustard: "Senf" },
};

type Tab = "week" | "recipes" | "home" | "family" | "shopping" | "account";

const uid = () => Math.random().toString(36).slice(2, 10);
const fmtQty = (qty: number, unit: string) =>
  unit === "pack" ? `${Math.round(qty * 10) / 10} conf.`
  : unit === "pc" ? `${Math.round(qty * 10) / 10} pc`
  : qty >= 1000 ? `${(qty / 1000).toFixed(2).replace(/\.?0+$/, "")} ${unit === "g" ? "kg" : "l"}`
  : `${Math.round(qty)} ${unit}`;
const itemName = (locale: Locale, item: InventoryItem) =>
  catalogById.get(item.ingredientId)?.names[locale]
  ?? ingredientById.get(item.ingredientId)?.names[locale] ?? item.name;

function Stepper({ value, onChange, min = 0, max = 999, step = 1, label }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; label: string;
}) {
  return (
    <span className="inline-flex items-center gap-1" aria-label={label}>
      <button type="button" aria-label={`${label} -`} className="h-8 w-8 rounded-full bg-parchment font-bold text-deepgreen"
        onClick={() => onChange(Math.max(min, Math.round((value - step) * 10) / 10))}>−</button>
      <input aria-label={label} type="number" value={value} min={min} max={max} step={step}
        onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
        className="w-16 rounded-lg border border-sand bg-white px-2 py-1 text-center" />
      <button type="button" aria-label={`${label} +`} className="h-8 w-8 rounded-full bg-parchment font-bold text-deepgreen"
        onClick={() => onChange(Math.min(max, Math.round((value + step) * 10) / 10))}>+</button>
    </span>
  );
}

const firstName = (name: string) => (name || "—").replace(/\s*\(demo\)/i, "").split(" ")[0];
const variantNames = (variant: MealVariant, persons: Person[]) =>
  variant.personIds
    .map((id) => firstName(persons.find((p) => p.id === id)?.name ?? "—"))
    .join(" + ");

/** "Avanzi di Lunedì · Cena" when we know where they were cooked. */
const leftoverLabel = (locale: Locale, variant: MealVariant) =>
  variant.leftoverFrom
    ? t(locale, "meal.leftoverFrom", {
        day: t(locale, `day.${variant.leftoverFrom.day}` as DictKey),
        meal: t(locale, `meal.${variant.leftoverFrom.meal}` as DictKey),
      })
    : t(locale, "meal.leftover");

export default function TavolaApp({ locale, authConfigured }: { locale: Locale; authConfigured: boolean }) {
  const router = useRouter();
  const [externalTick, setExternalTick] = useState(0);
  const [state, setState] = useState<HouseholdState | null>(null);
  // CR35: the language you are using is the language you keep — persist
  // it so auth callbacks/root never bounce an Italian user to English.
  useEffect(() => { rememberLocale(locale); }, [locale]);
  useEffect(() => {
    if (state?.externalRecipes?.length) setExtraRecipes(state.externalRecipes);
  }, [state?.externalRecipes]);
  useEffect(() => {
    setCustomRecipes(customRecipesToRecipes(state?.customRecipes ?? []));
  }, [state?.customRecipes]);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/recipes/themealdb")
      .then((r) => r.json())
      .then((data: { recipes?: Recipe[] }) => {
        if (cancelled || !data.recipes?.length) return;
        setExtraRecipes(data.recipes);
        setExternalTick((x) => x + 1);
        setState((prev) => {
          if (!prev) return prev;
          const next = { ...prev, externalRecipes: data.recipes };
          localStorage.setItem("tavola-state-v1", JSON.stringify(next));
          return next;
        });
      })
      .catch(() => { /* local catalogue fallback */ });
    return () => { cancelled = true; };
  }, []);
  const [weather, setWeather] = useState<WeatherResult | null>(null);
  useEffect(() => {
    const lat = state?.settings.lat ?? 48.137;
    const lon = state?.settings.lon ?? 11.575;
    let cancelled = false;
    fetch(`/api/weather?lat=${lat}&lon=${lon}`)
      .then((r) => r.json())
      .then((data: { weather?: WeatherResult | null }) => {
        if (!cancelled) setWeather(data.weather ?? null);
      })
      .catch(() => { /* no weather, never invented */ });
    return () => { cancelled = true; };
  }, [state?.settings.lat, state?.settings.lon]);
  const [tab, setTab] = useState<Tab>("week");
  const [weekView, setWeekView] = useState<"grid" | "list">("grid");
  const [selected, setSelected] = useState<PlanSlot | null>(null);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (authConfigured) {
        try {
          const res = await fetch("/api/state");
          const data = await res.json();
          if (!cancelled) {
            if (data.state) { setState(normalizeState(data.state)); return; }
            setState(emptyState()); return;
          }
        } catch { /* fall through to local */ }
      }
      const saved = localStorage.getItem("tavola-state-v1");
      if (!cancelled) setState(saved ? normalizeState(JSON.parse(saved)) : demoState());
    })();
    return () => { cancelled = true; };
  }, [authConfigured]);

  const update = useCallback((fn: (s: HouseholdState) => HouseholdState) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      localStorage.setItem("tavola-state-v1", JSON.stringify(next));
      if (authConfigured) {
        if (syncTimer.current) clearTimeout(syncTimer.current);
        syncTimer.current = setTimeout(() => {
          fetch("/api/state", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) }).catch(() => {});
        }, 600);
      }
      return next;
    });
  }, [authConfigured]);

  const slots = useMemo(() => {
    if (!state) return [];
    // CR11 migration: old single-dish plans in multi-profile households
    // regenerate unlocked slots into per-group variants (locked kept).
    if (state.slots.length && !planNeedsVariantMigration(state.slots, state.persons)) {
      return state.slots;
    }
    return generatePlan({
      persons: state.persons, inventory: state.inventory, settings: state.settings,
      existing: state.slots, fixedMeals: state.fixedMeals,
    });
    // externalTick: recompute when TheMealDB recipes arrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, externalTick]);

  useEffect(() => {
    if (state && state.onboarded
      && (!state.slots.length || planNeedsVariantMigration(state.slots, state.persons)
        || planNeedsRepair(state.slots, state.fixedMeals, state.persons))) {
      update((s) => ({ ...s, slots: generatePlan({
        persons: s.persons, inventory: s.inventory, settings: s.settings,
        existing: s.slots, fixedMeals: s.fixedMeals,
      }) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.onboarded]);

  if (!state) return <main className="p-10 text-center">{t(locale, "common.loading")}</main>;

  const totals = planTotals(slots, state.persons, state.inventory, state.fixedMeals);
  const coverage = inventoryCoverage(slots, state.persons, state.inventory, state.fixedMeals, new Date(), state.settings.recipeSource);
  const covNames = (items: { ingredientId: string; name: string }[]) =>
    items.map((x) => ingredientById.get(x.ingredientId)?.names[locale] ?? x.name).join(", ");

  const regenerate = (settings = state.settings) =>
    update((s) => ({
      ...s, settings, accepted: false,
      slots: generatePlan({
        persons: s.persons, inventory: s.inventory, settings, existing: s.slots,
        fixedMeals: s.fixedMeals,
        // CR25 history: avoid last plan's dishes; weather from MET Norway.
        avoidRecipeIds: [...new Set(s.slots.flatMap((x) =>
          slotVariants(x, s.persons).map((v) => v.recipeId)))],
        weatherByDay: weather?.tempsByWeekday,
      }),
    }));

  const patchSlot = (target: PlanSlot, patch: Partial<PlanSlot>) =>
    update((s) => {
      // CR18: a fixed meal slot cannot be swapped/skipped/unlocked.
      if (s.fixedMeals.some((f) => f.day === target.day && f.meal === target.meal)) return s;
      return {
        ...s, accepted: false,
        // CR38: any slot edit (swap/skip) repairs dependent leftovers.
        slots: repairLeftovers(
          s.slots.map((x) => (x.day === target.day && x.meal === target.meal ? { ...x, ...patch } : x)),
          s.persons).slots,
      };
    });

  if (!state.onboarded) {
    return <Onboarding locale={locale} state={state} update={update} authConfigured={authConfigured} />;
  }

  // left to right, the order in which they are used
  const tabs: { id: Tab; label: DictKey }[] = [
    { id: "family", label: "app.family" }, { id: "recipes", label: "app.recipes" },
    { id: "home", label: "app.home" }, { id: "week", label: "app.week" },
    { id: "shopping", label: "app.shopping" }, { id: "account", label: "app.account" },
  ];
  const nextStep = (from: Tab) => {
    const next = tabs[tabs.findIndex((x) => x.id === from) + 1];
    return next && (
      <button className="btn-primary mt-6 w-full" onClick={() => { setTab(next.id); window.scrollTo(0, 0); }}>
        {t(locale, "flow.next", { step: t(locale, next.label) })} →
      </button>
    );
  };

  return (
    <div className="mx-auto max-w-[1800px] px-4 pb-10">
      <header className={`-mx-4 bg-cream/95 px-4 pb-2 pt-3 backdrop-blur ${tab === "week" ? "" : "sticky top-0 z-40"}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={`/${locale}`} className="flex items-center gap-2" aria-label="Tavola">
            <TavolaLogo className="h-9 w-9 shrink-0" />
            <span className="font-display text-2xl font-bold text-deepgreen">Tavola</span>
          </Link>
          <span className="text-sm font-semibold text-ink/60">{state.householdName}</span>
        </div>
        <nav className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="App">
          {tabs.map((x) => (
            <button key={x.id} onClick={() => setTab(x.id)}
              aria-pressed={tab === x.id}
              className={`min-h-12 shrink-0 whitespace-nowrap rounded-full px-4 text-base font-bold ring-1 transition ${
                tab === x.id
                  ? "bg-deepgreen text-cream ring-deepgreen"
                  : "bg-white/70 text-deepgreen ring-sand"}`}>
              {t(locale, x.label)}
            </button>
          ))}
        </nav>
      </header>
      {!authConfigured && (
        <p className="mt-3 inline-block rounded-full bg-parchment px-3 py-1 text-xs font-semibold text-clay">
          {t(locale, "app.demoBadge")}
        </p>
      )}

      {tab === "week" && (
        <section className="mt-4">
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn-ghost !px-4 !py-2 text-sm" onClick={() => regenerate({ ...state.settings, seed: state.settings.seed + 1 })}>
                {t(locale, "week.regenerate")}
              </button>
              <button className="btn-primary order-last w-full !py-2.5 sm:order-none sm:w-auto" onClick={() => { update((s) => ({ ...s, accepted: true })); setTab("shopping"); }}>
                {state.accepted ? t(locale, "week.accepted") : t(locale, "week.accept")}
              </button>
                          <span className="ml-auto flex gap-1" role="group" aria-label="view">
                {(["grid", "list"] as const).map((v) => (
                  <button key={v} aria-pressed={weekView === v}
                    className={`chip ${weekView === v ? "chip-on" : ""}`}
                    onClick={() => setWeekView(v)}>
                    {t(locale, v === "grid" ? "week.viewGrid" : "week.viewList")}
                  </button>
                ))}
              </span>
            </div>

          {weekView === "grid" ? (
            <WeekGrid locale={locale} state={state} slots={slots} update={update}
              onSelect={setSelected} />
          ) : (
          <div className="mt-5 grid gap-4 lg:grid-cols-7 md:grid-cols-2">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => (
              <div key={day} className="card p-3">
                <h2 className="font-display text-lg text-deepgreen">{t(locale, `day.${day}` as DictKey)}</h2>
                {slots.filter((s) => s.day === day).map((slot) => {
                  const fixed = state.fixedMeals.find((f) => f.id === slot.fixedMealId);
                  const breakfastPeople = slot.fixedBreakfast
                    ? presentPersons(state.persons, slot.day, "breakfast") : [];
                  const variants = slotVariants(slot, state.persons);
                  const sharedBase = sharedBaseIngredients(slot, state.persons);
                  const distinct = new Set(variants.map((v) => v.recipeId)).size;
                  return (
                    <div key={slot.meal}
                      className={`mt-2 rounded-2xl bg-parchment/70 p-3 pb-1 ${
                        variants.some((v) => v.manual) ? "ring-2 ring-terracotta" : ""}`}>
                    <button onClick={() => setSelected(slot)}
                      className="block w-full text-left">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-olive">
                        {t(locale, `meal.${slot.meal}` as DictKey)}
                        {slot.fixedMealId || slot.fixedBreakfast ? ` · ${t(locale, "fixed.badge")}` : slot.locked ? " 🔒" : ""}{slot.leftover && !slot.fixedMealId ? ` · ${t(locale, "meal.leftover")}` : ""}
                        {distinct > 1 ? ` · ${t(locale, "meal.preparations", { n: distinct })}` : ""}
                      </span>
                      {slot.fixedBreakfast ? (
                        <span className="block text-sm font-semibold leading-snug">
                          {breakfastPeople.map((p) => `${firstName(p.name)}: ${t(locale, `breakfast.${p.breakfast?.preset ?? "milkCereals"}` as DictKey)}`).join(" · ") || "—"}
                        </span>
                      ) : fixed ? (
                        <span className="block text-sm font-semibold leading-snug">
                          {t(locale, `fixed.${fixed.preset}` as DictKey)}
                        </span>
                      ) : slot.skipped || !variants.length ? (
                        <span className="block text-sm font-semibold leading-snug">{t(locale, "meal.out")}</span>
                      ) : (
                        <span className="mt-0.5 block space-y-1">
                          {variants.map((variant) => {
                            const recipe = recipeById(variant.recipeId);
                            return (
                              <span key={variant.personIds.join("-")} className="block text-sm leading-snug">
                                {variants.length > 1 && (
                                  <span className="font-bold text-deepgreen">{variantNames(variant, state.persons)}: </span>
                                )}
                                <span className="font-semibold">{recipe?.names[locale] ?? "—"}</span>
                                {recipe?.source === "themealdb" && (
                                  <span className="ml-1 rounded-full bg-olive/15 px-1.5 py-0.5 text-[10px] font-bold text-olive">TheMealDB</span>
                                )}
                                {recipe?.source === "custom" && (
                                  <span className="ml-1 rounded-full bg-terracotta/15 px-1.5 py-0.5 text-[10px] font-bold text-terracotta">{t(locale, "recipes.sourceCustom")}</span>
                                )}
                                {variant.manual && (
                                  <span className="ml-1 rounded-full bg-terracotta px-1.5 py-0.5 text-[10px] font-bold text-white">{t(locale, "pin.manual")}</span>
                                )}
                                {variant.leftover ? ` · ${leftoverLabel(locale, variant)}` : ""}
                              </span>
                            );
                          })}
                          {sharedBase.length > 0 && (
                            <span className="block text-xs font-semibold text-olive">
                              {t(locale, "meal.sharedBase", {
                                items: sharedBase.map((id) => ingredientById.get(id)?.names[locale] ?? id).join(" + "),
                              })}
                            </span>
                          )}
                          <span className="block text-xs text-ink/55">
                            {t(locale, "week.whoEats", { n: presentPersons(state.persons, slot.day, slot.meal).length })}
                          </span>
                        </span>
                      )}
                    </button>
                    {slot.meal !== "breakfast" && !fixed && !slot.skipped && (
                      <div className="flex items-center justify-center gap-1">
                        {variants.filter((v) => !v.leftover).map((variant) => (
                          <span key={variant.personIds.join("-")}
                            className="flex items-center">
                            {variants.length > 1 && (
                              <span className="text-[11px] font-bold text-deepgreen">
                                {variantNames(variant, state.persons)}
                              </span>
                            )}
                            <LockButton locale={locale}
                              locked={Boolean(variant.manual)}
                              dish={recipeById(variant.recipeId)?.names[locale] ?? ""}
                              onToggle={() => update((st) => ({
                                ...st, accepted: false,
                                slots: toggleVariantPin(
                                  st.slots, slot.day, slot.meal, variant.personIds),
                              }))} />
                          </span>
                        ))}
                      </div>
                    )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          )}

          <details className="mt-6">
            <summary className="cursor-pointer rounded-2xl bg-white/70 px-4 py-3 font-bold text-deepgreen ring-1 ring-sand">
              {t(locale, "week.options")}
            </summary>
          <div className="card p-5">
            <h1 className="font-display text-2xl text-deepgreen">{t(locale, "week.goal")}</h1>
            <div className="mt-3 flex flex-wrap gap-2">
              {OBJECTIVES.map((o) => {
                const sourced = {
                  quick: state.customRecipes.some((r) => r.prepTime != null),
                  lowCal: state.customRecipes.some((r) => r.calories != null),
                };
                return (
                <button key={o} aria-pressed={state.settings.objective === o}
                  disabled={!objectiveAvailable(o, sourced)}
                  title={!objectiveAvailable(o, sourced) ? t(locale, "objective.unavailable") : undefined}
                  className={`chip ${state.settings.objective === o ? "chip-on" : ""} disabled:cursor-not-allowed disabled:opacity-45`}
                  onClick={() => regenerate({ ...state.settings, objective: o, seed: state.settings.seed + 1 })}>
                  {t(locale, `objective.${o}` as DictKey)}
                </button>
                );
              })}
            </div>
            <p className="mt-3 text-sm text-ink/65">{t(locale, "objective.unavailable")} {t(locale, "recipes.sourcedObjectives")}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-deepgreen">{t(locale, "source.title")}</span>
              {(["mine", "database", "both"] as RecipeSourceMode[]).map((mode) => (
                <button key={mode} aria-pressed={(state.settings.recipeSource ?? "both") === mode}
                  className={`chip ${(state.settings.recipeSource ?? "both") === mode ? "chip-on" : ""}`}
                  onClick={() => regenerate({ ...state.settings, recipeSource: mode, seed: state.settings.seed + 1 })}>
                  {t(locale, `source.${mode}` as DictKey)}
                </button>
              ))}
            </div>
            {state.settings.recipeSource === "mine" && state.customRecipes.length === 0 && (
              <p role="alert" className="mt-3 rounded-2xl bg-amber-100 px-4 py-3 text-sm font-bold text-amber-900">
                {t(locale, "source.mineEmpty")}
              </p>
            )}
            {state.settings.recipeSource === "mine" && state.customRecipes.length > 0
              && state.customRecipes.length < 14 && (
              <p className="mt-3 rounded-2xl bg-parchment px-4 py-3 text-sm font-semibold text-deepgreen">
                {t(locale, "source.mineFew", { n: state.customRecipes.length })}
              </p>
            )}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="text-sm font-semibold text-deepgreen">{t(locale, "week.vegDays")}
                <div className="mt-1"><Stepper label={t(locale, "week.vegDays")} value={state.settings.vegetarianDays} min={0} max={7}
                  onChange={(v) => update((s) => ({ ...s, settings: { ...s.settings, vegetarianDays: v } }))} /></div>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold text-deepgreen">
                <input type="checkbox" checked={state.settings.includeSnack} className="h-5 w-5 accent-[#C0562F]"
                  onChange={(e) => regenerate({ ...state.settings, includeSnack: e.target.checked, seed: state.settings.seed + 1 })} />
                {t(locale, "week.snack")}
              </label>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl bg-parchment p-4">
                <div className="text-sm text-ink/60">{t(locale, "week.coverageCard")}</div>
                <div className="font-display text-3xl text-terracotta">{coverage.coveragePct}%</div>
              </div>
              <div className="rounded-2xl bg-parchment p-4">
                <div className="text-sm text-ink/60">{t(locale, "week.preparationsCard")}</div>
                <div className="font-display text-3xl text-terracotta">{totals.preparations}</div>
              </div>
              <div className="rounded-2xl bg-parchment p-4">
                <div className="text-sm text-ink/60">{t(locale, "week.vegetarianCard")}</div>
                <div className="font-display text-3xl text-deepgreen">{totals.vegetarianDinners}</div>
              </div>
              <div className="rounded-2xl bg-parchment p-4">
                <div className="text-sm text-ink/60">{t(locale, "demo.leftovers")}</div>
                <div className="font-display text-3xl text-deepgreen">{totals.leftoverMeals}</div>
              </div>
            </div>
            <p className="mt-3 text-sm text-ink/65">{t(locale, "week.noInvented")}</p>
            <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-sand">
              <h2 className="font-semibold text-deepgreen">{t(locale, "week.why")}</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink/75">
                {totals.reusedIngredients.map((r) => (
                  <li key={r.ingredientId}>{ingredientById.get(r.ingredientId)?.names[locale]} — {t(locale, "week.reused", { n: r.times })}</li>
                ))}
                {coverage.urgentUsedItems.length > 0 && (
                  <li>{t(locale, "week.expiringUsed", { items: covNames(coverage.urgentUsedItems) })}</li>
                )}
                {coverage.substitutions.map((sub) => (
                  <li key={`${sub.needId}-${sub.lotIngredientId}`}>{t(locale, "week.substitution", {
                    home: ingredientById.get(sub.lotIngredientId)?.names[locale] ?? sub.name,
                    need: ingredientById.get(sub.needId)?.names[locale] ?? sub.needId,
                    qty: fmtQty(sub.qty, sub.unit),
                  })}</li>
                ))}
                <li>{t(locale, "week.coverage", {
                  pct: coverage.coveragePct, used: coverage.entriesUsed,
                  total: coverage.entriesTotal, urgentUsed: coverage.urgentUsed,
                  urgentTotal: coverage.urgentTotal,
                })}</li>
                {coverage.toUseNow.filter((x) => x.reason === "noRecipe").length > 0 && (
                  <li>{t(locale, "week.toUseNowNoRecipe", { items: covNames(coverage.toUseNow.filter((x) => x.reason === "noRecipe")) })}</li>
                )}
                {coverage.toUseNow.filter((x) => x.reason === "notChosen").length > 0 && (
                  <li>{t(locale, "week.toUseNowNotChosen", { items: covNames(coverage.toUseNow.filter((x) => x.reason === "notChosen")) })}</li>
                )}
                {coverage.toCheck.length > 0 && (
                  <li>{t(locale, "week.toCheck", { items: covNames(coverage.toCheck) })}</li>
                )}
                {coverage.stillToUse.length > 0 && (
                  <li>{t(locale, "week.stillToUse", { items: covNames(coverage.stillToUse.slice(0, 8)) })}</li>
                )}
                {weather && (
                  <li>{t(locale, "week.weather", {
                    time: weather.updatedAt.slice(0, 16).replace("T", " "),
                    temps: weather.tempsByWeekday.map((x) => x == null ? "–" : `${Math.round(x)}°`).join(" "),
                  })}</li>
                )}
                <li>{t(locale, "week.preparations", { n: totals.preparations })}</li>
                {totals.leftoverMeals > 0 && <li>{t(locale, "week.leftoverLunches", { n: totals.leftoverMeals })}</li>}
              </ul>
            </div>
          </div>

          <FixedMealsEditor locale={locale} state={state} update={update}
            onChange={() => regenerate()} />
          </details>
        </section>
      )}

      <div className="mx-auto max-w-6xl">
      {tab === "recipes" && (
        <>
          <RecipesTab locale={locale} state={state} update={update} />
          {nextStep("recipes")}
        </>
      )}
      {tab === "home" && (
        <>
          <HomeTab locale={locale} state={state} update={update} />
          {nextStep("home")}
        </>
      )}
      {tab === "family" && (
        <>
          <FamilyTab locale={locale} state={state} update={update} />
          {nextStep("family")}
        </>
      )}
      {tab === "shopping" && (
        <ShoppingTab locale={locale} state={state} slots={slots} update={update} goWeek={() => setTab("week")} />
      )}
      {tab === "account" && (
        <AccountTab locale={locale} state={state} update={update} authConfigured={authConfigured}
          onSignOut={async () => {
            if (authConfigured) await authClient.signOut().catch(() => {});
            localStorage.removeItem("tavola-demo-user");
            router.push(`/${locale}`);
          }} />
      )}
      </div>

      {selected && (
        <MealDetail locale={locale} slot={slots.find((s) => s.day === selected.day && s.meal === selected.meal) ?? selected}
          state={state} onClose={() => setSelected(null)} patchSlot={patchSlot} />
      )}
    </div>
  );
}

function Onboarding({ locale, state, update, authConfigured }: {
  locale: Locale; state: HouseholdState;
  update: (fn: (s: HouseholdState) => HouseholdState) => void; authConfigured: boolean;
}) {
  const [name, setName] = useState("");
  const [personName, setPersonName] = useState("");
  const [age, setAge] = useState(35);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  return (
    <main className="mx-auto max-w-xl px-4 py-14">
      <div className="card p-6 sm:p-8">
        <h1 className="font-display text-3xl text-deepgreen">{t(locale, "onboard.title")}</h1>
        <p className="mt-2 text-ink/70">{t(locale, "onboard.sub")}</p>
        <div className="mt-6 space-y-4">
          <div><label className="label" htmlFor="hh">{t(locale, "onboard.householdName")}</label>
            <input id="hh" className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className="label" htmlFor="pn">{t(locale, "family.name")}</label>
            <input id="pn" className="input" value={personName} onChange={(e) => setPersonName(e.target.value)} /></div>
          <div className="flex items-center gap-3">
            <span className="label !mb-0">{t(locale, "family.age")}</span>
            <Stepper label={t(locale, "family.age")} value={age} min={1} max={110} onChange={setAge} />
          </div>
          <button className="btn-primary w-full" onClick={() => {
            const inviteCode = "TAV-" + Math.random().toString(36).slice(2, 8).toUpperCase();
            update((s) => ({
              ...s, onboarded: true, householdName: name || s.householdName || "Tavola",
              inviteCode,
              persons: [{ ...s.persons[0], name: personName || "Me", age }],
              slots: [],
            }));
          }}>{t(locale, "onboard.create")}</button>
        </div>
        <div className="my-6 h-px bg-sand" />
        <label className="label" htmlFor="code">{t(locale, "onboard.inviteCode")}</label>
        <div className="flex gap-2">
          <input id="code" className="input" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn-ghost shrink-0" onClick={async () => {
            if (authConfigured) {
              const res = await fetch("/api/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
              if (!res.ok) { setError(t(locale, "auth.error")); return; }
              const data = await (await fetch("/api/state")).json();
              if (data.state) { update(() => ({ ...normalizeState(data.state), role: "member" })); return; }
            }
            update((s) => ({ ...s, onboarded: true, role: "member", inviteCode: code.toUpperCase(), householdName: s.householdName || "Tavola" }));
          }}>{t(locale, "onboard.join")}</button>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <p className="mt-4 text-sm text-ink/55">{state.householdName}</p>
      </div>
    </main>
  );
}

function MealDetail({ locale, slot, state, onClose, patchSlot }: {
  locale: Locale; slot: PlanSlot; state: HouseholdState;
  onClose: () => void; patchSlot: (s: PlanSlot, p: Partial<PlanSlot>) => void;
}) {
  const servings = slot.servingsOverride ?? servingsFor(state.persons, slot.day, slot.meal);
  const variants = slotVariants(slot, state.persons);
  const sharedBase = sharedBaseIngredients(slot, state.persons);
  const swapVariant = (variant: MealVariant, recipeId: string) => {
    const next = variants.map((v) =>
      v.personIds.join("-") === variant.personIds.join("-")
        ? { ...v, recipeId, leftover: undefined, leftoverFrom: undefined }
        : v);
    patchSlot(slot, { variants: next, recipeId: next[0]?.recipeId ?? null, skipped: false, leftover: next.some((v) => v.leftover) });
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-ink/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-cream p-6 sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase text-olive">
              {t(locale, `day.${slot.day}` as DictKey)} · {t(locale, `meal.${slot.meal}` as DictKey)}
              {slot.leftover ? ` · ${t(locale, "meal.leftover")}` : ""}
            </div>
            <h2 className="font-display text-2xl text-deepgreen">
              {slot.fixedBreakfast
                ? presentPersons(state.persons, slot.day, "breakfast")
                    .map((p) => `${firstName(p.name)}: ${t(locale, `breakfast.${p.breakfast?.preset ?? "milkCereals"}` as DictKey)}`).join(" · ")
                : slot.fixedMealId
                  ? t(locale, `fixed.${state.fixedMeals.find((f) => f.id === slot.fixedMealId)?.preset ?? "custom"}` as DictKey)
                  : slot.skipped ? t(locale, "meal.out")
                  : variants.length > 1
                    ? t(locale, "meal.preparations", { n: new Set(variants.map((v) => v.recipeId)).size })
                    : recipeById(variants[0]?.recipeId)?.names[locale]}
            </h2>
            {(slot.fixedBreakfast || slot.fixedMealId) && (
              <p className="mt-1 font-semibold text-olive">{t(locale, "fixed.badge")}</p>
            )}
            {variants.length > 1 && !slot.skipped && (
              <p className="mt-1 text-sm text-ink/65">{t(locale, "meal.variantsHint")}</p>
            )}
            {sharedBase.length > 0 && !slot.skipped && (
              <p className="mt-1 text-sm font-semibold text-olive">
                {t(locale, "meal.sharedBase", {
                  items: sharedBase.map((id) => ingredientById.get(id)?.names[locale] ?? id).join(" + "),
                })}
              </p>
            )}
          </div>
          <button onClick={onClose} className="btn-ghost !px-3 !py-1" aria-label={t(locale, "meal.close")}>✕</button>
        </div>

        {!slot.fixedBreakfast && !slot.fixedMealId && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{t(locale, "meal.servings")}</span>
          <Stepper label={t(locale, "meal.servings")} value={servings} min={0} max={12} step={0.5}
            onChange={(v) => patchSlot(slot, { servingsOverride: v })} />
          <button className="chip" onClick={() => patchSlot(slot, { locked: !slot.locked })}>
            {slot.locked ? t(locale, "meal.unlock") : t(locale, "meal.lock")}
          </button>
          <button className="chip" onClick={() => patchSlot(slot, { skipped: !slot.skipped })}>
            {slot.skipped ? t(locale, "meal.unskip") : t(locale, "meal.skip")}
          </button>
        </div>
        )}

        {!slot.skipped && !slot.fixedMealId && !slot.fixedBreakfast && variants.map((variant) => {
          const recipe = recipeById(variant.recipeId);
          if (!recipe) return null;
          const vServings = variantServings(slot, variant, state.persons);
          const names = variantNames(variant, state.persons);
          const alternatives = alternativesFor(slot, state.persons, state.settings, 4, variant.personIds, state.inventory);
          return (
            <section key={variant.personIds.join("-")} className="mt-6 rounded-3xl bg-white p-4 ring-1 ring-sand">
              <h3 className="font-display text-xl text-deepgreen">
                {variants.length > 1
                  ? `${t(locale, "meal.forGroup", { names })}: ${recipe.names[locale]}`
                  : recipe.names[locale]}
                {variant.leftover ? ` · ${leftoverLabel(locale, variant)}` : ""}
              </h3>
              <p className="text-sm text-ink/60">
                {vServings} {t(locale, "meal.servings")}
                {recipe.minutes != null || recipe.kcal != null
                  ? ` · ${[recipe.minutes != null ? `${recipe.minutes} min` : null,
                      recipe.kcal != null ? `${recipe.kcal} kcal` : null].filter(Boolean).join(" · ")}`
                  : ` · ${t(locale, "recipe.noNutrition")}`}
              </p>
              <p className="text-sm text-ink/60">
                {t(locale, "recipe.quantityAssumption", {
                  basis: t(locale, recipe.quantityBasis === "themealdb-4-servings-assumption"
                    ? "recipe.basisMealDb"
                    : recipe.quantityBasis === "custom-servings" ? "recipes.basisCustom"
                    : recipe.quantityBasis === "custom-assumed-qty" ? "recipes.basisAssumedQty"
                    : recipe.quantityBasis === "custom-assumed-4" ? "recipes.basisCustomAssumed"
                    : "recipe.basisLocal"),
                })}
              </p>
              {recipe.customMeta?.noIngredients && (
                <p className="mt-2 rounded-2xl bg-amber-100 px-3 py-2 text-sm font-bold text-amber-900">
                  {t(locale, "recipes.noIngredients")}
                </p>
              )}
              {recipe.source === "custom" && recipe.sourceUrl && (
                <p className="mt-2 text-sm">
                  <span className="chip chip-on">{t(locale, "recipes.sourceCustom")}</span>{" "}
                  <a className="font-semibold text-terracotta underline"
                    href={recipe.sourceUrl} target="_blank" rel="noreferrer">
                    {t(locale, "recipe.original")} ↗
                  </a>
                </p>
              )}
              {recipe.source === "themealdb" && (
                <div className="mt-3">
                  {recipe.photoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={recipe.photoUrl} alt={recipe.names[locale]}
                      className="h-44 w-full rounded-2xl object-cover" loading="lazy"
                      onError={(e) => { e.currentTarget.style.display = "none"; }} />
                  )}
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <span className="chip chip-on">TheMealDB</span>
                    <span className="text-ink/65">{t(locale, "recipe.source")}</span>
                    {recipe.sourceUrl && (
                      <a className="font-semibold text-terracotta underline"
                        href={recipe.sourceUrl} target="_blank" rel="noreferrer">
                        {t(locale, "recipe.original")} ↗
                      </a>
                    )}
                  </p>
                </div>
              )}
              <h4 className="mt-4 font-semibold text-deepgreen">{t(locale, "meal.ingredients")}</h4>
              <ul className="mt-2 space-y-1 text-sm">
                {recipe.ingredients.map((ing) => {
                  const def = ingredientById.get(ing.id);
                  return (
                    <li key={ing.id} className="flex justify-between border-b border-sand/60 py-1">
                      <span>{def?.names[locale] ?? ing.id}</span>
                      <span className="font-semibold">{fmtQty(ing.qty * vServings, def?.unit ?? "g")}</span>
                    </li>
                  );
                })}
              </ul>
              {!!recipe.unmappedIngredients?.length && (
                <>
                  <h4 className="mt-4 font-semibold text-deepgreen">{t(locale, "recipe.unmapped")}</h4>
                  <ul className="mt-2 space-y-1 text-sm text-ink/75">
                    {recipe.unmappedIngredients.map((u) => (
                      <li key={u}>· {locale === "en" ? u : translateUnmappedIngredient(u, locale)}</li>
                    ))}
                  </ul>
                </>
              )}
              <h4 className="mt-4 font-semibold text-deepgreen">
                {recipe.source === "themealdb" && locale !== "en"
                  ? t(locale, "recipe.stepsEnglish")
                  : t(locale, "meal.steps")}
              </h4>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink/80">
                {recipe.steps[locale].map((s) => <li key={s}>{s}</li>)}
              </ol>
              {!slot.fixedBreakfast && !slot.fixedMealId && (<>
                <h4 className="mt-5 font-semibold text-deepgreen">
                  {variants.length > 1
                    ? t(locale, "meal.swapFor", { names })
                    : t(locale, "meal.alternatives")}
                </h4>
                <div className="mt-2 space-y-2">
                  {alternatives.map(({ recipe: alt }) => (
                    <button key={alt.id} className="flex w-full items-center justify-between gap-2 rounded-2xl bg-parchment/70 p-3 text-left ring-1 ring-sand"
                      onClick={() => swapVariant(variant, alt.id)}>
                      <span>
                        <span className="block font-semibold">{alt.names[locale]}</span>
                        <span className="text-xs text-ink/55">{t(locale, "recipe.noNutrition")}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </>)}
            </section>
          );
        })}
      </div>
    </div>
  );
}


function CustomItemsPicker({ locale, items, onChange }: {
  locale: Locale; items: FixedItem[]; onChange: (items: FixedItem[]) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const results = q
    ? ALL_INGREDIENTS.filter((i) => Object.values(i.names).some((n) => n.toLowerCase().includes(q))).slice(0, 12)
    : [];
  const toggle = (id: string) => {
    if (items.some((i) => i.ingredientId === id)) {
      onChange(items.filter((i) => i.ingredientId !== id));
    } else {
      const def = ingredientById.get(id)!;
      const qty = def.unit === "pc" ? 1 : def.unit === "ml" ? 200 : 100;
      onChange([...items, { ingredientId: id, qty }]);
    }
  };
  return (
    <div className="mt-2">
      <input className="input" placeholder={`🔎 ${t(locale, "home.search")}`} value={query}
        aria-label={t(locale, "home.search")} onChange={(e) => setQuery(e.target.value)} />
      <div className="mt-2 flex flex-wrap gap-2">
        {items.map((i) => (
          <button key={i.ingredientId} className="chip chip-on min-h-11 !px-3.5"
            onClick={() => toggle(i.ingredientId)}>
            ✓ {ingredientById.get(i.ingredientId)?.names[locale]} · {fmtQty(i.qty, ingredientById.get(i.ingredientId)?.unit ?? "g")} ✕
          </button>
        ))}
        {results.filter((r) => !items.some((i) => i.ingredientId === r.id)).map((r) => (
          <button key={r.id} className="chip min-h-11 !px-3.5" onClick={() => toggle(r.id)}>
            + {r.names[locale]}
          </button>
        ))}
      </div>
    </div>
  );
}

function FixedMealsEditor({ locale, state, update, onChange }: {
  locale: Locale; state: HouseholdState;
  update: (fn: (s: HouseholdState) => HouseholdState) => void; onChange: () => void;
}) {
  const [day, setDay] = useState(5);
  const [meal, setMeal] = useState<MealType>("dinner");
  const [preset, setPreset] = useState<FixedMealPreset>("frozenPizza");
  const [items, setItems] = useState<FixedItem[]>([]);
  const save = (fixedMeals: FixedMeal[]) => {
    update((s) => ({ ...s, fixedMeals, accepted: false }));
    setTimeout(onChange, 0);
  };
  return (
    <div className="card mt-5 p-5">
      <h2 className="font-display text-xl text-deepgreen">{t(locale, "fixed.title")}</h2>
      <p className="text-sm text-ink/70">{t(locale, "fixed.sub")}</p>
      {state.fixedMeals.length === 0
        ? <p className="mt-2 text-sm text-ink/55">{t(locale, "fixed.none")}</p>
        : (
          <ul className="mt-3 space-y-2">
            {state.fixedMeals.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-parchment/70 px-3 py-2">
                <span className="font-semibold">
                  {t(locale, `day.${f.day}` as DictKey)} · {t(locale, `meal.${f.meal}` as DictKey)} — {t(locale, `fixed.${f.preset}` as DictKey)}
                </span>
                <button className="chip min-h-10 !px-3"
                  onClick={() => save(state.fixedMeals.filter((x) => x.id !== f.id))}>
                  {t(locale, "fixed.remove")}
                </button>
              </li>
            ))}
          </ul>
        )}
      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label={t(locale, "fixed.title")}>
        {[0, 1, 2, 3, 4, 5, 6].map((d) => (
          <button key={d} aria-pressed={day === d}
            className={`chip min-h-11 !px-3 font-bold ${day === d ? "chip-on" : ""}`}
            onClick={() => setDay(d)}>
            {t(locale, "family.dayShort").split(",")[d]}
          </button>
        ))}
        {(["lunch", "dinner"] as MealType[]).map((m) => (
          <button key={m} aria-pressed={meal === m}
            className={`chip min-h-11 !px-3.5 font-bold ${meal === m ? "chip-on" : ""}`}
            onClick={() => setMeal(m)}>
            {t(locale, `meal.${m}` as DictKey)}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {FIXED_MEAL_PRESETS.map((f) => (
          <button key={f.id} aria-pressed={preset === f.id}
            className={`chip min-h-11 !px-3.5 !py-2 ${preset === f.id ? "chip-on" : ""}`}
            onClick={() => setPreset(f.id)}>
            {t(locale, `fixed.${f.id}` as DictKey)}
          </button>
        ))}
      </div>
      {preset === "custom" && (
        <>
          <p className="mt-2 text-sm text-ink/60">{t(locale, "fixed.customHint")}</p>
          <CustomItemsPicker locale={locale} items={items} onChange={setItems} />
        </>
      )}
      <button className="btn-primary mt-4 !px-5 !py-2.5"
        onClick={() => save([
          ...state.fixedMeals.filter((f) => !(f.day === day && f.meal === meal)),
          { id: uid(), day, meal, preset, items: preset === "custom" ? items : undefined },
        ])}>
        + {t(locale, "fixed.add")}
      </button>
    </div>
  );
}

function HomeTab({ locale, state, update }: {
  locale: Locale; state: HouseholdState; update: (fn: (s: HouseholdState) => HouseholdState) => void;
}) {
  const [category, setCategory] = useState<CatalogCategory | null>(null);
  const [subgroup, setSubgroup] = useState<string | null>(null);
  const [lastAdded, setLastAdded] = useState<{ itemId: string; name: string; location: InventoryItem["location"] } | null>(null);
  const [query, setQuery] = useState("");
  const [entry, setEntry] = useState<CatalogEntry | null>(null);
  const [customName, setCustomName] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [unitChoice, setUnitChoice] = useState<"base" | "big" | "pack">("base");
  const [location, setLocation] = useState<InventoryItem["location"]>("fridge");
  const [bucket, setBucket] = useState<ExpiryBucket>("nextWeek");
  const [addedId, setAddedId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ inventory: InventoryItem[]; msg: string } | null>(null);
  const ordered = inventoryDisplayOrder(state.inventory);
  const editItem = editId ? state.inventory.find((i) => i.id === editId) ?? null : null;

  const saveEdit = (patch: Partial<InventoryItem>, next: boolean) => {
    if (!editItem) return;
    const prev = state.inventory;
    const result = applyInventoryEdit(prev, editItem.id, patch);
    const name = itemName(locale, editItem);
    const msg = result.outcome === "removed" ? t(locale, "home.removedBanner", { name })
      : result.outcome === "merged" ? t(locale, "home.mergedBanner", { name })
      : t(locale, "home.updatedBanner", { name });
    update((s) => ({ ...s, inventory: result.inventory }));
    setUndo({ inventory: prev, msg });
    setFlashId(result.mergedIntoId ?? (result.outcome === "updated" ? editItem.id : null));
    if (next) {
      const idx = ordered.findIndex((i) => i.id === editItem.id);
      const upcoming = ordered.slice(idx + 1).find((i) => result.inventory.some((x) => x.id === i.id));
      setEditId(upcoming?.id ?? null);
    } else setEditId(null);
  };

  const frequent = frequentEntries(state.inventory);
  const groups = category ? subgroupsInCategory(category, locale) : [];
  const visibleGroups = subgroup ? groups.filter((g) => g.subgroup.id === subgroup) : groups;

  const pick = (e: CatalogEntry) => {
    setEntry(e); setCustomName(null);
    setQty(e.defaultQty); setUnitChoice("base"); setLocation(e.location);
    setBucket(e.location === "pantry" ? "longLife" : e.location === "freezer" ? "afterNextWeek" : "thisWeek");
    setAddedId(null);
  };
  const pickCustom = (name: string) => {
    setEntry(null); setCustomName(name);
    setQty(1); setUnitChoice("pack"); setLocation("pantry"); setBucket("nextWeek");
  };

  const unitLabel = (e: CatalogEntry | null) =>
    unitChoice === "pack" ? t(locale, "home.packsUnit")
    : unitChoice === "big" ? (e?.unit === "ml" ? "l" : "kg")
    : e?.unit ?? "pc";

  const add = () => {
    const baseUnit = entry?.unit ?? "pc";
    const item: InventoryItem = {
      id: uid(),
      ingredientId: entry?.id ?? "",
      name: entry ? entry.names[locale] : (customName ?? ""),
      qty,
      unit: unitChoice === "pack" ? "pack" : baseUnit,
      packSize: unitChoice === "pack" ? (entry?.packSize ?? 1) : undefined,
      location,
      expiresOn: expiryDateFor(bucket),
      expiryBucket: bucket,
    };
    if (unitChoice === "big") item.qty = qty * 1000;
    update((s) => ({ ...s, inventory: [...s.inventory, item] }));
    setAddedId(entry?.id ?? customName);
    setLastAdded({ itemId: item.id, name: item.name, location });
  };

  const entryChip = (e: CatalogEntry) => (
    <button key={e.id} aria-pressed={entry?.id === e.id}
      className={`chip min-h-11 !px-3.5 !py-2 ${entry?.id === e.id ? "chip-on" : ""} ${addedId === e.id ? "!border-olive !bg-olive/15 font-bold" : ""}`}
      onClick={() => pick(e)}>
      {iconFor(e) && <span aria-hidden>{iconFor(e)}</span>}
      {addedId === e.id ? "✓ " : ""}{e.names[locale]}
    </button>
  );

  const daysLeft = (iso: string) =>
    Math.round((new Date(iso + "T12:00:00").getTime() - new Date().setHours(12, 0, 0, 0)) / 86400000);

  return (
    <section className="mt-5">
      <div className="card p-5">
        <h1 className="font-display text-2xl text-deepgreen">{t(locale, "home.title")}</h1>
        <p className="text-ink/70">{t(locale, "home.pickCategory")}</p>

        <div className="mt-4">
          <input className="input !py-3 text-base" placeholder={`🔎 ${t(locale, "home.search")}`} value={query}
            aria-label={t(locale, "home.search")}
            onChange={(e) => setQuery(e.target.value)} />
        </div>

        {lastAdded && (
          <p role="status" className="pop-in mt-3 rounded-2xl bg-olive/15 px-4 py-3 font-bold text-deepgreen ring-1 ring-olive">
            {t(locale, "home.addedBanner", { name: lastAdded.name, where: t(locale, `home.${lastAdded.location}` as DictKey) })}
          </p>
        )}

        {!query.trim() && frequent.length > 0 && (
          <div className="mt-4">
            <h2 className="text-sm font-bold text-deepgreen">{t(locale, "home.frequent")}</h2>
            <div className="mt-2 flex flex-wrap gap-2">{frequent.map(entryChip)}</div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {CATALOG_CATEGORIES.map((c) => (
            <button key={c.id} aria-pressed={category === c.id && !query}
              onClick={() => { setCategory(c.id); setSubgroup(null); setQuery(""); }}
              className={`flex min-h-14 items-center gap-2 rounded-2xl px-3 py-2 text-left ring-1 transition ${
                category === c.id && !query ? "bg-deepgreen text-cream ring-deepgreen" : "bg-parchment/70 ring-sand hover:bg-parchment"}`}>
              <span className="text-xl" aria-hidden>{c.icon}</span>
              <span>
                <span className="block text-sm font-bold leading-tight">{t(locale, `cat.${c.id}` as DictKey)}</span>
                <span className={`block text-xs ${category === c.id && !query ? "text-cream/75" : "text-ink/55"}`}>
                  {t(locale, "home.items", { n: catalogInCategory(c.id).length })}
                </span>
              </span>
            </button>
          ))}
        </div>

        {query.trim() ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {searchCatalog(query).map(entryChip)}
            {searchCatalog(query).length === 0 && (
              <span className="flex flex-wrap items-center gap-2 text-sm text-ink/65">
                {t(locale, "home.noResults")}
                <button className="chip min-h-11 !px-3.5 !py-2" onClick={() => pickCustom(query.trim())}>
                  + {t(locale, "home.addAnyway", { q: query.trim() })}
                </button>
              </span>
            )}
          </div>
        ) : category && (
          <div className="mt-4">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t(locale, `cat.${category}` as DictKey)}>
              <button aria-pressed={subgroup === null}
                className={`chip min-h-11 !px-3.5 !py-2 font-bold ${subgroup === null ? "chip-on" : ""}`}
                onClick={() => setSubgroup(null)}>
                {t(locale, "home.allSubgroups")}
              </button>
              {groups.map(({ subgroup: g, entries }) => (
                <button key={g.id} aria-pressed={subgroup === g.id}
                  className={`chip min-h-11 !px-3.5 !py-2 font-bold ${subgroup === g.id ? "chip-on" : ""}`}
                  onClick={() => setSubgroup(subgroup === g.id ? null : g.id)}>
                  <span aria-hidden>{g.icon}</span> {g.names[locale]}
                  <span className="text-xs opacity-70">{entries.length}</span>
                </button>
              ))}
            </div>
            {visibleGroups.map(({ subgroup: g, entries }) => (
              <div key={g.id} className="mt-4">
                <h3 className="text-sm font-bold uppercase tracking-wide text-ink/55">
                  <span aria-hidden>{g.icon}</span> {g.names[locale]}
                </h3>
                <div className="mt-2 flex flex-wrap gap-2">{entries.map(entryChip)}</div>
              </div>
            ))}
          </div>
        )}

        {(entry || customName) && (
          <div className="mt-5 rounded-3xl bg-parchment/80 p-4 ring-1 ring-sand">
            <h2 className="font-display text-xl text-deepgreen">
              {entry ? entry.names[locale] : customName}
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold">{t(locale, "home.qty")}</span>
              <Stepper label={t(locale, "home.qty")} value={qty} min={0.5} max={10000}
                step={unitChoice === "base" && entry && entry.unit !== "pc" ? 50 : 1}
                onChange={setQty} />
              <span className="flex flex-wrap gap-1.5" role="group" aria-label={t(locale, "home.unit")}>
                {((entry && entry.unit !== "pc"
                  ? [["base", entry.unit], ["big", entry.unit === "ml" ? "l" : "kg"], ["pack", t(locale, "home.packsUnit")]]
                  : [["base", "pc"], ["pack", t(locale, "home.packsUnit")]]) as [typeof unitChoice, string][]).map(([u, label]) => (
                  <button key={u} aria-pressed={unitChoice === u}
                    className={`chip min-h-11 !px-3.5 ${unitChoice === u ? "chip-on" : ""}`}
                    onClick={() => {
                      setUnitChoice(u);
                      if (u === "pack") setQty(1);
                      else if (u === "big") setQty(1);
                      else setQty(entry?.defaultQty ?? 1);
                    }}>
                    {label}
                  </button>
                ))}
              </span>
              <span className="text-sm text-ink/55">{qty} {unitLabel(entry)}</span>
            </div>

            <div className="mt-4">
              <span className="text-sm font-semibold">{t(locale, "home.whenExpires")}</span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {EXPIRY_BUCKETS.map((b) => (
                  <button key={b.id} aria-pressed={bucket === b.id}
                    className={`chip min-h-11 justify-center !px-2 !py-2 text-center !text-[13px] leading-tight ${bucket === b.id ? "chip-on" : ""}`}
                    onClick={() => setBucket(b.id)}>
                    {t(locale, `home.exp.${b.id}` as DictKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{t(locale, "home.where")}:</span>
              {(["fridge", "freezer", "pantry"] as const).map((loc) => (
                <button key={loc} aria-pressed={location === loc}
                  className={`chip min-h-11 !px-3.5 ${location === loc ? "chip-on" : ""}`}
                  onClick={() => setLocation(loc)}>
                  {t(locale, `home.${loc}` as DictKey)}
                </button>
              ))}
              <button className="btn-primary ml-auto !px-6 !py-2.5" onClick={add}>
                {addedId && addedId === (entry?.id ?? customName) ? t(locale, "home.added") : t(locale, "home.add")}
              </button>
            </div>
          </div>
        )}
      </div>

      <h2 className="mt-6 font-display text-xl text-deepgreen">
        {t(locale, "home.inStock", { n: state.inventory.length })}
      </h2>
      {state.inventory.length > 0 && <p className="text-sm text-ink/60">{t(locale, "home.editHint")}</p>}
      {(() => {
        const soon = state.inventory.filter((i) => inventoryTag(i) === "useSoon");
        const check = state.inventory.filter((i) => inventoryTag(i) === "expiredCheck");
        return (<>
          {soon.length > 0 && <p className="mt-2 rounded-2xl bg-amber-100 px-4 py-3 text-sm font-bold text-amber-900">
            {t(locale, "home.toUseNow", { items: soon.map((i) => itemName(locale, i)).join(", ") })}</p>}
          {check.length > 0 && <p className="mt-2 rounded-2xl bg-red-100 px-4 py-3 text-sm font-bold text-red-800">
            {t(locale, "home.toCheck", { items: check.map((i) => itemName(locale, i)).join(", ") })}</p>}
        </>);
      })()}
      {undo && (
        <p role="status" className="pop-in mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-olive/15 px-4 py-3 font-bold text-deepgreen ring-1 ring-olive">
          <span>{undo.msg}</span>
          <button className="chip min-h-11 !px-3.5 bg-white/70"
            onClick={() => { update((s) => ({ ...s, inventory: undo.inventory })); setUndo(null); setFlashId(null); }}>
            ↩ {t(locale, "home.undo")}
          </button>
        </p>
      )}
      {(["fridge", "freezer", "pantry"] as const).map((loc) => {
        const items = state.inventory.filter((i) => i.location === loc)
          .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
        if (!items.length) return null;
        return (
          <div key={loc} className="card mt-3 p-5">
            <h3 className="font-display text-lg text-deepgreen">{t(locale, `home.${loc}` as DictKey)}</h3>
            <ul className="mt-2 divide-y divide-sand/70">
              {items.map((item) => {
                const d = daysLeft(item.expiresOn);
                const b = item.expiryBucket ?? bucketForDate(item.expiresOn);
                return (
                  <li key={item.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-2 py-2 ${lastAdded?.itemId === item.id || flashId === item.id ? "pop-in bg-olive/15 ring-1 ring-olive" : ""}`}>
                    <button type="button" className="min-w-0 flex-1 py-1 text-left"
                      aria-label={`${t(locale, "home.edit")} ${itemName(locale, item)}`}
                      onClick={() => setEditId(item.id)}>
                      <span className="font-semibold">{itemName(locale, item)}</span>
                      <span className="ml-2 text-sm text-ink/60">
                        {item.unit === "pack" ? `${item.qty} ${t(locale, "home.packsUnit")}` : fmtQty(item.qty, item.unit)}
                      </span>
                      {inventoryTag(item) !== "normal" && (
                        <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${inventoryTag(item) === "expiredCheck" ? "bg-red-100 text-red-800" : inventoryTag(item) === "staple" ? "bg-parchment text-ink/60" : "bg-amber-100 text-amber-900"}`}>
                          {t(locale, `home.tag.${inventoryTag(item)}` as DictKey)}
                        </span>
                      )}
                      <span className="block text-xs text-ink/55">
                        {t(locale, `home.exp.${b}` as DictKey)} · {item.expiresOn}
                      </span>
                    </button>
                    <button className="chip min-h-11 !px-3.5" aria-label={`${t(locale, "home.edit")} ${itemName(locale, item)}`}
                      onClick={() => setEditId(item.id)}>
                      ✏️ {t(locale, "home.edit")}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {state.inventory.length === 0 && (
        <p className="card mt-3 p-5 text-ink/55">{t(locale, "home.empty")}</p>
      )}
      {editItem && (
        <InventoryEditSheet key={editItem.id} locale={locale} item={editItem}
          progress={{ n: ordered.findIndex((i) => i.id === editItem.id) + 1, total: ordered.length }}
          hasNext={ordered.findIndex((i) => i.id === editItem.id) < ordered.length - 1}
          onCancel={() => setEditId(null)}
          onSave={(patch, next) => saveEdit(patch, next)} />
      )}
    </section>
  );
}

/** CR9: mini popup (bottom sheet) to edit one at-home item in place —
 *  quantity stepper, unit/packs, simplified expiry, location, plus
 *  "Save & next" to walk through the whole list without reopening. */
function InventoryEditSheet({ locale, item, progress, hasNext, onCancel, onSave }: {
  locale: Locale; item: InventoryItem;
  progress: { n: number; total: number }; hasNext: boolean;
  onCancel: () => void;
  onSave: (patch: Partial<InventoryItem>, next: boolean) => void;
}) {
  const entry = catalogById.get(item.ingredientId);
  const baseUnit: "g" | "ml" | "pc" = entry?.unit
    ?? (item.unit === "pack" ? "pc" : item.unit);
  const packSize = entry?.packSize ?? item.packSize ?? 1;
  const initialChoice: "base" | "big" | "pack" =
    item.unit === "pack" ? "pack"
    : (baseUnit === "g" || baseUnit === "ml") && item.qty >= 1000 ? "big" : "base";
  const [unitChoice, setUnitChoice] = useState(initialChoice);
  const [qty, setQty] = useState(initialChoice === "big" ? item.qty / 1000 : item.qty);
  const [location, setLocation] = useState(item.location);
  const initialBucket = item.expiryBucket ?? bucketForDate(item.expiresOn);
  const [bucket, setBucket] = useState<ExpiryBucket>(initialBucket);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const factor = (u: typeof unitChoice) => (u === "big" ? 1000 : u === "pack" ? packSize : 1);
  const switchUnit = (u: typeof unitChoice) => {
    if (u === unitChoice) return;
    const baseAmount = qty * factor(unitChoice);
    setQty(Math.round((baseAmount / factor(u)) * 100) / 100);
    setUnitChoice(u);
  };
  const step = unitChoice === "pack" ? 0.5
    : unitChoice === "big" ? 0.1
    : baseUnit === "pc" ? 1
    : qty < 200 ? 10 : 50;
  const unitOptions = (baseUnit !== "pc"
    ? [["base", baseUnit], ["big", baseUnit === "ml" ? "l" : "kg"], ["pack", t(locale, "home.packsUnit")]]
    : [["base", "pc"], ["pack", t(locale, "home.packsUnit")]]) as [typeof unitChoice, string][];

  const patch = (): Partial<InventoryItem> => ({
    qty: unitChoice === "big" ? Math.round(qty * 1000) : qty,
    unit: unitChoice === "pack" ? "pack" : baseUnit,
    packSize: unitChoice === "pack" ? packSize : undefined,
    location,
    // Keep the exact date when the bucket was not touched, so duplicates
    // with different expiries stay distinct; a new bucket re-dates it.
    expiresOn: bucket === initialBucket ? item.expiresOn : expiryDateFor(bucket),
    expiryBucket: bucket,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 sm:items-center"
      role="dialog" aria-modal="true" aria-label={t(locale, "home.editTitle")}
      onClick={onCancel}
      onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }}>
      <div className="pop-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-cream p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-warm sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-2xl text-deepgreen">{itemName(locale, item)}</h2>
            <p className="text-sm text-ink/60">
              {t(locale, "home.editingWhich", {
                qty: item.unit === "pack" ? `${item.qty} ${t(locale, "home.packsUnit")}` : fmtQty(item.qty, item.unit),
                where: t(locale, `home.${item.location}` as DictKey),
                date: item.expiresOn,
              })}
              {" · "}{t(locale, "home.progress", progress)}
            </p>
          </div>
          <button type="button" aria-label={t(locale, "home.cancel")}
            className="chip min-h-11 shrink-0 !px-3.5" onClick={onCancel}>✕</button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold">{t(locale, "home.qty")}</span>
          <Stepper label={t(locale, "home.qty")} value={qty} min={0} max={10000} step={step} onChange={setQty} />
          <span className="flex flex-wrap gap-1.5" role="group" aria-label={t(locale, "home.unit")}>
            {unitOptions.map(([u, label]) => (
              <button key={u} type="button" aria-pressed={unitChoice === u}
                className={`chip min-h-11 !px-3.5 ${unitChoice === u ? "chip-on" : ""}`}
                onClick={() => switchUnit(u)}>
                {label}
              </button>
            ))}
          </span>
        </div>
        {qty === 0 && <p className="mt-2 text-sm font-semibold text-clay">{t(locale, "home.zeroHint")}</p>}

        <div className="mt-4">
          <span className="text-sm font-semibold">{t(locale, "home.whenExpires")}</span>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {EXPIRY_BUCKETS.map((b) => (
              <button key={b.id} type="button" aria-pressed={bucket === b.id}
                className={`chip min-h-11 justify-center !px-2 !py-2 text-center !text-[13px] leading-tight ${bucket === b.id ? "chip-on" : ""}`}
                onClick={() => setBucket(b.id)}>
                {t(locale, `home.exp.${b.id}` as DictKey)}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{t(locale, "home.where")}:</span>
          {(["fridge", "freezer", "pantry"] as const).map((loc) => (
            <button key={loc} type="button" aria-pressed={location === loc}
              className={`chip min-h-11 !px-3.5 ${location === loc ? "chip-on" : ""}`}
              onClick={() => setLocation(loc)}>
              {t(locale, `home.${loc}` as DictKey)}
            </button>
          ))}
        </div>

        {confirmRemove ? (
          <div className="mt-5 rounded-2xl bg-red-50 p-4 ring-1 ring-red-200">
            <p className="font-bold text-red-900">{t(locale, "home.removeConfirm", { name: itemName(locale, item) })}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="min-h-11 rounded-full bg-red-600 px-4 font-bold text-white"
                onClick={() => onSave({ qty: 0 }, hasNext)}>
                {t(locale, "home.removeYes")}
              </button>
              <button type="button" className="chip min-h-11 !px-4" onClick={() => setConfirmRemove(false)}>
                {t(locale, "home.keep")}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" className="chip min-h-11 !px-3.5 !text-red-800"
              onClick={() => setConfirmRemove(true)}>
              {t(locale, "home.remove")}
            </button>
            <button type="button" className="chip min-h-11 !px-4" onClick={onCancel}>
              {t(locale, "home.cancel")}
            </button>
            <span className="ml-auto flex flex-wrap gap-2">
              <button type="button" className="chip min-h-11 !px-4 font-bold" onClick={() => onSave(patch(), false)}>
                {t(locale, "home.save")}
              </button>
              {hasNext && (
                <button type="button" className="btn-primary min-h-11 !px-5 !py-2.5" onClick={() => onSave(patch(), true)}>
                  {t(locale, "home.saveNext")} →
                </button>
              )}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function FamilyTab({ locale, state, update }: {
  locale: Locale; state: HouseholdState; update: (fn: (s: HouseholdState) => HouseholdState) => void;
}) {
  const patchPerson = (id: string, patch: Partial<Person>) =>
    update((s) => ({ ...s, slots: [], accepted: false, persons: s.persons.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const nameRefs = useRef(new Map<string, HTMLInputElement>());
  useEffect(() => {
    if (!justAddedId) return;
    const timer = setTimeout(() => {
      cardRefs.current.get(justAddedId)?.scrollIntoView({ behavior: "smooth", block: "center" });
      nameRefs.current.get(justAddedId)?.focus({ preventScroll: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [justAddedId, state.persons.length]);
  const addPerson = () => {
    const id = uid();
    update((s) => ({
      ...s, persons: [...s.persons, normalizePerson({
        id, name: "", age: 30, likes: [], dislikes: [], diets: [], allergies: [],
        presence: { breakfast: [true, true], lunch: [true, true], dinner: [true, true], snack: [false, true] },
      })],
    }));
    setJustAddedId(id);
  };

  return (
    <section className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl text-deepgreen">
          {t(locale, "family.title")}
          <span className="ml-2 align-middle text-base font-semibold text-ink/55">
            {t(locale, "family.count", { n: state.persons.length })}
          </span>
        </h1>
        <button className="btn-primary !px-5 !py-2.5" onClick={addPerson}>
          + {t(locale, "family.addPerson")}
        </button>
      </div>

      {justAddedId && state.persons.some((p) => p.id === justAddedId) && (
        <p role="status" className="pop-in mt-4 rounded-2xl bg-olive/15 px-4 py-3 font-bold text-deepgreen ring-1 ring-olive">
          {t(locale, "family.addedBanner")}
        </p>
      )}

      <div className="card mt-4 p-5">
        <h2 className="font-semibold text-deepgreen">{t(locale, "family.invite")}</h2>
        <p className="mt-1 text-sm text-ink/70">{t(locale, "family.inviteText")}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <code className="rounded-xl bg-parchment px-4 py-2 font-mono text-lg font-bold tracking-widest">{state.inviteCode}</code>
          <button className="btn-ghost" onClick={() => navigator.clipboard?.writeText(state.inviteCode)}>
            {t(locale, "family.copyCode")}
          </button>
          <span className="text-sm text-ink/60">{t(locale, "account.role")}: {state.role}</span>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {state.persons.map((person) => (
          <div key={person.id}
            ref={(el) => { if (el) cardRefs.current.set(person.id, el); else cardRefs.current.delete(person.id); }}
            className={`card scroll-mt-24 p-5 ${justAddedId === person.id ? "pop-in !ring-4 !ring-olive" : ""}`}>
            {justAddedId === person.id && (
              <span className="mb-3 inline-block rounded-full bg-olive px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
                ✓ {t(locale, "family.newPerson")}
              </span>
            )}
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-40 flex-1">
                <label className="label" htmlFor={`name-${person.id}`}>{t(locale, "family.name")}</label>
                <input id={`name-${person.id}`} className="input" value={person.name}
                  ref={(el) => { if (el) nameRefs.current.set(person.id, el); else nameRefs.current.delete(person.id); }}
                  placeholder={t(locale, "family.namePlaceholder")}
                  onChange={(e) => patchPerson(person.id, { name: e.target.value })} />
              </div>
              <div>
                <span className="label">{t(locale, "family.age")}</span>
                <Stepper label={t(locale, "family.age")} value={person.age} min={0} max={110}
                  onChange={(v) => patchPerson(person.id, { age: v })} />
              </div>
              <button className="chip" onClick={() => update((s) => ({ ...s, persons: s.persons.filter((p) => p.id !== person.id), slots: [] }))}>
                {t(locale, "family.remove")}
              </button>
            </div>

            <TokenEditor locale={locale} label={t(locale, "family.likes")} values={person.likes}
              onChange={(likes) => patchPerson(person.id, { likes })} />
            <TokenEditor locale={locale} label={t(locale, "family.dislikes")} values={person.dislikes}
              onChange={(dislikes) => patchPerson(person.id, { dislikes })} />
            <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-deepgreen">
              <input type="checkbox" className="h-5 w-5 accent-[#C0562F]"
                checked={Boolean(person.acceptedOnly)}
                onChange={(e) => patchPerson(person.id, { acceptedOnly: e.target.checked })} />
              {t(locale, "family.acceptedOnly")}
            </label>
            {person.acceptedOnly && (
              <details className="mt-2" open>
                <summary className="text-sm font-bold text-deepgreen">{t(locale, "family.accepted")}</summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...customRecipesToRecipes(state.customRecipes), ...LOCAL_RECIPES].filter((r) => r.mealTypes.includes("dinner")).map((r) => {
                    const on = (person.acceptedRecipeIds ?? []).includes(r.id);
                    return (
                      <button key={r.id} aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`}
                        onClick={() => patchPerson(person.id, {
                          acceptedRecipeIds: on
                            ? (person.acceptedRecipeIds ?? []).filter((x) => x !== r.id)
                            : [...(person.acceptedRecipeIds ?? []), r.id],
                        })}>
                        {r.names[locale]}
                      </button>
                    );
                  })}
                </div>
              </details>
            )}

            <h3 className="mt-4 text-sm font-bold text-deepgreen">{t(locale, "family.diets")}</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {DIETS.map((diet) => {
                const on = person.diets.includes(diet);
                return (
                  <button key={diet} aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`}
                    onClick={() => patchPerson(person.id, {
                      diets: on ? person.diets.filter((d) => d !== diet) : [...person.diets, diet],
                    })}>
                    {t(locale, `diet.${diet}` as DictKey)}
                  </button>
                );
              })}
            </div>

            <h3 className="mt-4 text-sm font-bold text-deepgreen">{t(locale, "family.allergies")}</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.entries(ALLERGENS[locale]).map(([key, label]) => {
                const on = person.allergies.includes(key);
                return (
                  <button key={key} aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`}
                    onClick={() => patchPerson(person.id, {
                      allergies: on ? person.allergies.filter((a) => a !== key) : [...person.allergies, key],
                    })}>
                    {label}
                  </button>
                );
              })}
            </div>

            <h3 className="mt-4 text-sm font-bold text-deepgreen">{t(locale, "breakfast.title")}</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {BREAKFAST_PRESETS.map((b) => {
                const on = (person.breakfast?.preset ?? "milkCereals") === b.id;
                return (
                  <button key={b.id} aria-pressed={on} className={`chip min-h-11 !px-3.5 !py-2 ${on ? "chip-on" : ""}`}
                    onClick={() => patchPerson(person.id, {
                      breakfast: { preset: b.id as BreakfastPreset, items: person.breakfast?.items },
                    })}>
                    {t(locale, `breakfast.${b.id}` as DictKey)}
                  </button>
                );
              })}
            </div>
            {person.breakfast?.preset === "custom" && (
              <>
                <p className="mt-2 text-sm text-ink/60">{t(locale, "breakfast.customHint")}</p>
                <CustomItemsPicker locale={locale} items={person.breakfast.items ?? []}
                  onChange={(items) => patchPerson(person.id, { breakfast: { preset: "custom", items } })} />
              </>
            )}

            <h3 className="mt-4 text-sm font-bold text-deepgreen">{t(locale, "family.presence")}</h3>
            <p className="text-xs text-ink/55">{t(locale, "family.presenceSub")}</p>
            <PresenceGrid locale={locale} person={person}
              onChange={(presenceDays) => patchPerson(person.id, { presenceDays })}
              onCopyToAll={() => update((s) => ({
                ...s, slots: [], accepted: false,
                persons: s.persons.map((p) => ({ ...p, presenceDays: expandPresence(person) })),
              }))} />
          </div>
        ))}
      </div>
    </section>
  );
}

function PresenceGrid({ locale, person, onChange, onCopyToAll }: {
  locale: Locale; person: Person;
  onChange: (days: Record<MealType, boolean[]>) => void; onCopyToAll: () => void;
}) {
  const days = expandPresence(person);
  const short = t(locale, "family.dayShort").split(",");
  const toggle = (meal: MealType, day: number) => {
    const next = structuredClone(days);
    next[meal][day] = !next[meal][day];
    onChange(next);
  };
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-1.5">
        {([["all", "family.allDays"], ["weekdays", "family.weekdaysOnly"],
           ["weekend", "family.weekendOnly"], ["none", "family.noDays"]] as const).map(([pattern, label]) => (
          <button key={pattern} className="chip min-h-10 !px-3"
            onClick={() => onChange(presencePattern(person, pattern))}>
            {t(locale, label)}
          </button>
        ))}
        <button className="chip min-h-10 !px-3" onClick={onCopyToAll}>
          {t(locale, "family.copyToAll")}
        </button>
      </div>
      <div className="mt-3 grid grid-cols-[3.2rem_repeat(7,1fr)] items-center gap-1" role="group"
        aria-label={`${person.name} ${t(locale, "family.presence")}`}>
        <span />
        {short.map((d, i) => (
          <span key={i} className={`text-center text-xs font-bold ${i >= 5 ? "text-terracotta" : "text-ink/55"}`}>{d}</span>
        ))}
        {(["lunch", "dinner"] as MealType[]).map((meal) => (
          <>
            <span key={`${meal}-label`} className="text-xs font-bold text-deepgreen">
              {t(locale, `meal.${meal}` as DictKey)}
            </span>
            {days[meal].map((on, day) => (
              <button key={`${meal}-${day}`} aria-pressed={on}
                aria-label={`${person.name} ${t(locale, `day.${day}` as DictKey)} ${t(locale, `meal.${meal}` as DictKey)} ${t(locale, "family.atHome")}`}
                onClick={() => toggle(meal, day)}
                className={`flex min-h-11 items-center justify-center rounded-xl text-base font-bold ring-1 transition ${
                  on ? "bg-olive text-white ring-olive" : "bg-white/70 text-ink/30 ring-sand"}`}>
                {on ? "✓" : "—"}
              </button>
            ))}
          </>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {(["breakfast", "snack"] as MealType[]).map((meal) => (
          <span key={meal} className="flex items-center gap-2 text-xs font-semibold text-ink/65">
            {t(locale, `meal.${meal}` as DictKey)}
            {([0, 5] as const).map((day) => (
              <button key={day} aria-pressed={days[meal][day]}
                aria-label={`${person.name} ${t(locale, `meal.${meal}` as DictKey)} ${day === 0 ? t(locale, "family.weekday") : t(locale, "family.weekend")}`}
                onClick={() => {
                  const next = structuredClone(days);
                  const value = !next[meal][day];
                  for (let d = day === 0 ? 0 : 5; d < (day === 0 ? 5 : 7); d++) next[meal][d] = value;
                  onChange(next);
                }}
                className={`chip min-h-9 !px-2.5 !text-xs ${days[meal][day] ? "chip-on" : ""}`}>
                {day === 0 ? t(locale, "family.weekday") : t(locale, "family.weekend")}
              </button>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

function TokenEditor({ locale, label, values, onChange }: {
  locale: Locale; label: string; values: string[]; onChange: (v: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const suggestions = ALL_INGREDIENTS
    .filter((i) => draft && Object.values(i.names).some((n) => n.toLowerCase().includes(draft.toLowerCase())))
    .slice(0, 5);
  return (
    <div className="mt-4">
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-2">
        {values.map((v) => (
          <button key={v} className="chip chip-on" onClick={() => onChange(values.filter((x) => x !== v))}>
            {ingredientById.get(v)?.names[locale] ?? v} ✕
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={label} />
        <button className="btn-ghost shrink-0" onClick={() => { if (draft.trim()) { onChange([...values, draft.trim()]); setDraft(""); } }}>
          {t(locale, "common.add")}
        </button>
      </div>
      {suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button key={s.id} className="chip" onClick={() => { onChange([...values, s.id]); setDraft(""); }}>
              {s.names[locale]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ShoppingTab({ locale, state, slots, update, goWeek }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  update: (fn: (s: HouseholdState) => HouseholdState) => void; goWeek: () => void;
}) {
  const [mode, setMode] = useState<"assistant" | "supermarket" | "picnic">("picnic");
  const [customName, setCustomName] = useState("");
  const [copied, setCopied] = useState(false);

  const grocery = useMemo(() => buildGroceryPlan({
    slots, persons: state.persons, inventory: state.inventory,
    fixedMeals: state.fixedMeals, purchases: state.purchases,
    customItems: state.customItems, packOverrides: state.packOverrides,
  }), [slots, state.persons, state.inventory, state.fixedMeals,
    state.purchases, state.customItems, state.packOverrides]);
  const items: ShoppingItem[] = useMemo(
    () => buildShoppingList(slots, state.persons, state.inventory, state.fixedMeals)
      .map((item) => ({ ...item, packs: state.packOverrides[item.ingredientId] ?? item.packs })),
    [slots, state.persons, state.inventory, state.fixedMeals, state.packOverrides],
  );

  if (!state.accepted) {
    return (
      <section className="card mt-5 p-8 text-center">
        <h1 className="font-display text-2xl text-deepgreen">{t(locale, "shop.title")}</h1>
        <p className="mt-2 text-ink/70">{t(locale, "shop.needFirst")}</p>
        <button className="btn-primary mt-5" onClick={goWeek}>{t(locale, "app.week")}</button>
      </section>
    );
  }

  const setPurchase = (key: string, record: PurchaseRecord | null) => update((s) => {
    const purchases = { ...s.purchases };
    if (record) purchases[key] = record; else delete purchases[key];
    return { ...s, purchases };
  });
  const markPicnicManual = (key: string) => setPurchase(key, {
    status: "picnic", picnic: { manual: true }, updatedAt: new Date().toISOString(),
  });
  const toggleBought = (key: string, bought: boolean) => setPurchase(key,
    bought ? { status: "bought", updatedAt: new Date().toISOString() } : null);

  const itemLabel = (item: GroceryItem) => item.label
    ?? (item.ingredientId
      ? ingredientById.get(item.ingredientId)?.names[locale]
        ?? catalogById.get(item.ingredientId)?.names[locale] ?? item.ingredientId
      : item.key);
  const dishLabel = (dish: string) => {
    if (dish.startsWith("breakfast:")) {
      const person = state.persons.find((p) => p.id === dish.slice(10));
      const preset = person?.breakfast?.preset ?? "custom";
      return `${person?.name ?? ""} · ${t(locale, `breakfast.${preset}` as DictKey)}`;
    }
    if (dish.startsWith("fixed:")) {
      const fixed = state.fixedMeals.find((f) => f.id === dish.slice(6));
      return fixed ? t(locale, `fixed.${fixed.preset}` as DictKey) : dish;
    }
    return recipeById(dish)?.names[locale] ?? dish;
  };
  const statusChip = (status: GroceryStatus) => (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
      status === "home" ? "bg-olive/20 text-deepgreen"
      : status === "picnic" ? "bg-sky-100 text-sky-900"
      : status === "bought" ? "bg-emerald-100 text-emerald-900"
      : "bg-amber-100 text-amber-900"}`}>
      {t(locale, `grocery.status.${status}` as DictKey)}
    </span>
  );
  const qtyText = (item: GroceryItem) => item.textual
    ? t(locale, "grocery.textual")
    : `${t(locale, "shop.needed")} ${fmtQty(item.needed ?? 0, item.unit ?? "pc")}`
      + (item.fromHome > 0 ? ` · ${t(locale, "shop.fromHome")} ${fmtQty(item.fromHome, item.unit ?? "pc")}` : "")
      + ((item.toBuy ?? 0) > 0 && item.packs != null
        ? ` · ${t(locale, "shop.buy")} ${item.packs} ${t(locale, "shop.packs")} × ${fmtQty(item.packSize ?? 1, item.unit ?? "pc")}`
        : "")
      + (item.substitutions?.length
        ? item.substitutions.map((sub) => ` · ${t(locale, "week.substitution", {
            home: ingredientById.get(sub.ingredientId)?.names[locale] ?? sub.name,
            need: item.ingredientId ? ingredientById.get(item.ingredientId)?.names[locale] ?? item.ingredientId : "",
            qty: fmtQty(sub.qty, item.unit ?? "pc"),
          })}`).join("")
        : "")
      + (item.picnic?.productName ? ` · ${item.picnic.productName}` : "")
      + (item.picnic?.priceCents != null ? ` · ${eur(item.picnic.priceCents)}` : "");

  const supermarketText = () => grocery.supermarket.flatMap((group) => [
    DEPARTMENTS.find((d) => d.id === group.department)?.names[locale] ?? group.department,
    ...group.items.filter((i) => i.status === "supermarket")
      .map((i) => `- ${itemLabel(i)}${i.packs != null ? ` × ${i.packs}` : ""}`),
  ]).join("\n");

  const coverage = inventoryCoverage(slots, state.persons, state.inventory, state.fixedMeals, new Date(), state.settings.recipeSource);
  const staples = stapleNeeds(slots, state.persons, state.fixedMeals);
  const superTotal = grocery.summary.supermarket + grocery.summary.bought;
  return (
    <section className="mt-5">
      <h1 className="font-display text-3xl text-deepgreen">{t(locale, "shop.title")}</h1>
      <p className="mt-2 text-sm text-ink/70">{t(locale, "grocery.flow")}</p>
      <p className="mt-3 rounded-2xl bg-olive/15 px-4 py-3 font-bold text-deepgreen ring-1 ring-olive">
        {t(locale, "grocery.summary", {
          total: grocery.summary.total, home: grocery.summary.home,
          picnic: grocery.summary.picnic, supermarket: grocery.summary.supermarket,
          bought: grocery.summary.bought,
        })}
        {grocery.summary.picnicTotalCents != null && (
          <span className="block text-sm">
            {t(locale, "grocery.picnicTotal", { total: eur(grocery.summary.picnicTotalCents) })}
          </span>
        )}
      </p>
      <p className="mt-2 text-sm text-ink/65">{t(locale, "shop.coverage", { pct: coverage.coveragePct })}</p>
      {staples.length > 0 && (
        <p className="mt-2 rounded-2xl bg-parchment px-4 py-3 text-sm text-ink/75">
          {t(locale, "shop.stapleCheck", {
            items: staples.map((x) => `${ingredientById.get(x.ingredientId)?.names[locale]} ${fmtQty(x.needed, x.unit)}`).join(", "),
          })}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t(locale, "shop.title")}>
        {([["picnic", "grocery.picnic"], ["supermarket", "grocery.supermarket"], ["assistant", "grocery.assistant"]] as const).map(([m, label]) => (
          <button key={m} aria-pressed={mode === m} className={`chip ${mode === m ? "chip-on" : ""}`} onClick={() => setMode(m)}>
            {t(locale, label)}
          </button>
        ))}
        <button className="chip" onClick={async () => { await navigator.clipboard?.writeText(supermarketText()); setCopied(true); }}>
          {copied ? t(locale, "shop.copied") : t(locale, "shop.copy")}
        </button>
        <button className="chip" onClick={() => {
          if (navigator.share) navigator.share({ title: "Tavola", text: supermarketText() }).catch(() => {});
          else navigator.clipboard?.writeText(supermarketText());
        }}>{t(locale, "shop.share")}</button>
      </div>

      {mode === "assistant" && (
        <div className="mt-4">
          <h2 className="font-display text-xl text-deepgreen">{t(locale, "grocery.byDish")}</h2>
          <div className="mt-3 space-y-3">
            {grocery.dishes.map((dish, idx) => (
              <details key={`${dish.day}-${dish.meal}-${dish.dish}-${idx}`} className="card p-4" open={idx === 0}>
                <summary className="cursor-pointer font-semibold text-deepgreen">
                  {t(locale, `day.${dish.day}` as DictKey)} · {t(locale, `meal.${dish.meal}` as DictKey)}
                  {" — "}{dishLabel(dish.dish)}
                  {dish.who.length > 0 && <span className="block text-xs font-normal text-ink/55">{dish.who.join(", ")}</span>}
                </summary>
                {dish.noIngredients ? (
                  <p className="mt-2 text-sm font-semibold text-clay">{t(locale, "grocery.noIngredients")}</p>
                ) : (
                  <ul className="mt-2 divide-y divide-sand/70">
                    {dish.ingredients.map((ing, j) => (
                      <li key={`${ing.key}-${j}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>
                          <span className="font-semibold">
                            {ing.label ?? (ing.ingredientId
                              ? ingredientById.get(ing.ingredientId)?.names[locale] ?? ing.ingredientId
                              : ing.key)}
                          </span>
                          <span className="block text-xs text-ink/55">
                            {ing.textual ? t(locale, "grocery.textual")
                              : `${t(locale, "shop.needed")} ${fmtQty(ing.needed ?? 0, ing.unit ?? "pc")}`
                                + (ing.fromHome > 0 ? ` · 🏠 ${fmtQty(ing.fromHome, ing.unit ?? "pc")}` : "")
                                + (ing.fromPicnic > 0 ? ` · 🧺 ${fmtQty(ing.fromPicnic, ing.unit ?? "pc")}` : "")
                                + (ing.fromSupermarket > 0 ? ` · 🛒 ${fmtQty(ing.fromSupermarket, ing.unit ?? "pc")}` : "")}
                          </span>
                        </span>
                        {statusChip(ing.status)}
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            ))}
          </div>
        </div>
      )}

      {mode === "supermarket" && (
        <div className="card mt-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold text-deepgreen">{t(locale, "shop.routeOrder")}</p>
            <span className="text-sm font-bold text-deepgreen">
              {t(locale, "grocery.progress", { done: grocery.summary.bought, total: superTotal })}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-sand" aria-hidden="true">
            <div className="h-full bg-olive transition-all"
              style={{ width: superTotal ? `${(grocery.summary.bought / superTotal) * 100}%` : "0%" }} />
          </div>
          {grocery.supermarket.length === 0 && (
            <p className="mt-4 font-semibold text-deepgreen">{t(locale, "grocery.emptySuper")}</p>
          )}
          {grocery.supermarket.map((group) => (
            <details key={group.department} className="mt-4" open>
              <summary className="cursor-pointer text-sm font-bold uppercase tracking-wide text-olive">
                {DEPARTMENTS.find((d) => d.id === group.department)?.names[locale]}
                {" "}({group.items.filter((i) => i.status === "supermarket").length})
              </summary>
              <ul className="mt-1 divide-y divide-sand/70">
                {group.items.map((item) => (
                  <li key={item.key} className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex min-h-[52px] flex-1 cursor-pointer items-center gap-3 py-2">
                      <input type="checkbox" className="h-7 w-7 shrink-0 accent-[#C0562F]"
                        checked={item.status === "bought"}
                        onChange={(e) => toggleBought(item.key, e.target.checked)} />
                      <span className={item.status === "bought" ? "line-through opacity-50" : ""}>
                        <span className="font-semibold">{itemLabel(item)}</span>
                        <span className="block text-xs text-ink/55">
                          {qtyText(item)}
                          {item.dishes.length > 0 && ` · ${t(locale, "grocery.forDish", {
                            dish: [...new Set(item.dishes.map((d) =>
                              `${t(locale, `day.${d.day}` as DictKey)} ${dishLabel(d.dish)}`))].join(", "),
                          })}`}
                        </span>
                      </span>
                    </label>
                    {item.status === "supermarket" && (
                      <button className="chip" onClick={() => markPicnicManual(item.key)}>
                        🧺 {t(locale, "grocery.markPicnic")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ))}
          <div className="mt-5 flex gap-2">
            <input className="input" placeholder={t(locale, "shop.addCustom")} value={customName}
              onChange={(e) => setCustomName(e.target.value)} aria-label={t(locale, "shop.addCustom")} />
            <button className="btn-ghost shrink-0" onClick={() => {
              if (!customName.trim()) return;
              update((s) => ({ ...s, customItems: [...s.customItems, { id: uid(), name: customName.trim(), qty: 1 }] }));
              setCustomName("");
            }}>{t(locale, "common.add")}</button>
          </div>
          {state.customItems.length > 0 && (
            <ul className="mt-3 divide-y divide-sand/70">
              {state.customItems.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2">
                  <span className="font-semibold">{c.name}</span>
                  <Stepper label={t(locale, "home.qty")} value={c.qty} min={0} max={20}
                    onChange={(v) => update((s) => ({ ...s, customItems: s.customItems.map((x) => x.id === c.id ? { ...x, qty: v } : x) }))} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {mode === "picnic" && (
        <>
          <p className="mt-4 rounded-2xl bg-parchment p-4 text-sm font-semibold text-deepgreen">
            {t(locale, "shop.realOnly")}
          </p>
          <PicnicCartPanel locale={locale} items={items} customItems={state.customItems}
            alreadyPicnic={new Set(grocery.items.filter((i) => i.status === "picnic").map((i) => i.key))}
            onAdded={(added) => update((s) => {
              const purchases = { ...s.purchases };
              for (const a of added) {
                purchases[a.key] = {
                  status: "picnic",
                  picnic: {
                    productId: a.productId, productName: a.productName,
                    packs: a.packs, priceCents: a.priceCents,
                    cartTotalCents: a.cartTotalCents,
                  },
                  updatedAt: new Date().toISOString(),
                };
              }
              return { ...s, purchases };
            })} />
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="card p-5">
              <h2 className="font-display text-xl text-deepgreen">{t(locale, "shop.knusprTitle")}</h2>
              <p className="mt-2 text-sm text-ink/75">{t(locale, "shop.knusprBody")}</p>
              <a className="btn-ghost mt-4 inline-block" href={SHOP_URLS.knuspr} target="_blank" rel="noreferrer">
                {t(locale, "shop.openShop", { shop: "Knuspr" })}
              </a>
            </div>
            <div className="card p-5">
              <h2 className="font-display text-xl text-deepgreen">{t(locale, "shop.reweTitle")}</h2>
              <p className="mt-2 text-sm text-ink/75">{t(locale, "shop.reweBody")}</p>
              <a className="btn-ghost mt-4 inline-block" href={SHOP_URLS.rewe} target="_blank" rel="noreferrer">
                {t(locale, "shop.openShop", { shop: "REWE" })}
              </a>
            </div>
          </div>
        </>
      )}
    </section>
  );
}


function CityPicker({ locale, city, onPick }: {
  locale: Locale; city: string; onPick: (city: City) => void;
}) {
  const [query, setQuery] = useState<string | null>(null); // null = not searching
  const [cities, setCities] = useState<City[] | null>(null);
  useEffect(() => {
    if (!query || query.trim().length < 2) return;
    const timer = setTimeout(() => {
      fetch(`/api/geocode?lang=${locale}&q=${encodeURIComponent(query.trim())}`)
        .then((r) => r.json())
        .then((data: { cities?: City[] }) => setCities(data.cities ?? []))
        .catch(() => setCities([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [query, locale]);
  return (
    <div>
      <input className="input" autoComplete="off" aria-label={t(locale, "account.weatherPlace")}
        placeholder={t(locale, "account.cityHint")} value={query ?? city}
        onFocus={(e) => e.target.select()}
        onChange={(e) => { setQuery(e.target.value); setCities(null); }} />
      {query !== null && cities && (
        <div className="mt-2 space-y-1">
          {cities.map((c) => (
            <button key={`${c.lat},${c.lon}`} type="button"
              className="block min-h-11 w-full rounded-2xl bg-parchment/70 px-3 text-left font-semibold ring-1 ring-sand"
              onClick={() => { onPick(c); setQuery(null); setCities(null); }}>
              {c.label}
            </button>
          ))}
          {!cities.length && <p className="text-sm text-ink/65">{t(locale, "account.cityNone")}</p>}
        </div>
      )}
    </div>
  );
}

type PicnicStatus = { configured: boolean; connected: boolean; reason?: string };
type PicnicLine = {
  key: string; label: string; packs: number; needsChoice: boolean; notFound: boolean;
  selectedProductId: string | null;
  candidates: {
    id: string; name: string; brand: string | null; unitQuantity: string;
    displayPriceCents: number; unitPrice: string | null; boughtBefore: boolean;
  }[];
};

const eur = (cents: number) => `€${(cents / 100).toFixed(2)}`;

function usePicnicStatus() {
  const [status, setStatus] = useState<PicnicStatus | null>(null);
  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/picnic");
      setStatus(await res.json() as PicnicStatus);
    } catch {
      setStatus({ configured: false, connected: false });
    }
  }, []);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/picnic")
      .then((res) => res.json() as Promise<PicnicStatus>)
      .then((data) => { if (!cancelled) setStatus(data); })
      .catch(() => { if (!cancelled) setStatus({ configured: false, connected: false }); });
    return () => { cancelled = true; };
  }, []);
  return { status, refresh };
}

function PicnicConnect({ locale }: { locale: Locale }) {
  const { status, refresh } = usePicnicStatus();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!status) return null;
  return (
    <div className="mt-8 rounded-3xl bg-parchment/70 p-5">
      <h2 className="font-display text-xl text-deepgreen">{t(locale, "picnic.title")}</h2>
      <p className="mt-2 text-sm text-ink/75">{t(locale, "picnic.body")}</p>
      {!status.configured ? (
        <p className="mt-3 text-sm font-semibold text-clay">{t(locale, "picnic.disabled")}</p>
      ) : status.connected ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="font-semibold text-olive">{t(locale, "picnic.connected")}</span>
          <button className="btn-ghost" disabled={busy} onClick={async () => {
            setBusy(true);
            await fetch("/api/picnic", { method: "DELETE" }).catch(() => null);
            setBusy(false);
            void refresh();
          }}>{t(locale, "picnic.disconnect")}</button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div>
            <label className="label" htmlFor="picnic-email">{t(locale, "picnic.email")}</label>
            <input id="picnic-email" className="input" type="email" autoComplete="username"
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="picnic-password">{t(locale, "picnic.password")}</label>
            <input id="picnic-password" className="input" type="password" autoComplete="current-password"
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {needsCode && (
            <div>
              <label className="label" htmlFor="picnic-code">{t(locale, "picnic.code")}</label>
              <input id="picnic-code" className="input" inputMode="numeric" autoComplete="one-time-code"
                value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
          )}
          <button className="btn-primary" disabled={busy || !email || !password} onClick={async () => {
            setBusy(true); setMessage("");
            try {
              const res = await fetch("/api/picnic", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "connect", email, password, code }),
              });
              const data = await res.json().catch(() => ({})) as { needsCode?: boolean; connected?: boolean };
              if (data.needsCode) { setNeedsCode(true); setMessage(t(locale, "picnic.needsCode")); }
              else if (res.ok && data.connected) { setPassword(""); setCode(""); void refresh(); }
              else setMessage(t(locale, "picnic.error"));
            } catch { setMessage(t(locale, "picnic.error")); }
            setBusy(false);
          }}>{t(locale, "picnic.connect")}</button>
          {message && <p role="status" className="text-sm font-semibold text-deepgreen">{message}</p>}
        </div>
      )}
    </div>
  );
}

function PicnicCartPanel({ locale, items, customItems, alreadyPicnic, onAdded }: {
  locale: Locale; items: ShoppingItem[];
  customItems: { id: string; name: string; qty: number }[];
  /** keys already recorded as Picnic/bought — never add them twice */
  alreadyPicnic?: Set<string>;
  onAdded?: (added: {
    key: string; productId: string; productName?: string; packs: number;
    priceCents?: number; cartTotalCents?: number | null;
  }[]) => void;
}) {
  const { status } = usePicnicStatus();
  const [busy, setBusy] = useState<"" | "preview" | "add">("");
  const [lines, setLines] = useState<PicnicLine[] | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  if (!status) return null;
  const payloadItems = [
    ...items.filter((i) => i.packs > 0 && !alreadyPicnic?.has(i.ingredientId)).map((i) => ({
      key: i.ingredientId,
      searchTermDe: ingredientById.get(i.ingredientId)?.names.de ?? i.ingredientId,
      label: ingredientById.get(i.ingredientId)?.names[locale] ?? i.ingredientId,
      packs: i.packs,
    })),
    ...customItems.filter((c) => c.qty > 0 && !alreadyPicnic?.has(`custom:${c.id}`)).map((c) => ({
      key: c.id, searchTermDe: c.name, label: c.name, packs: c.qty,
    })),
  ];
  return (
    <div className="card mt-4 p-5">
      <h2 className="font-display text-2xl text-deepgreen">{t(locale, "shop.picnicTitle")}</h2>
      {!status.configured ? (
        <p className="mt-2 text-sm font-semibold text-clay">{t(locale, "picnic.disabled")}</p>
      ) : !status.connected ? (
        <p className="mt-2 text-sm text-ink/75">{t(locale, "shop.picnicConnectFirst")}</p>
      ) : (
        <>
          <button className="btn-primary mt-4" disabled={busy !== "" || !payloadItems.length} onClick={async () => {
            setBusy("preview"); setMessage("");
            try {
              const res = await fetch("/api/picnic", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "preview", items: payloadItems }),
              });
              const data = await res.json().catch(() => ({})) as { lines?: PicnicLine[]; blocked?: boolean };
              if (res.ok && data.lines) {
                setLines(data.lines);
                setSelections(Object.fromEntries(
                  data.lines.filter((l) => l.selectedProductId).map((l) => [l.key, l.selectedProductId!])));
              } else {
                setMessage(t(locale, data.blocked ? "shop.picnicBlocked" : "shop.picnicFailed"));
              }
            } catch { setMessage(t(locale, "shop.picnicFailed")); }
            setBusy("");
          }}>
            {busy === "preview" ? t(locale, "shop.picnicSearching") : t(locale, "shop.picnicPrepare")}
          </button>
          {lines && (
            <div className="mt-5">
              <p className="text-sm font-semibold text-deepgreen">{t(locale, "shop.picnicChoose")}</p>
              <div className="mt-3 space-y-4">
                {lines.map((line) => (
                  <fieldset key={line.key} className="rounded-2xl bg-parchment/70 p-4">
                    <legend className="px-1 font-semibold">
                      {line.label} × {line.packs}
                      {line.needsChoice && !line.notFound && (
                        <span className="ml-2 rounded-full bg-amber-200 px-2 py-0.5 text-xs font-bold text-amber-900">
                          {t(locale, "shop.picnicNeedsChoice")}
                        </span>
                      )}
                    </legend>
                    {line.notFound ? (
                      <p className="text-sm font-semibold text-clay">{t(locale, "shop.picnicNotFound")}</p>
                    ) : (
                      <div className="space-y-2">
                        {line.candidates.map((candidate) => (
                          <label key={candidate.id} className="flex items-start gap-2 text-sm">
                            <input type="radio" name={`picnic-${line.key}`} className="mt-1 accent-[#C0562F]"
                              checked={selections[line.key] === candidate.id}
                              onChange={() => setSelections((prev) => ({ ...prev, [line.key]: candidate.id }))} />
                            <span>
                              <span className="font-semibold">{candidate.name}</span>
                              {candidate.brand ? ` · ${candidate.brand}` : ""} · {candidate.unitQuantity}
                              {" · "}{eur(candidate.displayPriceCents)}
                              {candidate.unitPrice ? ` (${candidate.unitPrice})` : ""}
                              {candidate.boughtBefore ? ` · ${t(locale, "shop.picnicBoughtBefore")}` : ""}
                            </span>
                          </label>
                        ))}
                        <label className="flex items-start gap-2 text-sm">
                          <input type="radio" name={`picnic-${line.key}`} className="mt-1 accent-[#C0562F]"
                            checked={!selections[line.key]}
                            onChange={() => setSelections((prev) => {
                              const next = { ...prev }; delete next[line.key]; return next;
                            })} />
                          <span>{t(locale, "shop.picnicSkip")}</span>
                        </label>
                      </div>
                    )}
                  </fieldset>
                ))}
              </div>
              <button className="btn-primary mt-5" disabled={busy !== ""} onClick={async () => {
                setBusy("add"); setMessage("");
                const chosen = lines
                  .filter((line) => selections[line.key])
                  .map((line) => ({ key: line.key, productId: selections[line.key], packs: line.packs }));
                try {
                  const res = await fetch("/api/picnic", {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "add", selections: chosen }),
                  });
                  const data = await res.json().catch(() => ({})) as {
                    added?: { key: string; productId: string; packs: number }[];
                    blocked?: boolean; cartTotalCents?: number | null;
                  };
                  if (data.added?.length) {
                    onAdded?.(data.added.map((a) => {
                      const line = lines.find((l) => l.key === a.key);
                      const candidate = line?.candidates.find((c) => c.id === a.productId);
                      return {
                        key: a.key.startsWith("custom:") || items.some((i) => i.ingredientId === a.key)
                          ? a.key : `custom:${a.key}`,
                        productId: a.productId, productName: candidate?.name,
                        packs: a.packs, priceCents: candidate?.displayPriceCents,
                        cartTotalCents: data.cartTotalCents ?? null,
                      };
                    }));
                  }
                  if (data.blocked) setMessage(t(locale, "shop.picnicBlocked"));
                  else if (res.ok) {
                    setMessage(t(locale, "shop.picnicDone", {
                      n: data.added?.length ?? 0,
                      total: data.cartTotalCents != null ? eur(data.cartTotalCents) : "—",
                    }));
                  } else setMessage(t(locale, "shop.picnicFailed"));
                } catch { setMessage(t(locale, "shop.picnicFailed")); }
                setBusy("");
              }}>
                {busy === "add" ? t(locale, "shop.picnicAdding") : t(locale, "shop.picnicAdd")}
              </button>
            </div>
          )}
        </>
      )}
      {message && <p role="status" className="mt-4 rounded-2xl bg-parchment p-4 text-sm font-semibold text-deepgreen">{message}</p>}
    </div>
  );
}


function AccountTab({ locale, state, update, authConfigured, onSignOut }: {
  locale: Locale; state: HouseholdState;
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
  authConfigured: boolean; onSignOut: () => void;
}) {
  return (
    <section className="card mt-5 max-w-xl p-6">
      <h1 className="font-display text-2xl text-deepgreen">{t(locale, "account.title")}</h1>
      <p className="mt-2 text-sm text-ink/65">
        {state.householdName} · {t(locale, "account.role")}: {state.role}
        {!authConfigured && ` · ${t(locale, "app.demoBadge")}`}
      </p>
      <h2 className="label mt-6">{t(locale, "account.language")}</h2>
      <LanguageSwitcher locale={locale} path="/app" variant="chips" />
      <h2 className="label mt-6">{t(locale, "account.weatherPlace")}</h2>
      <CityPicker locale={locale} city={state.settings.city ?? (state.settings.lat == null ? "München" : "")}
        onPick={(c) => update((s) => ({ ...s, settings: { ...s.settings, city: c.label, lat: c.lat, lon: c.lon } }))} />
      <PicnicConnect locale={locale} />
      <div className="mt-8 flex flex-col gap-3">
        <button className="btn-ghost" onClick={() => {
          const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob); a.download = "tavola-export.json"; a.click();
          URL.revokeObjectURL(a.href);
        }}>{t(locale, "account.export")}</button>
        <button className="btn-ghost" onClick={onSignOut}>{t(locale, "account.signOut")}</button>
        <button className="rounded-full border border-red-300 bg-red-50 px-5 py-2.5 font-semibold text-red-800"
          onClick={async () => {
            if (!window.confirm(t(locale, "account.deleteConfirm"))) return;
            if (authConfigured) await fetch("/api/account", { method: "DELETE" }).catch(() => {});
            localStorage.removeItem("tavola-state-v1");
            update(() => emptyState());
          }}>{t(locale, "account.delete")}</button>
      </div>
      <p className="mt-6 text-sm text-ink/60">{t(locale, "account.credits")}</p>
      <p className="mt-3 flex gap-4 text-sm font-semibold text-deepgreen">
        <Link href={`/${locale}/privacy`}>{t(locale, "footer.privacy")}</Link>
        <Link href={`/${locale}/terms`}>{t(locale, "footer.terms")}</Link>
      </p>
    </section>
  );
}
