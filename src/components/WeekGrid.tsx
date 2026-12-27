"use client";
// CR28 + CR33 — week grid, days x meals, on every screen.
// Marco rejected the one-day-at-a-time mobile view: you cannot move
// cards between days you cannot see. Mobile columns are ~74vw with
// snap scrolling (next day peeks in), sticky day headers and meal
// labels, meal+day repeated inside every cell, compact cards.
// Move: drag (desktop mouse, touch press-and-hold) onto the
// destination cell — thick-border highlight + swap preview.
// CR39: no "Move" button on cards (Marco: useless, eats space);
// instead a small centred lock button at the card bottom toggles
// the pin (locked dish survives regeneration, "your choice" badge).
//
// CR36 — drag flicker fix. Root causes: dragleave fires crossing every
// child inside a cell and dragover re-set the target, so highlight and
// preview banner toggled dozens of times per drag; the banner appearing
// in flow also shifted the grid under the cursor, feeding the loop.
// Now: target state changes only on a real cell change (ref guard +
// identity bail-out), dragover only preventDefaults, dragleave clears
// only when leaving the grid, the preview is a fixed overlay that
// never moves layout, cells are memoised (only prev/next target
// re-render), swap validation is cached per pending move, scroll-snap
// is off while dragging, and cells have no transitions.
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  allRecipes, assignManualDish, leftoverExtraServings, manualDishWarnings, moveVariantSwap,
  presentPersons, recipeById, recipeInSourceMode, slotVariants, toggleVariantPin,
  type FixedMeal, type Locale, type MealType, type Person, type PlanSlot,
} from "@/lib/core";
import {
  WEEK_MEALS, dayPreparations, nextDragTarget, shouldClearDragTarget,
  todayIndex, type DragTarget,
} from "@/lib/week-nav";
import { emptyCustomRecipe } from "@/lib/custom-recipes";
import type { Recipe } from "@/lib/recipes";
import type { HouseholdState } from "@/lib/state";
import { t, type DictKey } from "@/lib/i18n";

const MEAL_ICON: Record<string, string> = {
  breakfast: "☕", lunch: "🍽️", dinner: "🌙",
};
const firstName = (name: string) =>
  (name || "—").replace(/\s*\(demo\)/i, "").split(" ")[0];

interface PendingMove { day: number; meal: MealType; personIds: string[]; dish: string }
type MoveErrorKey = string | null;

