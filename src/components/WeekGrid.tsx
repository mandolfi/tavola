"use client";
// CR28 — week as a grid: columns = days, rows = meals, one swimlane per
// person inside each meal. A shared dish is one card covering its
// eaters' lanes (same card, names listed). Cards move between days by
// drag (desktop) or tap-Move → tap-destination (mobile fallback).
import { Fragment, useState } from "react";
import {
  allRecipes, assignManualDish, manualDishWarnings, moveVariantSwap,
  presentPersons, recipeById, recipeInSourceMode, slotVariants, unpinVariant,
  type Locale, type MealType, type PlanSlot,
} from "@/lib/core";
import { emptyCustomRecipe } from "@/lib/custom-recipes";
import type { Recipe } from "@/lib/recipes";
import type { HouseholdState } from "@/lib/state";
import { t, type DictKey } from "@/lib/i18n";

const MEAL_ROWS: MealType[] = ["breakfast", "lunch", "dinner"];
const firstName = (name: string) =>
  (name || "—").replace(/\s*\(demo\)/i, "").split(" ")[0];

interface PendingMove { day: number; meal: MealType; personIds: string[]; dish: string }

export default function WeekGrid({ locale, state, slots, update, onSelect }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
  onSelect: (slot: PlanSlot) => void;
}) {
  const [pending, setPending] = useState<PendingMove | null>(null);
  const [undoSlots, setUndoSlots] = useState<PlanSlot[] | null>(null);
  const [message, setMessage] = useState("");
  const [pinning, setPinning] = useState<{ day: number; meal: MealType } | null>(null);

  const doMove = (move: PendingMove, toDay: number) => {
    const result = moveVariantSwap(
      slots, state.persons, state.fixedMeals,
      { day: move.day, meal: move.meal }, toDay, move.personIds,
    );
    setPending(null);
    if (result.error) {
      setMessage(t(locale, `week.moveError.${result.error}` as DictKey));
      return;
    }
    setUndoSlots(slots);
    update((s) => ({ ...s, accepted: false, slots: result.slots }));
    setMessage(t(locale, "week.moved"));
  };

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink/65">
          {pending
            ? t(locale, "week.movePick", { dish: pending.dish })
            : t(locale, "week.moveHint")}
        </p>
        {undoSlots && (
          <button className="chip" onClick={() => {
            update((s) => ({ ...s, accepted: false, slots: undoSlots }));
            setUndoSlots(null);
            setMessage("");
          }}>
            ↩ {t(locale, "week.undo")}
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="mt-2 rounded-2xl bg-parchment px-4 py-2 text-sm font-bold text-deepgreen">
          {message}
        </p>
      )}
      <div className="mt-3 overflow-x-auto pb-2">
        <div className="grid min-w-[1540px] grid-cols-[7rem_repeat(7,minmax(200px,1fr))] gap-2">
          <span />
          {[0, 1, 2, 3, 4, 5, 6].map((day) => (
            <h2 key={day} className="font-display text-lg text-deepgreen">
              {t(locale, `day.${day}` as DictKey)}
            </h2>
          ))}
          {MEAL_ROWS.map((meal) => (
            <Fragment key={meal}>
              <div
                className="flex items-start pt-3 text-xs font-bold uppercase tracking-wide text-olive">
                {t(locale, `meal.${meal}` as DictKey)}
              </div>
              {[0, 1, 2, 3, 4, 5, 6].map((day) => {
                const slot = slots.find((x) => x.day === day && x.meal === meal);
                const fixed = state.fixedMeals.find((f) => f.id === slot?.fixedMealId);
                const variants = slot ? slotVariants(slot, state.persons) : [];
                const present = presentPersons(state.persons, day, meal);
                const isTarget = pending && pending.meal === meal && pending.day !== day;
                return (
                  <div key={`${meal}-${day}`}
                    data-testid={`grid-cell-${meal}-${day}`}
                    className={`min-h-28 rounded-2xl p-2 ring-1 transition ${
                      isTarget ? "bg-olive/10 ring-olive" : "bg-white/70 ring-sand"}`}
                    onDragOver={(e) => { if (pending?.meal === meal) e.preventDefault(); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (pending) doMove(pending, day);
                    }}
                    onClick={() => { if (isTarget && pending) doMove(pending, day); }}>
                    {slot?.fixedBreakfast ? (
                      <div className="space-y-1">
                        {present.map((p) => (
                          <div key={p.id} className="rounded-xl bg-parchment/80 px-2 py-1.5 text-xs">
                            <span className="font-bold text-deepgreen">{firstName(p.name)}: </span>
                            {t(locale, `breakfast.${p.breakfast?.preset ?? "milkCereals"}` as DictKey)}
                            <span className="ml-1 font-bold text-olive">📌</span>
                          </div>
                        ))}
                      </div>
                    ) : fixed ? (
                      <div className="rounded-xl bg-parchment px-2 py-2 text-sm font-semibold">
                        {t(locale, `fixed.${fixed.preset}` as DictKey)}
                        <span className="ml-1 text-xs font-bold text-olive">
                          📌 {t(locale, "fixed.badge")}
                        </span>
                        <span className="block text-xs text-ink/55">
                          {present.map((p) => firstName(p.name)).join(" + ")}
                        </span>
                      </div>
                    ) : !slot || slot.skipped || !variants.length ? (
                      <div className="px-2 py-2 text-sm text-ink/50">{t(locale, "meal.out")}</div>
                    ) : (
                      <div className="space-y-1.5">
                        {variants.map((variant) => {
                          const recipe = recipeById(variant.recipeId);
                          const eaters = variant.personIds
                            .map((id) => firstName(state.persons.find((p) => p.id === id)?.name ?? "—"))
                            .join(" + ");
                          const movable = meal !== "breakfast" && !variant.leftover;
                          return (
                            <article key={variant.personIds.join("-")}
                              draggable={movable}
                              onDragStart={() => movable && setPending({
                                day, meal, personIds: variant.personIds,
                                dish: recipe?.names[locale] ?? "",
                              })}
                              className={`rounded-xl px-2 py-2 ring-1 ${
                                variant.leftover
                                  ? "bg-olive/10 ring-olive/40"
                                  : "bg-parchment/80 ring-sand"}`}>
                              <button className="block w-full text-left"
                                onClick={(e) => { e.stopPropagation(); onSelect(slot); }}>
                                <span className="block text-[11px] font-bold uppercase tracking-wide text-deepgreen">
                                  {eaters}
                                </span>
                                <span className="block text-sm font-semibold leading-snug">
                                  {recipe?.names[locale] ?? "—"}
                                </span>
                                <span className="mt-0.5 flex flex-wrap gap-1 text-[10px] font-bold">
                                  {recipe?.source === "custom" && (
                                    <span className="rounded-full bg-terracotta/15 px-1.5 py-0.5 text-terracotta">
                                      {t(locale, "recipes.sourceCustom")}
                                    </span>
                                  )}
                                  {recipe?.source === "themealdb" && (
                                    <span className="rounded-full bg-olive/15 px-1.5 py-0.5 text-olive">
                                      TheMealDB
                                    </span>
                                  )}
                                  {variant.leftover && (
                                    <span className="rounded-full bg-olive/20 px-1.5 py-0.5 text-deepgreen">
                                      ♻️ {variant.leftoverFrom
                                        ? t(locale, "meal.leftoverFrom", {
                                            day: t(locale, `day.${variant.leftoverFrom.day}` as DictKey),
                                            meal: t(locale, `meal.${variant.leftoverFrom.meal}` as DictKey),
                                          })
                                        : t(locale, "meal.leftover")}
                                    </span>
                                  )}
                                  {variant.manual && (
                                    <span className="rounded-full bg-terracotta px-1.5 py-0.5 text-white">
                                      {t(locale, "pin.manual")}
                                    </span>
                                  )}
                                  {recipe?.customMeta?.noIngredients && (
                                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-900">
                                      ⚠️ {t(locale, "recipes.filterWithoutIng")}
                                    </span>
                                  )}
                                </span>
                              </button>
                              {variant.manual && (
                                <button className="chip mt-1.5 mr-1 !px-2.5 !py-1 !text-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setUndoSlots(slots);
                                    update((st) => ({
                                      ...st, accepted: false,
                                      slots: unpinVariant(slots, day, meal, variant.personIds),
                                    }));
                                  }}>
                                  {t(locale, "pin.unpin")}
                                </button>
                              )}
                              {meal !== "breakfast" && (
                                <button className="chip mt-1.5 !px-2.5 !py-1 !text-xs"
                                  aria-pressed={pending?.day === day
                                    && pending.personIds.join("-") === variant.personIds.join("-")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (variant.leftover) {
                                      setMessage(t(locale, "week.moveError.leftover"));
                                      return;
                                    }
                                    setPending({
                                      day, meal, personIds: variant.personIds,
                                      dish: recipe?.names[locale] ?? "",
                                    });
                                  }}>
                                  ⇄ {t(locale, "week.move")}
                                </button>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                    {meal !== "breakfast" && !fixed && (
                      <button className="chip mt-1.5 !px-2.5 !py-1 !text-xs"
                        onClick={(e) => { e.stopPropagation(); setPinning({ day, meal }); }}>
                        {t(locale, "pin.add")}
                      </button>
                    )}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
      {pinning && (
        <PinDishDialog locale={locale} state={state} slots={slots}
          day={pinning.day} meal={pinning.meal}
          onCancel={() => setPinning(null)}
          onDone={(nextSlots, newRecipe) => {
            setUndoSlots(slots);
            update((st) => ({
              ...st, accepted: false, slots: nextSlots,
              customRecipes: newRecipe
                ? [...st.customRecipes, newRecipe] : st.customRecipes,
            }));
            setPinning(null);
            setMessage(t(locale, "pin.done"));
          }} />
      )}
    </div>
  );
}

function PinDishDialog({ locale, state, slots, day, meal, onCancel, onDone }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  day: number; meal: MealType; onCancel: () => void;
  onDone: (slots: PlanSlot[], newRecipe: ReturnType<typeof emptyCustomRecipe> | null) => void;
}) {
  const present = presentPersons(state.persons, day, meal);
  const [query, setQuery] = useState("");
  const [freeText, setFreeText] = useState("");
  const [selected, setSelected] = useState<Recipe | null>(null);
  const [eaterIds, setEaterIds] = useState<string[]>(present.map((p) => p.id));
  const mode = state.settings.recipeSource ?? "both";
  const results = query.trim()
    ? allRecipes()
        .filter((r) => recipeInSourceMode(r, mode)
          && r.mealTypes.includes(meal)
          && Object.values(r.names).some((n) =>
            n.toLowerCase().includes(query.trim().toLowerCase())))
        .slice(0, 10)
    : [];
  const eaters = state.persons.filter((p) => eaterIds.includes(p.id));
  const warnings = selected
    ? manualDishWarnings(selected, eaters, slots, state.persons) : [];
  const confirm = () => {
    if (selected) {
      onDone(assignManualDish(slots, state.persons, day, meal, selected.id, eaterIds), null);
    } else if (freeText.trim()) {
      const recipe = {
        ...emptyCustomRecipe(`custom-${Math.random().toString(36).slice(2, 10)}`),
        name: freeText.trim(),
      };
      onDone(assignManualDish(slots, state.persons, day, meal, recipe.id, eaterIds), recipe);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-ink/50 sm:items-center sm:justify-center"
      role="dialog" aria-modal="true" aria-label={t(locale, "pin.title")}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-cream p-6 sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl text-deepgreen">
            {t(locale, "pin.title")} · {t(locale, `day.${day}` as DictKey)}{" "}
            {t(locale, `meal.${meal}` as DictKey)}
          </h2>
          <button onClick={onCancel} className="btn-ghost !px-3 !py-1"
            aria-label={t(locale, "recipes.cancel")}>✕</button>
        </div>
        <input className="input mt-4" placeholder={`🔎 ${t(locale, "pin.search")}`}
          aria-label={t(locale, "pin.search")} value={query}
          onChange={(e) => { setQuery(e.target.value); setSelected(null); }} />
        <div className="mt-2 space-y-2">
          {results.map((r) => (
            <button key={r.id} aria-pressed={selected?.id === r.id}
              className={`flex w-full items-center justify-between gap-2 rounded-2xl p-3 text-left ring-1 ${
                selected?.id === r.id ? "bg-olive/15 ring-olive" : "bg-parchment/70 ring-sand"}`}
              onClick={() => { setSelected(r); setFreeText(""); }}>
              <span className="font-semibold">{r.names[locale]}</span>
              <span className="text-xs font-bold text-olive">
                {r.source === "custom" ? t(locale, "recipes.sourceCustom")
                  : r.source === "themealdb" ? "TheMealDB" : ""}
              </span>
            </button>
          ))}
        </div>
        <label className="label mt-4" htmlFor="pin-free">{t(locale, "pin.freeText")}</label>
        <input id="pin-free" className="input" value={freeText}
          onChange={(e) => { setFreeText(e.target.value); setSelected(null); }} />
        <span className="label mt-4">{t(locale, "pin.forWhom")}</span>
        <div className="flex flex-wrap gap-2">
          <button aria-pressed={eaterIds.length === present.length}
            className={`chip ${eaterIds.length === present.length ? "chip-on" : ""}`}
            onClick={() => setEaterIds(present.map((p) => p.id))}>
            {t(locale, "pin.all")}
          </button>
          {present.map((p) => {
            const on = eaterIds.includes(p.id);
            return (
              <button key={p.id} aria-pressed={on}
                className={`chip ${on ? "chip-on" : ""}`}
                onClick={() => setEaterIds(on
                  ? eaterIds.filter((id) => id !== p.id)
                  : [...eaterIds, p.id])}>
                {firstName(p.name)}
              </button>
            );
          })}
        </div>
        {warnings.length > 0 && (
          <p role="alert" className="mt-4 rounded-2xl bg-amber-100 px-4 py-3 text-sm font-bold text-amber-900">
            {t(locale, "pin.warning", {
              rules: warnings.map((w) => t(locale, `pin.warn.${w}` as DictKey)).join(", "),
            })}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <button className="btn-primary !px-5 !py-2.5"
            disabled={(!selected && !freeText.trim()) || !eaterIds.length}
            onClick={confirm}>
            {warnings.length ? t(locale, "pin.confirmAnyway") : t(locale, "pin.confirm")}
          </button>
          <button className="btn-ghost" onClick={onCancel}>
            {t(locale, "recipes.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
