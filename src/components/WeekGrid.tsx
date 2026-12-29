"use client";
// CR28 + CR33 — week grid: one row per day, one column per meal.
// The page scrolls vertically; phones show one meal column at a time,
// snapping sideways, with tabs to jump. Cards are moved with dnd-kit:
// drag with the mouse, press-and-hold on touch, onto the same meal of
// another day. The lock keeps a dish when the week is regenerated.
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin,
  useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import {
  addEater, alternativesFor, allRecipes, assignManualDish, leftoverExtraServings, manualDishWarnings, moveVariantSwap,
  presentPersons, recipeById, recipeInSourceMode, removeEater, repairLeftovers, slotVariants, toggleVariantPin,
  type FixedMeal, type Locale, type MealType, type MealVariant, type Person, type PlanSlot,
} from "@/lib/core";
import {
  WEEK_MEALS, todayIndex,
} from "@/lib/week-nav";
import { emptyCustomRecipe } from "@/lib/custom-recipes";
import type { Recipe } from "@/lib/recipes";
import { addPersonToMeal, presenceKey, type Presence, type WeekView } from "@/lib/weeks";
import type { HouseholdState } from "@/lib/state";
import { WEEK_ROWS } from "@/lib/week-order";
import { t, type DictKey } from "@/lib/i18n";

const MEAL_ICON: Record<string, string> = {
  breakfast: "☕", lunch: "🍽️", dinner: "🌙",
};
const GRID_MEALS = WEEK_MEALS.filter((m) => m !== "breakfast");
const firstName = (name: string) =>
  (name || "—").replace(/\s*\(demo\)/i, "").split(" ")[0];

interface Move { day: number; meal: MealType; personIds: string[]; dish: string }

