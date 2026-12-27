"use client";
// CR28 + CR30 — week view.
// Mobile (<lg): one day at a time. Sticky day pills + day title always
// visible, a 7x3 mini-map for orientation/jumping, swipe between days,
// compact cards, "Move to…" sheet. No free 2D scrolling: you always
// know which day and which meal you are looking at.
// Desktop: full grid, sticky day headers and meal labels, drag cards.
import { Fragment, useEffect, useRef, useState } from "react";
import {
  allRecipes, assignManualDish, manualDishWarnings, moveVariantSwap,
  presentPersons, recipeById, recipeInSourceMode, slotVariants, unpinVariant,
  type Locale, type MealType, type PlanSlot,
} from "@/lib/core";
import {
  WEEK_MEALS, cellState, clampDay, dayHasFixed, dayPreparations,
  moveTargetDays, swipeDay, todayIndex, type CellState,
} from "@/lib/week-nav";
import { emptyCustomRecipe } from "@/lib/custom-recipes";
import type { Recipe } from "@/lib/recipes";
import type { HouseholdState } from "@/lib/state";
import { t, type DictKey } from "@/lib/i18n";

const MEAL_ICON: Record<string, string> = {
  breakfast: "☕", lunch: "🍽️", dinner: "🌙",
};
const STATE_STYLE: Record<CellState, string> = {
  cook: "bg-deepgreen text-white",
  leftover: "bg-olive/25 text-deepgreen",
  fixed: "bg-terracotta text-white",
  empty: "bg-white/60 text-ink/35 ring-1 ring-sand",
};
const STATE_SYMBOL: Record<CellState, string> = {
  cook: "●", leftover: "♻️", fixed: "📌", empty: "·",
};
const firstName = (name: string) =>
  (name || "—").replace(/\s*\(demo\)/i, "").split(" ")[0];

interface PendingMove { day: number; meal: MealType; personIds: string[]; dish: string }