export default function WeekGrid({ locale, state, slots, update, onSelect }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
  onSelect: (slot: PlanSlot) => void;
}) {
  const today = todayIndex();
  const [pending, setPending] = useState<PendingMove | null>(null);
  const [dragOver, setDragOver] = useState<DragTarget | null>(null);
  const [undoSlots, setUndoSlots] = useState<PlanSlot[] | null>(null);
  const [message, setMessage] = useState("");
  const [pinning, setPinning] = useState<{ day: number; meal: MealType } | null>(null);

  // Refs mirror state for stable callbacks: drag handlers never change
  // identity mid-drag, so memoised cells are not invalidated.
  const pendingRef = useRef<PendingMove | null>(null);
  const dragOverRef = useRef<DragTarget | null>(null);
  const slotsRef = useRef(slots);
  useEffect(() => { slotsRef.current = slots; }, [slots]);

  /** Set the drop target ONLY when the cell actually changed. */
  const setTarget = useCallback((next: DragTarget | null) => {
    const resolved = nextDragTarget(dragOverRef.current, next);
    if (resolved === dragOverRef.current) return; // no render at all
    dragOverRef.current = resolved;
    setDragOver(resolved);
  }, []);

  const setPendingMove = useCallback((move: PendingMove | null) => {
    pendingRef.current = move;
    setPending(move);
  }, []);

  const slotMap = useMemo(() => {
    const map = new Map<string, PlanSlot>();
    for (const slot of slots) map.set(`${slot.day}-${slot.meal}`, slot);
    return map;
  }, [slots]);
  const preparations = useMemo(
    () => [0, 1, 2, 3, 4, 5, 6].map((day) => dayPreparations(slots, day)),
    [slots],
  );

  // CR36 — validation cache: moveVariantSwap runs once per destination
  // when a move starts, never during dragover or re-renders.
  const moveErrors = useMemo(() => {
    const map = new Map<string, MoveErrorKey>();
    if (!pending) return map;
    for (const meal of WEEK_MEALS) {
      for (let day = 0; day < 7; day++) {
        let error: MoveErrorKey;
        if (meal !== pending.meal) error = "wrongMeal";
        else if (day === pending.day) error = "sameDay";
        else {
          error = moveVariantSwap(
            slots, state.persons, state.fixedMeals,
            { day: pending.day, meal: pending.meal }, day, pending.personIds,
          ).error ?? null;
        }
        map.set(`${day}-${meal}`, error);
      }
    }
    return map;
  }, [pending, slots, state.persons, state.fixedMeals]);
  const moveErrorsRef = useRef(moveErrors);
  useEffect(() => { moveErrorsRef.current = moveErrors; }, [moveErrors]);

  const targetNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const meal of WEEK_MEALS) {
      for (let day = 0; day < 7; day++) {
        const target = slotMap.get(`${day}-${meal}`);
        let names: string;
        if (target?.fixedMealId) names = `📌 ${t(locale, "week.state.fixed")}`;
        else {
          const vs = target ? slotVariants(target, state.persons) : [];
          names = vs.length
            ? vs.map((v) => recipeById(v.recipeId)?.names[locale] ?? "—").join(" · ")
            : t(locale, "meal.out");
        }
        map.set(`${day}-${meal}`, names);
      }
    }
    return map;
  }, [slotMap, state.persons, locale]);

  const doMove = useCallback((move: PendingMove, toDay: number) => {
    const currentSlots = slotsRef.current;
    const result = moveVariantSwap(
      currentSlots, state.persons, state.fixedMeals,
      { day: move.day, meal: move.meal }, toDay, move.personIds,
    );
    setPendingMove(null);
    setTarget(null);
    if (result.error) {
      setMessage(t(locale, `week.moveError.${result.error}` as DictKey));
      return;
    }
    setUndoSlots(currentSlots);
    update((s) => ({ ...s, accepted: false, slots: result.slots }));
    setMessage(t(locale, "week.moved"));
  }, [locale, state.persons, state.fixedMeals, update, setPendingMove, setTarget]);

  const onDragStartCard = useCallback((move: PendingMove) => {
    setTarget(null);
    setMessage("");
    setPendingMove(move);
  }, [setPendingMove, setTarget]);

  const onDragEndCard = useCallback(() => {
    setPendingMove(null);
    setTarget(null);
  }, [setPendingMove, setTarget]);

  const onDragEnterCell = useCallback((day: number, meal: MealType) => {
    if (!pendingRef.current) return;
    setTarget({ day, meal }); // no-op unless the cell changed
  }, [setTarget]);

  const onDragLeaveCell = useCallback((
    day: number, meal: MealType,
    relatedInsideCell: boolean, relatedInsideGrid: boolean,
  ) => {
    if (!shouldClearDragTarget(relatedInsideCell, relatedInsideGrid)) return;
    const current = dragOverRef.current;
    if (current?.day === day && current.meal === meal) setTarget(null);
  }, [setTarget]);

  const onDropCell = useCallback((day: number, meal: MealType) => {
    const move = pendingRef.current;
    if (!move) return;
    const err = moveErrorsRef.current.get(`${day}-${meal}`) ?? null;
    if (err) {
      setMessage(t(locale, `week.moveError.${err}` as DictKey));
      setPendingMove(null);
      setTarget(null);
      return;
    }
    doMove(move, day);
  }, [locale, doMove, setPendingMove, setTarget]);

  const onCellClick = useCallback((day: number, meal: MealType) => {
    const move = pendingRef.current;
    if (!move || move.meal !== meal || move.day === day) return;
    const current = dragOverRef.current;
    if (current?.day === day && current.meal === meal) doMove(move, day);
    else setTarget({ day, meal });
  }, [doMove, setTarget]);

  const onTogglePin = useCallback((day: number, meal: MealType, personIds: string[]) => {
    const currentSlots = slotsRef.current;
    setUndoSlots(currentSlots);
    update((st) => ({
      ...st, accepted: false,
      slots: toggleVariantPin(currentSlots, day, meal, personIds),
    }));
  }, [update]);

  // CR39 — touch drag (press-and-hold, then drag): resolve the cell
  // under the finger; target state still changes only on cell change.
  const onTouchDragMove = useCallback((x: number, y: number) => {
    if (!pendingRef.current) return;
    const el = document.elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-grid-cell]");
    if (!el) return;
    const [meal, day] = (el.dataset.gridCell ?? "").split("-");
    if (meal && day) setTarget({ day: Number(day), meal: meal as MealType });
  }, [setTarget]);

  const onTouchDragEnd = useCallback(() => {
    const move = pendingRef.current;
    const target = dragOverRef.current;
    if (!move) return;
    if (target && target.meal === move.meal && target.day !== move.day) {
      const err = moveErrorsRef.current.get(`${target.day}-${target.meal}`) ?? null;
      if (err) {
        setMessage(t(locale, `week.moveError.${err}` as DictKey));
        setPendingMove(null);
        setTarget(null);
        return;
      }
      doMove(move, target.day);
      return;
    }
    setPendingMove(null);
    setTarget(null);
  }, [locale, doMove, setPendingMove, setTarget]);

  const onPin = useCallback((day: number, meal: MealType) => {
    setPinning({ day, meal });
  }, []);

  const previewError = pending && dragOver
    ? moveErrors.get(`${dragOver.day}-${dragOver.meal}`) ?? null
    : null;
  const swapPreview = pending && dragOver
    ? `${pending.dish} ⇄ ${targetNames.get(`${dragOver.day}-${dragOver.meal}`)} · ` +
      `${t(locale, `dayShort.${pending.day}` as DictKey)} ${t(locale, `meal.${pending.meal}` as DictKey)} ↔ ` +
      `${t(locale, `dayShort.${dragOver.day}` as DictKey)} ${t(locale, `meal.${dragOver.meal}` as DictKey)}`
    : null;
  const sourceKey = pending
    ? `${pending.day}-${pending.meal}-${pending.personIds.join("-")}`
    : null;

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink/65">
          {pending
            ? t(locale, "week.movePick", { dish: pending.dish })
            : t(locale, "week.moveHint")}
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
      {message && (
        <p role="status" className="mt-2 rounded-2xl bg-parchment px-4 py-2.5 text-sm font-bold text-deepgreen">
          {message}
        </p>
      )}

      {/* ---------- Grid: days x meals, every screen (CR33) ---------- */}
      {/* CR36: snap off while a move is pending, so the scroller cannot
          oscillate against sticky headers mid-drag. */}
      <div data-testid="week-grid-scroll"
        className={`mt-3 max-h-[82vh] overflow-auto pb-2 ${
          pending ? "snap-none" : "snap-x snap-mandatory lg:snap-none"}`}>
        <div className="grid grid-cols-[3rem_repeat(7,74vw)] gap-2 sm:grid-cols-[3.5rem_repeat(7,44vw)] lg:min-w-[1060px] lg:grid-cols-[6rem_repeat(7,minmax(132px,1fr))]">
          <span className="sticky left-0 top-0 z-20 bg-cream" />
          {[0, 1, 2, 3, 4, 5, 6].map((day) => (
            <h2 key={day}
              className="sticky top-0 z-10 snap-start scroll-ml-14 bg-cream pb-1 font-display text-lg text-deepgreen">
              {t(locale, `day.${day}` as DictKey)}
              {day === today && (
                <span className="ml-1.5 text-xs font-bold uppercase text-terracotta">
                  {t(locale, "week.today")}
                </span>
              )}
              <span className="block font-body text-xs font-semibold text-ink/55">
                {t(locale, "week.dayPrep", { n: preparations[day] })}
              </span>
            </h2>
          ))}
          {WEEK_MEALS.map((meal) => (
            <Fragment key={meal}>
              <div className="sticky left-0 z-10 flex items-start bg-cream pt-3 text-xs font-bold uppercase tracking-wide text-olive">
                <span aria-hidden="true">{MEAL_ICON[meal]}</span>
                <span className="ml-1 hidden lg:inline">{t(locale, `meal.${meal}` as DictKey)}</span>
              </div>
              {[0, 1, 2, 3, 4, 5, 6].map((day) => {
                const slot = slotMap.get(`${day}-${meal}`);
                const isDragOver = dragOver?.day === day && dragOver.meal === meal;
                return (
                  <div key={day} className="snap-start scroll-ml-14">
                    <WeekCell
                      locale={locale} day={day} meal={meal}
                      slot={slot} slots={slots}
                      fixed={state.fixedMeals.find((f) => f.id === slot?.fixedMealId)}
                      persons={state.persons}
                      isTarget={Boolean(pending && pending.meal === meal && pending.day !== day)}
                      highlight={isDragOver
                        ? (previewError ? "invalid" : "valid")
                        : null}
                      sourceKey={sourceKey}
                      onSelect={onSelect}
                      onDragStartCard={onDragStartCard}
                      onDragEndCard={onDragEndCard}
                      onDragEnterCell={onDragEnterCell}
                      onDragLeaveCell={onDragLeaveCell}
                      onDropCell={onDropCell}
                      onCellClick={onCellClick}
                      onTogglePin={onTogglePin}
                      onTouchDragMove={onTouchDragMove}
                      onTouchDragEnd={onTouchDragEnd}
                      onPin={onPin}
                    />
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>

      {/* CR36 — swap preview as a fixed overlay: it never enters flow,
          so showing/hiding it cannot shift the grid under the cursor. */}
      {pending && dragOver && swapPreview && (
        <p role="status" data-testid="swap-preview"
          className={`fixed inset-x-3 bottom-3 z-40 mx-auto max-w-2xl rounded-2xl px-4 py-2.5 text-sm font-bold shadow-warm ${
            previewError
              ? "bg-red-100 text-red-900"
              : "bg-olive/90 text-white"}`}>
          {swapPreview}
          {previewError && (
            <span className="block font-semibold">
              {t(locale, `week.moveError.${previewError}` as DictKey)}
            </span>
          )}
          {!previewError && (
            <button className="chip chip-on ml-3 min-h-11 px-3"
              onClick={() => doMove(pending, dragOver.day)}>
              ⇄ {t(locale, "week.move")}
            </button>
          )}
          <button className="chip ml-2 min-h-11 px-3"
            onClick={() => { setPendingMove(null); setTarget(null); }}>
            {t(locale, "recipes.cancel")}
          </button>
        </p>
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

/* One meal cell, memoised: during a drag only the previous and next
 * target cells re-render; every other cell's props are unchanged. */
const WeekCell = memo(function WeekCell({
  locale, day, meal, slot, slots, fixed, persons, isTarget, highlight, sourceKey,
  onSelect, onDragStartCard, onDragEndCard, onDragEnterCell,
  onDragLeaveCell, onDropCell, onCellClick, onTogglePin,
  onTouchDragMove, onTouchDragEnd, onPin,
}: {
  locale: Locale; day: number; meal: MealType;
  slot: PlanSlot | undefined; slots: PlanSlot[];
  fixed: FixedMeal | undefined;
  persons: Person[]; isTarget: boolean;
  highlight: "valid" | "invalid" | null; sourceKey: string | null;
  onSelect: (slot: PlanSlot) => void;
  onDragStartCard: (move: PendingMove) => void;
  onDragEndCard: () => void;
  onDragEnterCell: (day: number, meal: MealType) => void;
  onDragLeaveCell: (day: number, meal: MealType,
    relatedInsideCell: boolean, relatedInsideGrid: boolean) => void;
  onDropCell: (day: number, meal: MealType) => void;
  onCellClick: (day: number, meal: MealType) => void;
  onTogglePin: (day: number, meal: MealType, personIds: string[]) => void;
  onTouchDragMove: (x: number, y: number) => void;
  onTouchDragEnd: () => void;
  onPin: (day: number, meal: MealType) => void;
}) {
  const variants = slot ? slotVariants(slot, persons) : [];
  const present = presentPersons(persons, day, meal);
  // CR39 touch drag: press-and-hold a card (350ms, finger still),
  // then drag horizontally (touch-action pan-y keeps vertical
  // scrolling native). A quick swipe still scrolls the grid.
  const pressRef = useRef<{
    timer: ReturnType<typeof setTimeout>; x: number; y: number;
    move: PendingMove; active: boolean;
  } | null>(null);
  const suppressClickRef = useRef(0);
  const cancelPress = () => {
    if (pressRef.current) clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };
  return (
    <div
      data-testid={`grid-cell-${meal}-${day}`}
      data-grid-cell={`${meal}-${day}`}
      data-dragover={highlight ?? undefined}
      className={`rounded-2xl p-2 ${
        highlight === "invalid"
          ? "bg-red-100 ring-4 ring-red-500"
          : highlight === "valid"
            ? "bg-olive/25 ring-4 ring-terracotta"
            : isTarget
              ? "bg-olive/10 ring-2 ring-olive"
              : "bg-white/70 ring-1 ring-sand"}`}
      onDragEnter={() => onDragEnterCell(day, meal)}
      onDragOver={(e) => {
        // preventDefault only — no state, no render per pixel.
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }}
      onDragLeave={(e) => {
        const related = e.relatedTarget as Node | null;
        const insideCell = Boolean(related && e.currentTarget.contains(related));
        const insideGrid = Boolean(related instanceof Element
          && related.closest('[data-testid="week-grid-scroll"]'));
        onDragLeaveCell(day, meal, insideCell, insideGrid);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDropCell(day, meal);
      }}
      onClick={() => onCellClick(day, meal)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 px-0.5">
        <span className="text-[11px] font-bold uppercase tracking-wide text-olive">
          {MEAL_ICON[meal]} {t(locale, `meal.${meal}` as DictKey)}
        </span>
        <span className="text-[11px] font-bold uppercase tracking-wide text-ink/45">
          {t(locale, `dayShort.${day}` as DictKey)}
        </span>
      </div>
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
              .map((id) => firstName(persons.find((p) => p.id === id)?.name ?? "—"))
              .join(" + ");
            const movable = meal !== "breakfast" && !variant.leftover;
            const move: PendingMove = {
              day, meal, personIds: variant.personIds,
              dish: recipe?.names[locale] ?? "",
            };
            const isSource = sourceKey
              === `${day}-${meal}-${variant.personIds.join("-")}`;
            return (
              <article key={variant.personIds.join("-")}
                draggable={movable}
                onDragStart={() => movable && onDragStartCard(move)}
                onDragEnd={onDragEndCard}
                onPointerDown={(e) => {
                  if (!movable || e.pointerType === "mouse") return;
                  if ((e.target as Element).closest("[data-lock-button]")) return;
                  cancelPress();
                  const timer = setTimeout(() => {
                    if (!pressRef.current) return;
                    pressRef.current.active = true;
                    navigator.vibrate?.(10);
                    onDragStartCard(move);
                  }, 350);
                  pressRef.current = {
                    timer, x: e.clientX, y: e.clientY, move, active: false,
                  };
                }}
                onPointerMove={(e) => {
                  const press = pressRef.current;
                  if (!press) return;
                  if (!press.active) {
                    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) {
                      cancelPress(); // it is a scroll, not a drag
                    }
                    return;
                  }
                  e.preventDefault();
                  onTouchDragMove(e.clientX, e.clientY);
                }}
                onPointerUp={() => {
                  const wasActive = pressRef.current?.active;
                  cancelPress();
                  if (wasActive) {
                    suppressClickRef.current = Date.now();
                    onTouchDragEnd();
                  }
                }}
                onPointerCancel={() => {
                  const wasActive = pressRef.current?.active;
                  cancelPress();
                  if (wasActive) onDragEndCard();
                }}
                onContextMenu={(e) => { if (movable) e.preventDefault(); }}
                className={`select-none rounded-xl px-2.5 pb-1 pt-2 [touch-action:pan-y] ${
                  isSource
                    ? "bg-parchment/40 opacity-50 ring-2 ring-dashed ring-terracotta"
                    : variant.manual
                      ? "bg-parchment ring-2 ring-terracotta"
                      : variant.leftover
                        ? "bg-olive/10 ring-1 ring-olive/40"
                        : "bg-parchment/80 ring-1 ring-sand"}`}>
                <button className="block w-full text-left"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (Date.now() - suppressClickRef.current < 400) return;
                    onSelect(slot);
                  }}>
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
                    {!variant.leftover && leftoverExtraServings(slots, persons, day, meal, variant.recipeId) > 0 && (
                      <span className="rounded-full bg-olive/20 px-1.5 py-0.5 text-deepgreen">
                        ♻️ {t(locale, "meal.cookExtra", { n: leftoverExtraServings(slots, persons, day, meal, variant.recipeId) })}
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
                {meal !== "breakfast" && !variant.leftover && (
                  <div className="flex justify-center">
                    <LockButton locale={locale} locked={Boolean(variant.manual)}
                      dish={recipe?.names[locale] ?? ""}
                      onToggle={() => onTogglePin(day, meal, variant.personIds)} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {meal !== "breakfast" && !fixed && (
        <button className="chip mt-1.5 min-h-11 px-3 text-sm"
          onClick={(e) => { e.stopPropagation(); onPin(day, meal); }}>
          {t(locale, "pin.add")}
        </button>
      )}
    </div>
  );
});

/** CR39 — small centred lock at the card bottom: 44px tap target,
 *  36px visual circle. Locked = filled terracotta, closed shackle. */
export function LockButton({ locale, locked, dish, onToggle }: {
  locale: Locale; locked: boolean; dish: string; onToggle: () => void;
}) {
  const label = t(locale, locked ? "pin.unlock" : "pin.lock", { dish });
  return (
    <button type="button" data-lock-button data-locked={locked || undefined}
      aria-pressed={locked} aria-label={label} title={label}
      className="grid h-11 w-11 place-items-center"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}>
      <span className={`grid h-9 w-9 place-items-center rounded-full ring-1 ${
        locked
          ? "bg-terracotta text-white ring-terracotta"
          : "bg-white/70 text-ink/45 ring-sand"}`}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
          aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor" stroke="none" />
          {locked
            ? <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            : <path d="M8 11V8a4 4 0 0 1 7.8-1.3" />}
        </svg>
      </span>
    </button>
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