export default function WeekGrid({ locale, state, slots, update, onSelect }: {
  locale: Locale; state: WeekView;
  slots: PlanSlot[];
  update: (fn: (s: WeekView) => WeekView) => void;
  onSelect: (slot: PlanSlot) => void;
}) {
  const today = todayIndex();
  const [dragging, setDragging] = useState<Move | null>(null);
  const [activeMeal, setActiveMeal] = useState(1); // dinner
  const [undo, setUndo] = useState<{ slots: PlanSlot[]; weekPresence: Presence } | null>(null);
  const remember = () => setUndo({ slots, weekPresence: state.weekPresence });
  const present = (day: number, meal: MealType, personId: string, value: boolean, st: WeekView) =>
    ({ ...st.weekPresence, [presenceKey(day, meal, personId)]: value });
  const [message, setMessage] = useState("");
  const scroller = useRef<HTMLDivElement>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // a quick swipe scrolls; holding still for a moment picks the card up
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const offsetOf = (i: number) => {
    const cell = (n: number) => scroller.current?.querySelector<HTMLElement>(`[data-testid="grid-cell-${GRID_MEALS[n]}-0"]`);
    return (cell(i)?.offsetLeft ?? 0) - (cell(0)?.offsetLeft ?? 0);
  };
  const showMeal = (i: number) => {
    scroller.current?.scrollTo({ left: offsetOf(i), behavior: "smooth" });
    setActiveMeal(i);
  };
  // open on dinner
  useEffect(() => {
    scroller.current?.scrollTo({ left: offsetOf(1), behavior: "instant" });
  }, []);
  const syncActive = () => {
    const el = scroller.current;
    if (!el) return;
    const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
    let best = 0;
    for (const i of [1]) {
      if (Math.abs(offsetOf(i) - el.scrollLeft) < Math.abs(offsetOf(best) - el.scrollLeft)) best = i;
    }
    setActiveMeal(atEnd ? 1 : best);
  };

  const onDragStart = (e: DragStartEvent) => {
    setMessage("");
    setDragging((e.active.data.current as Move) ?? null);
    navigator.vibrate?.(10);
  };
  const onDragEnd = (e: DragEndEvent) => {
    const move = e.active.data.current as Move | undefined;
    const to = e.over?.data.current as { day: number; meal: MealType } | undefined;
    setDragging(null);
    if (!move || !to || (to.day === move.day && to.meal === move.meal)) return;
    if (to.meal !== move.meal) {
      setMessage(t(locale, "week.moveError.wrongMeal"));
      return;
    }
    const result = moveVariantSwap(
      slots, state.persons, state.fixedMeals,
      { day: move.day, meal: move.meal }, to.day, move.personIds,
    );
    if (result.error) {
      setMessage(t(locale, `week.moveError.${result.error}` as DictKey));
      return;
    }
    remember();
    update((s) => ({ ...s, accepted: false, slots: result.slots }));
    setMessage(t(locale, "week.moved"));
  };

  // a name on a card: eats this dish (leaving the other one) or does not
  const onEat = (day: number, meal: MealType, variant: MealVariant | null, person: Person, eats: boolean) => {
    const recipe = recipeById(variant?.recipeId);
    const warnings = eats && recipe ? manualDishWarnings(recipe, [person], slots, state.persons) : [];
    if (warnings.length && !window.confirm(t(locale, "pin.warning", {
      rules: warnings.map((w) => t(locale, `pin.warn.${w}` as DictKey)).join(", "),
    }))) return;
    remember();
    setMessage("");
    update((st) => {
      const slot = st.slots.find((x) => x.day === day && x.meal === meal);
      const noDish = Boolean(slot?.fixedMealId || slot?.fixedBreakfast);
      const weekPresence = { ...st.weekPresence, [presenceKey(day, meal, person.id)]: eats };
      if (noDish) return { ...st, accepted: false, weekPresence };
      if (!variant) return { ...addPersonToMeal(st, day, meal, person.id), accepted: false };
      return { ...st, accepted: false, weekPresence, slots: eats
        ? addEater(st.slots, st.persons, day, meal, variant.personIds, person.id)
        : removeEater(st.slots, st.persons, day, meal, variant.personIds, person.id) };
    });
  };
  const onDecide = (day: number, meal: MealType, personIds: string[]) => {
    remember();
    update((st) => ({ ...st, slots: toggleVariantPin(st.slots, day, meal, personIds) }));
  };

  // ↻: the next dish the planner would offer for the same people
  const onSwap = (slot: PlanSlot, personIds: string[]) => {
    const variants = slotVariants(slot, state.persons);
    const current = variants.find((v) => v.personIds.join("-") === personIds.join("-"));
    const next = alternativesFor(slot, state.persons, state.settings, 1, personIds, state.inventory)[0]?.recipe;
    if (!current || !next) return;
    remember();
    const swapped = variants.map((v) => (v === current
      ? { ...v, recipeId: next.id, leftover: undefined, leftoverFrom: undefined, manual: undefined } : v));
    update((st) => ({ ...st, accepted: false, slots: repairLeftovers(slots.map((x) => (x.day === slot.day && x.meal === slot.meal
      ? { ...x, variants: swapped, recipeId: swapped[0]?.recipeId ?? null, leftover: swapped.some((v) => v.leftover) } : x)), st.persons).slots }));
  };

  return (
    <div className="mt-4">
      <nav aria-label={t(locale, "app.week")}
        className="sticky top-0 z-30 -mx-4 flex gap-1.5 bg-cream px-4 py-2 lg:hidden">
        {GRID_MEALS.map((meal, i) => (
          <button key={meal} type="button" aria-current={activeMeal === i ? "true" : undefined}
            onClick={() => showMeal(i)}
            className={`min-h-11 flex-1 rounded-full px-2 text-sm font-bold ring-1 ${
              activeMeal === i ? "bg-deepgreen text-cream ring-deepgreen" : "bg-white/70 text-deepgreen ring-sand"}`}>
            {MEAL_ICON[meal]} {t(locale, `meal.${meal}` as DictKey)}
          </button>
        ))}
      </nav>
      {(message || undo) && (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-3 rounded-2xl bg-parchment px-4 py-2 text-sm font-bold text-deepgreen">
          {message}
          {undo && (
            <button className="chip min-h-11 px-3" onClick={() => {
              update((s) => ({ ...s, accepted: false, ...undo }));
              setUndo(null);
              setMessage("");
            }}>
              ↩ {t(locale, "week.undo")}
            </button>
          )}
        </p>
      )}

      <DndContext id="week" sensors={sensors} collisionDetection={pointerWithin}
        onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div ref={scroller} onScroll={syncActive} data-testid="week-grid-scroll"
          className={`-mx-4 mt-2 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pb-2 lg:mx-0 lg:px-0 ${
            dragging ? "snap-none" : "snap-x snap-mandatory lg:snap-none"}`}>
          <div className="grid grid-cols-[repeat(2,85vw)] gap-2 sm:grid-cols-[repeat(2,320px)] lg:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)]">
            <span className="hidden lg:block" />
            {GRID_MEALS.map((meal, i) => (
              <h2 key={meal} className="hidden font-display text-lg text-deepgreen lg:block">
                {MEAL_ICON[meal]} {t(locale, `meal.${meal}` as DictKey)}
              </h2>
            ))}
            {WEEK_ROWS.map(({ day, meals }, row) => (
              <Fragment key={row}>
                <h3 className="hidden pt-2 font-display text-lg text-deepgreen lg:block">
                  {t(locale, `day.${day}` as DictKey)}
                  {day === today && (
                    <span className="block text-xs font-bold uppercase text-terracotta">{t(locale, "week.today")}</span>
                  )}
                </h3>
                {GRID_MEALS.map((meal) => {
                  if (!meals.includes(meal)) return <span key={meal} />;
                  const slot = slots.find((x) => x.day === day && x.meal === meal);
                  return (
                    <WeekCell key={meal} locale={locale} day={day} meal={meal}
                      today={day === today} slot={slot} slots={slots}
                      fixed={state.fixedMeals.find((f) => f.id === slot?.fixedMealId)}
                      persons={state.persons} dragging={dragging} hasBook={state.customRecipes.length >= 6}
                      onSelect={onSelect} onSwap={onSwap} onEat={onEat} onDecide={onDecide} />
                  );
                })}
              </Fragment>
            ))}
          </div>
        </div>
        <DragOverlay>
          {dragging && (
            <div className="rounded-xl bg-parchment px-3 py-2 font-semibold shadow-warm ring-2 ring-terracotta">
              {dragging.dish}
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <p className="mt-2 text-sm text-ink/65">{t(locale, "week.moveHint")}</p>

    </div>
  );
}

/** A draggable dish card (press-and-hold on touch). */
function DishCard({ move, disabled, className, children }: {
  move: Move; disabled: boolean; className: string; children: React.ReactNode;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `${move.day}|${move.meal}|${move.personIds.join(",")}`, data: move, disabled,
  });
  return (
    <article ref={setNodeRef} {...listeners}
      onContextMenu={(e) => { if (!disabled) e.preventDefault(); }}
      className={`${className} ${disabled ? "" : "cursor-grab [-webkit-touch-callout:none]"} ${isDragging ? "opacity-40" : ""}`}>
      {children}
    </article>
  );
}

/** One button per family member: lit = eats this. */
function People({ persons, eating, onToggle }: {
  persons: Person[]; eating: (id: string) => boolean; onToggle: (person: Person, eats: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
      {persons.map((p) => {
        const on = eating(p.id);
        return (
          <button key={p.id} type="button" aria-pressed={on} onClick={() => onToggle(p, !on)}
            className={`min-h-9 rounded-full px-2.5 text-xs font-bold ring-1 ${
              on ? "bg-deepgreen text-cream ring-deepgreen" : "bg-white/70 text-ink/45 ring-sand"}`}>
            {firstName(p.name)}
          </button>
        );
      })}
    </div>
  );
}

/** One meal of one day: cards of fixed size; everything else is in the sheet they open. */
function WeekCell({ locale, day, meal, today, slot, slots, fixed, persons, dragging, hasBook, onSelect, onSwap, onEat, onDecide }: {
  locale: Locale; day: number; meal: MealType; today: boolean;
  slot: PlanSlot | undefined; slots: PlanSlot[];
  fixed: FixedMeal | undefined; persons: Person[]; dragging: Move | null; hasBook: boolean;
  onSelect: (slot: PlanSlot) => void; onSwap: (slot: PlanSlot, personIds: string[]) => void;
  onEat: (day: number, meal: MealType, variant: MealVariant | null, person: Person, eats: boolean) => void;
  onDecide: (day: number, meal: MealType, personIds: string[]) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${day}-${meal}`, data: { day, meal } });
  const variants = slot && !slot.skipped ? slotVariants(slot, persons) : [];
  const target = dragging && dragging.meal === meal && dragging.day !== day;
  const here = presentPersons(persons, day, meal);
  const open = () => onSelect(slot ?? { day, meal, recipeId: null, skipped: true } as PlanSlot);
  return (
    <div ref={setNodeRef} data-testid={`grid-cell-${meal}-${day}`}
      className={`snap-start rounded-2xl p-1.5 ${
        target && isOver ? "bg-olive/25 ring-4 ring-terracotta"
          : target ? "bg-olive/10 ring-2 ring-olive" : "bg-white/70 ring-1 ring-sand"}`}>
      <div className={`mb-1 px-0.5 text-sm font-bold lg:hidden ${today ? "text-terracotta" : "text-deepgreen"}`}>
        {t(locale, `day.${day}` as DictKey)}{today && ` · ${t(locale, "week.today")}`}
      </div>
      {fixed || !variants.length ? (
        <div className="min-h-24 rounded-xl bg-parchment/60 px-2.5 py-1.5">
          <button type="button" onClick={open} className="block min-h-11 w-full text-left font-semibold">
            {fixed ? t(locale, `fixed.${fixed.preset}` as DictKey) : <span className="text-ink/45">{t(locale, "meal.out")}</span>}
          </button>
          <People persons={persons} eating={(id) => Boolean(fixed) && here.some((p) => p.id === id)}
            onToggle={(p, eats) => onEat(day, meal, null, p, eats)} />
        </div>
      ) : (
        <div className={`grid gap-1.5 ${variants.length > 1 ? "sm:grid-cols-2" : ""}`}>
          {variants.map((variant) => {
            const recipe = recipeById(variant.recipeId);
            const name = recipe?.names[locale] ?? "—";
            const extra = variant.leftover ? 0 : Math.ceil(leftoverExtraServings(slots, persons, day, meal, variant.recipeId));
            return (
              <DishCard key={variant.personIds.join("-")} disabled={Boolean(variant.leftover)}
                move={{ day, meal, personIds: variant.personIds, dish: name }}
                className={`relative flex min-h-32 select-none flex-col rounded-xl ${
                  variant.manual ? "bg-parchment ring-2 ring-terracotta"
                    : variant.leftover ? "bg-olive/10 ring-1 ring-olive/40" : "bg-parchment/80 ring-1 ring-sand"}`}>
                <button type="button" className="flex w-full flex-1 flex-col gap-1 px-2.5 py-1.5 text-left" onClick={open}>
                  <span className="line-clamp-2 pr-7 font-semibold leading-snug">{name}</span>
                  <span className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-[11px] font-bold text-olive">
                    {variant.leftover ? <span>♻️ {t(locale, "meal.leftover")}</span>
                      : extra > 0 && <span title={t(locale, "meal.cookExtra", { n: extra })}>♻️ +{extra}</span>}
                    {hasBook && recipe && recipe.source !== "custom" && !variant.leftover && (
                      <span className="text-terracotta">✨ {t(locale, "card.idea")}</span>
                    )}
                  </span>
                </button>
                <div className="flex items-end justify-between gap-1 px-1.5 pb-1.5">
                  <People persons={persons} eating={(id) => variant.personIds.includes(id)}
                    onToggle={(p, eats) => onEat(day, meal, variant, p, eats)} />
                  {!variant.leftover && (
                    <button type="button" aria-pressed={Boolean(variant.manual)}
                      aria-label={`${t(locale, "meal.lock")}: ${name}`} title={t(locale, "meal.lock")}
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ring-1 ${
                        variant.manual ? "bg-terracotta ring-terracotta" : "bg-white/70 opacity-60 ring-sand"}`}
                      onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}
                      onClick={() => onDecide(day, meal, variant.personIds)}>{variant.manual ? "🔒" : "🔓"}</button>
                  )}
                </div>
                {!variant.leftover && !variant.manual && (
                  <button type="button" className="absolute right-0 top-0 grid h-10 w-10 place-items-center text-lg text-deepgreen"
                    aria-label={`${t(locale, "card.change")}: ${name}`} title={t(locale, "card.change")}
                    onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}
                    onClick={() => slot && onSwap(slot, variant.personIds)}>↻</button>
                )}
              </DishCard>
            );
          })}
        </div>
      )}
    </div>
  );
}