export default function WeekGrid({ locale, state, slots, update, onSelect }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
  onSelect: (slot: PlanSlot) => void;
}) {
  const today = todayIndex();
  const [selectedDay, setSelectedDay] = useState(today);
  const [selectedMeal, setSelectedMeal] = useState<MealType | null>(null);
  const [pending, setPending] = useState<PendingMove | null>(null);
  const [moveSheet, setMoveSheet] = useState<PendingMove | null>(null);
  const [dragOver, setDragOver] = useState<{ day: number; meal: MealType } | null>(null);
  const [undoSlots, setUndoSlots] = useState<PlanSlot[] | null>(null);
  const [message, setMessage] = useState("");
  const [pinning, setPinning] = useState<{ day: number; meal: MealType } | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  // Render only one layout (mobile day view OR desktop grid) so cards,
  // buttons and test ids are never duplicated in the DOM.
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setIsDesktop(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const doMove = (move: PendingMove, toDay: number) => {
    const result = moveVariantSwap(
      slots, state.persons, state.fixedMeals,
      { day: move.day, meal: move.meal }, toDay, move.personIds,
    );
    setPending(null);
    setMoveSheet(null);
    setDragOver(null);
    if (result.error) {
      setMessage(t(locale, `week.moveError.${result.error}` as DictKey));
      return;
    }
    setUndoSlots(slots);
    update((s) => ({ ...s, accepted: false, slots: result.slots }));
    setSelectedDay(toDay);
    setMessage(t(locale, "week.moved"));
  };

  const jumpTo = (day: number, meal: MealType) => {
    setSelectedDay(day);
    setSelectedMeal(meal);
    requestAnimationFrame(() => {
      document.getElementById(`week-meal-${meal}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const slotAt = (day: number, meal: MealType) =>
    slots.find((x) => x.day === day && x.meal === meal);

  // CR31 — swap preview: what is under the finger/cursor, is it valid,
  // and if not, why. moveVariantSwap is pure, so it doubles as validator.
  const moveErrorFor = (move: PendingMove, toDay: number, toMeal: MealType) => {
    if (toMeal !== move.meal) return "wrongMeal";
    if (toDay === move.day) return "sameDay";
    return moveVariantSwap(
      slots, state.persons, state.fixedMeals,
      { day: move.day, meal: move.meal }, toDay, move.personIds,
    ).error ?? null;
  };
  const targetNames = (day: number, meal: MealType) => {
    const target = slotAt(day, meal);
    if (target?.fixedMealId) return `📌 ${t(locale, "week.state.fixed")}`;
    const vs = target ? slotVariants(target, state.persons) : [];
    return vs.length
      ? vs.map((v) => recipeById(v.recipeId)?.names[locale] ?? "—").join(" · ")
      : t(locale, "meal.out");
  };
  const swapPreview = (move: PendingMove, toDay: number, toMeal: MealType) =>
    `${move.dish} ⇄ ${targetNames(toDay, toMeal)} · ` +
    `${t(locale, `dayShort.${move.day}` as DictKey)} ${t(locale, `meal.${move.meal}` as DictKey)} ↔ ` +
    `${t(locale, `dayShort.${toDay}` as DictKey)} ${t(locale, `meal.${toMeal}` as DictKey)}`;

  // One meal cell: shared by the mobile day view and the desktop grid.
  const renderCell = (day: number, meal: MealType) => {
    const slot = slotAt(day, meal);
    const fixed = state.fixedMeals.find((f) => f.id === slot?.fixedMealId);
    const variants = slot ? slotVariants(slot, state.persons) : [];
    const present = presentPersons(state.persons, day, meal);
    const isTarget = pending && pending.meal === meal && pending.day !== day;
    const isDragOver = dragOver?.day === day && dragOver.meal === meal;
    const dragError = pending && isDragOver
      ? moveErrorFor(pending, day, meal) : null;
    return (
      <div key={`${meal}-${day}`}
        data-testid={`grid-cell-${meal}-${day}`}
        data-dragover={isDragOver ? (dragError ? "invalid" : "valid") : undefined}
        className={`rounded-2xl p-2 transition ${
          isDragOver
            ? dragError
              ? "bg-red-100 ring-4 ring-red-500"
              : "bg-olive/25 ring-4 ring-terracotta"
            : isTarget
              ? "bg-olive/10 ring-2 ring-olive"
              : "bg-white/70 ring-1 ring-sand"}`}
        onDragOver={(e) => {
          if (!pending) return;
          e.preventDefault();
          if (!isDragOver) setDragOver({ day, meal });
        }}
        onDragLeave={() => { if (isDragOver) setDragOver(null); }}
        onDrop={(e) => {
          e.preventDefault();
          if (!pending) return;
          const err = moveErrorFor(pending, day, meal);
          if (err) {
            setMessage(t(locale, `week.moveError.${err}` as DictKey));
            setPending(null);
            setDragOver(null);
            return;
          }
          doMove(pending, day);
        }}
        onClick={() => { if (isTarget && pending) doMove(pending, day); }}>
        {slot?.fixedBreakfast ? (
          <div className="space-y-1">
            {present.map((p) => (
              <div key={p.id} className="rounded-xl bg-parchment/80 px-2.5 py-2 text-sm">
                <span className="font-bold text-deepgreen">{firstName(p.name)}: </span>
                {t(locale, `breakfast.${p.breakfast?.preset ?? "milkCereals"}` as DictKey)}
                <span className="ml-1 font-bold text-olive">📌</span>
              </div>
            ))}
          </div>
        ) : fixed ? (
          <div className="rounded-xl bg-parchment px-2.5 py-2.5">
            <span className="font-semibold">
              {t(locale, `fixed.${fixed.preset}` as DictKey)}
            </span>
            <span className="ml-1.5 text-xs font-bold text-olive">
              📌 {t(locale, "fixed.badge")}
            </span>
            <span className="block text-xs text-ink/55">
              {present.map((p) => firstName(p.name)).join(" + ")}
            </span>
          </div>
        ) : !slot || slot.skipped || !variants.length ? (
          <div className="px-2.5 py-2.5 text-sm text-ink/50">{t(locale, "meal.out")}</div>
        ) : (
          <div className="space-y-1.5">
            {variants.map((variant) => {
              const recipe = recipeById(variant.recipeId);
              const eaters = variant.personIds
                .map((id) => firstName(state.persons.find((p) => p.id === id)?.name ?? "—"))
                .join(" + ");
              const movable = meal !== "breakfast" && !variant.leftover;
              const move: PendingMove = {
                day, meal, personIds: variant.personIds,
                dish: recipe?.names[locale] ?? "",
              };
              return (
                <article key={variant.personIds.join("-")}
                  draggable={movable}
                  onDragStart={() => movable && setPending(move)}
                  onDragEnd={() => { setPending(null); setDragOver(null); }}
                  className={`rounded-xl px-2.5 py-2 ring-1 ${
                    pending?.day === day && pending.meal === meal
                      && pending.personIds.join("-") === variant.personIds.join("-")
                      ? "bg-parchment/40 opacity-50 ring-2 ring-dashed ring-terracotta"
                      : variant.leftover
                        ? "bg-olive/10 ring-olive/40"
                        : "bg-parchment/80 ring-sand"}`}>
                  <button className="block min-h-11 w-full text-left"
                    onClick={(e) => { e.stopPropagation(); onSelect(slot); }}>
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-deepgreen">
                      {eaters}
                    </span>
                    <span className="block font-semibold leading-snug">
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
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {meal !== "breakfast" && (
                      <button className="chip min-h-11 px-3 text-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (variant.leftover) {
                            setMessage(t(locale, "week.moveError.leftover"));
                            return;
                          }
                          setMoveSheet(move);
                        }}>
                        ⇄ {t(locale, "week.moveTo")}
                      </button>
                    )}
                    {variant.manual && (
                      <button className="chip min-h-11 px-3 text-sm"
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
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {meal !== "breakfast" && !fixed && (
          <button className="chip mt-1.5 min-h-11 px-3 text-sm"
            onClick={(e) => { e.stopPropagation(); setPinning({ day, meal }); }}>
            {t(locale, "pin.add")}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink/65">
          {pending
            ? t(locale, "week.movePick", { dish: pending.dish })
            : <><span className="lg:hidden">{t(locale, "week.swipeHint")}</span>
                <span className="hidden lg:inline">{t(locale, "week.moveHint")}</span></>}
        </p>
        {undoSlots && (
          <button className="chip min-h-11 px-3" onClick={() => {
            update((s) => ({ ...s, accepted: false, slots: undoSlots }));
            setUndoSlots(null);
            setMessage("");
          }}>
            ↩ {t(locale, "week.undo")}
          </button>
        )}
      </div>
      {pending && dragOver && (
        <p role="status" data-testid="swap-preview"
          className={`mt-2 rounded-2xl px-4 py-2.5 text-sm font-bold ${
            moveErrorFor(pending, dragOver.day, dragOver.meal)
              ? "bg-red-100 text-red-900"
              : "bg-olive/20 text-deepgreen"}`}>
          {swapPreview(pending, dragOver.day, dragOver.meal)}
          {moveErrorFor(pending, dragOver.day, dragOver.meal) && (
            <span className="block font-semibold">
              {t(locale, `week.moveError.${moveErrorFor(pending, dragOver.day, dragOver.meal)}` as DictKey)}
            </span>
          )}
        </p>
      )}
      {message && (
        <p role="status" className="mt-2 rounded-2xl bg-parchment px-4 py-2.5 text-sm font-bold text-deepgreen">
          {message}
        </p>
      )}

      {/* ---------- Mobile: one day at a time ---------- */}
      {!isDesktop && (<div>
        {/* Mini-map: the whole week in one glance, tap to jump. */}
        <div className="mt-3 rounded-3xl bg-white/70 p-2.5 ring-1 ring-sand"
          aria-label={t(locale, "week.minimap")}>
          <div className="grid grid-cols-[2.2rem_repeat(7,1fr)] items-center gap-1">
            <span />
            {[0, 1, 2, 3, 4, 5, 6].map((day) => (
              <span key={day}
                className={`text-center text-[11px] font-bold ${
                  day === selectedDay ? "text-terracotta" : "text-ink/55"}`}>
                {t(locale, `dayShort.${day}` as DictKey)}
                {day === today && <span className="block text-[8px] leading-none">●</span>}
              </span>
            ))}
            {WEEK_MEALS.map((meal) => (
              <Fragment key={meal}>
                <span className="text-center text-sm" aria-hidden="true">
                  {MEAL_ICON[meal]}
                </span>
                {[0, 1, 2, 3, 4, 5, 6].map((day) => {
                  const st = cellState(slotAt(day, meal));
                  return (
                    <button key={day}
                      data-testid={`minimap-${meal}-${day}`}
                      aria-label={`${t(locale, `day.${day}` as DictKey)} ${t(locale, `meal.${meal}` as DictKey)}: ${t(locale, `week.state.${st}` as DictKey)}`}
                      aria-pressed={day === selectedDay && meal === selectedMeal}
                      className={`flex min-h-11 items-center justify-center rounded-lg text-xs font-bold ${STATE_STYLE[st]} ${
                        day === selectedDay ? "ring-2 ring-terracotta ring-offset-1" : ""}`}
                      onClick={() => jumpTo(day, meal)}>
                      {STATE_SYMBOL[st]}
                    </button>
                  );
                })}
              </Fragment>
            ))}
          </div>
        </div>

        {/* Sticky orientation bar: day pills + current day, always visible. */}
        <div className="sticky top-0 z-30 -mx-1 mt-3 bg-cream/95 px-1 pb-2 pt-1 backdrop-blur">
          <div className="grid grid-cols-7 gap-1" role="tablist"
            aria-label={t(locale, "week.minimap")}>
            {[0, 1, 2, 3, 4, 5, 6].map((day) => {
              const prep = dayPreparations(slots, day);
              const on = day === selectedDay;
              return (
                <button key={day} role="tab" aria-selected={on}
                  data-testid={`day-pill-${day}`}
                  className={`flex min-h-[52px] flex-col items-center justify-center rounded-2xl px-0.5 py-1 ring-1 transition ${
                    on
                      ? "bg-deepgreen text-white ring-deepgreen"
                      : "bg-white/70 text-deepgreen ring-sand"}`}
                  onClick={() => { setSelectedDay(day); setSelectedMeal(null); }}>
                  <span className="text-sm font-bold leading-tight">
                    {t(locale, `dayShort.${day}` as DictKey)}
                  </span>
                  <span className={`text-[10px] font-semibold leading-tight ${on ? "text-white/85" : "text-ink/55"}`}>
                    {day === today
                      ? t(locale, "week.today")
                      : prep > 0
                        ? `🍳 ${prep}`
                        : dayHasFixed(slots, day) ? "📌" : "·"}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <button className="chip min-h-11 px-3" disabled={selectedDay === 0}
              aria-label={t(locale, "week.prevDay")}
              onClick={() => setSelectedDay(clampDay(selectedDay - 1))}>
              ← {selectedDay > 0 ? t(locale, `dayShort.${selectedDay - 1}` as DictKey) : ""}
            </button>
            <h2 className="text-center font-display text-xl text-deepgreen">
              {t(locale, `day.${selectedDay}` as DictKey)}
              {selectedDay === today && (
                <span className="ml-1.5 align-middle text-xs font-bold uppercase text-terracotta">
                  {t(locale, "week.today")}
                </span>
              )}
              <span className="block font-body text-xs font-semibold text-ink/55">
                {t(locale, "week.dayPrep", { n: dayPreparations(slots, selectedDay) })}
                {dayHasFixed(slots, selectedDay) ? " · 📌" : ""}
              </span>
            </h2>
            <button className="chip min-h-11 px-3" disabled={selectedDay === 6}
              aria-label={t(locale, "week.nextDay")}
              onClick={() => setSelectedDay(clampDay(selectedDay + 1))}>
              {selectedDay < 6 ? t(locale, `dayShort.${selectedDay + 1}` as DictKey) : ""} →
            </button>
          </div>
        </div>

        {/* The selected day, vertical only. Swipe sideways to change day. */}
        <div key={selectedDay} className="pop-in space-y-4 pb-2"
          onTouchStart={(e) => {
            const t0 = e.touches[0];
            touchStart.current = { x: t0.clientX, y: t0.clientY };
          }}
          onTouchEnd={(e) => {
            const start = touchStart.current;
            touchStart.current = null;
            if (!start) return;
            const t0 = e.changedTouches[0];
            const next = swipeDay(
              selectedDay, t0.clientX - start.x, t0.clientY - start.y);
            if (next !== selectedDay) {
              setSelectedDay(next);
              setSelectedMeal(null);
            }
          }}>
          {WEEK_MEALS.map((meal) => (
            <section key={meal} id={`week-meal-${meal}`}
              aria-label={`${t(locale, `day.${selectedDay}` as DictKey)} ${t(locale, `meal.${meal}` as DictKey)}`}
              className={`rounded-3xl p-2 ring-1 transition ${
                selectedMeal === meal
                  ? "bg-white/80 ring-2 ring-terracotta"
                  : "bg-transparent ring-transparent"}`}>
              <h3 className="flex items-baseline gap-2 px-1 pb-1.5">
                <span aria-hidden="true">{MEAL_ICON[meal]}</span>
                <span className="font-display text-lg text-deepgreen">
                  {t(locale, `meal.${meal}` as DictKey)}
                </span>
                <span className="text-xs font-bold uppercase tracking-wide text-ink/45">
                  {t(locale, `day.${selectedDay}` as DictKey)} ·{" "}
                  {t(locale, `week.state.${cellState(slotAt(selectedDay, meal))}` as DictKey)}
                </span>
              </h3>
              {renderCell(selectedDay, meal)}
            </section>
          ))}
        </div>
      </div>

      )}
      {/* ---------- Desktop: full grid, sticky headers ---------- */}
      {isDesktop && (
      <div className="mt-3 max-h-[82vh] overflow-auto pb-2">
        <div className="grid min-w-[1060px] grid-cols-[6rem_repeat(7,minmax(132px,1fr))] gap-2">
          <span className="sticky left-0 top-0 z-20 bg-cream" />
          {[0, 1, 2, 3, 4, 5, 6].map((day) => (
            <h2 key={day}
              className="sticky top-0 z-10 bg-cream pb-1 font-display text-lg text-deepgreen">
              {t(locale, `day.${day}` as DictKey)}
              {day === today && (
                <span className="ml-1.5 text-xs font-bold uppercase text-terracotta">
                  {t(locale, "week.today")}
                </span>
              )}
              <span className="block font-body text-xs font-semibold text-ink/55">
                {t(locale, "week.dayPrep", { n: dayPreparations(slots, day) })}
              </span>
            </h2>
          ))}
          {WEEK_MEALS.map((meal) => (
            <Fragment key={meal}>
              <div className="sticky left-0 z-10 flex items-start bg-cream pt-3 text-xs font-bold uppercase tracking-wide text-olive">
                {MEAL_ICON[meal]} {t(locale, `meal.${meal}` as DictKey)}
              </div>
              {[0, 1, 2, 3, 4, 5, 6].map((day) => renderCell(day, meal))}
            </Fragment>
          ))}
        </div>
      </div>

      )}
      {/* Move-to sheet: pick the destination day, see what swaps back. */}
      {moveSheet && (
        <div className="fixed inset-0 z-50 flex items-end bg-ink/50 sm:items-center sm:justify-center"
          role="dialog" aria-modal="true"
          aria-label={t(locale, "week.moveToTitle", { dish: moveSheet.dish })}>
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-cream p-5 sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-xl text-deepgreen">
                {t(locale, "week.moveToTitle", { dish: moveSheet.dish })}
              </h2>
              <button onClick={() => setMoveSheet(null)} className="btn-ghost min-h-11 !px-3"
                aria-label={t(locale, "recipes.cancel")}>✕</button>
            </div>
            <p className="mt-1 text-sm text-ink/65">
              {t(locale, `day.${moveSheet.day}` as DictKey)} ·{" "}
              {t(locale, `meal.${moveSheet.meal}` as DictKey)} ⇄
            </p>
            <div className="mt-3 space-y-2">
              {moveTargetDays(moveSheet.day).map((day) => {
                const err = moveErrorFor(moveSheet, day, moveSheet.meal);
                return (
                  <button key={day} disabled={Boolean(err)}
                    data-testid={`move-target-${day}`}
                    className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl p-3 text-left ring-1 transition ${
                      err
                        ? "cursor-not-allowed bg-red-50 ring-2 ring-red-400"
                        : "bg-parchment/70 ring-sand hover:bg-olive/15 hover:ring-2 hover:ring-terracotta"}`}
                    onClick={() => doMove(moveSheet, day)}>
                    <span className="font-bold text-deepgreen">
                      {t(locale, `day.${day}` as DictKey)}
                      {day === today && (
                        <span className="ml-1.5 text-xs font-bold uppercase text-terracotta">
                          {t(locale, "week.today")}
                        </span>
                      )}
                      <span className="block text-sm font-semibold text-ink/70">
                        {swapPreview(moveSheet, day, moveSheet.meal)}
                      </span>
                      {err && (
                        <span className="block text-sm font-bold text-red-800">
                          {t(locale, `week.moveError.${err}` as DictKey)}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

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