const quickDishId = () => `custom-${Math.random().toString(36).slice(2, 10)}`;

export function PinDishDialog({ locale, state, slots, day, meal, onCancel, onDone }: {
  locale: Locale; state: HouseholdState; slots: PlanSlot[];
  day: number; meal: MealType; onCancel: () => void;
  onDone: (slots: PlanSlot[], newRecipe: ReturnType<typeof emptyCustomRecipe> | null) => void;
}) {
  const present = presentPersons(state.persons, day, meal);
  const [query, setQuery] = useState("");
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
  // One field: a picked recipe, else the one with exactly that name, else
  // a new quick dish with the typed name.
  const name = query.trim();
  const chosen = selected
    ?? results.find((r) => r.names[locale].toLowerCase() === name.toLowerCase()) ?? null;
  const eaters = state.persons.filter((p) => eaterIds.includes(p.id));
  const warnings = chosen
    ? manualDishWarnings(chosen, eaters, slots, state.persons) : [];
  const confirm = () => {
    if (chosen) {
      onDone(assignManualDish(slots, state.persons, day, meal, chosen.id, eaterIds), null);
    } else if (name) {
      const recipe = {
        ...emptyCustomRecipe(quickDishId()),
        name,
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
              onClick={() => setSelected(r)}>
              <span className="font-semibold">{r.names[locale]}</span>
              <span className="text-xs font-bold text-olive">
                {r.source === "custom" ? t(locale, "recipes.sourceCustom")
                  : r.source === "themealdb" ? "TheMealDB" : ""}
              </span>
            </button>
          ))}
        </div>
        {name && !chosen && (
          <p className="mt-2 text-sm font-semibold text-deepgreen">{t(locale, "pin.newDish", { name })}</p>
        )}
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
            disabled={(!chosen && !name) || !eaterIds.length}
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
