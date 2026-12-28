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
  addEater, removeEater, allRecipes, assignManualDish, leftoverExtraServings, manualDishWarnings, moveVariantSwap,
  presentPersons, recipeById, recipeInSourceMode, slotVariants, toggleVariantPin,
  STAPLE_IDS, lotsCovering, stockLots,
  type FixedMeal, type Locale, type MealType, type Person, type PlanSlot,
} from "@/lib/core";
import {
  WEEK_MEALS, dayPreparations, todayIndex,
} from "@/lib/week-nav";
import { emptyCustomRecipe } from "@/lib/custom-recipes";
import { ingredientById, type Recipe } from "@/lib/recipes";
import { mealKey } from "@/lib/pantry";
import { addPersonToMeal, presenceKey, type Presence, type WeekView } from "@/lib/weeks";
import type { HouseholdState } from "@/lib/state";
import { WEEK_ROWS } from "@/lib/week-order";
import { t, type DictKey } from "@/lib/i18n";

const MEAL_ICON: Record<string, string> = {
  breakfast: "☕", lunch: "🍽️", dinner: "🌙",
};
const firstName = (name: string) =>
  (name || "—").replace(/\s*\(demo\)/i, "").split(" ")[0];

interface Move { day: number; meal: MealType; personIds: string[]; dish: string }

export default function WeekGrid({ locale, state, slots, update, onSelect, skipped, eaten, onEaten }: {
  locale: Locale; state: WeekView;
  /** ingredients the recipes are made without */
  skipped: Set<string>;
  /** set only for the current week */
  eaten?: Record<string, unknown>; onEaten: (day: number, meal: MealType) => void; slots: PlanSlot[];
  update: (fn: (s: WeekView) => WeekView) => void;
  onSelect: (slot: PlanSlot) => void;
}) {
  const today = todayIndex();
  const { lots } = stockLots(state.inventory);
  const [dragging, setDragging] = useState<Move | null>(null);
  const [activeMeal, setActiveMeal] = useState(2); // dinner
  const [undo, setUndo] = useState<{ slots: PlanSlot[]; weekPresence: Presence } | null>(null);
  const remember = () => setUndo({ slots, weekPresence: state.weekPresence });
  const present = (day: number, meal: MealType, personId: string, value: boolean, st: WeekView) =>
    ({ ...st.weekPresence, [presenceKey(day, meal, personId)]: value });
  const [message, setMessage] = useState("");
  const [pinning, setPinning] = useState<{ day: number; meal: MealType } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // a quick swipe scrolls; holding still for a moment picks the card up
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const offsetOf = (i: number) => {
    const cell = (n: number) => scroller.current?.querySelector<HTMLElement>(`[data-testid="grid-cell-${WEEK_MEALS[n]}-0"]`);
    return (cell(i)?.offsetLeft ?? 0) - (cell(0)?.offsetLeft ?? 0);
  };
  const showMeal = (i: number) => {
    scroller.current?.scrollTo({ left: offsetOf(i), behavior: "smooth" });
    setActiveMeal(i);
  };
  // open on dinner
  useEffect(() => {
    scroller.current?.scrollTo({ left: offsetOf(2), behavior: "instant" });
  }, []);
  const syncActive = () => {
    const el = scroller.current;
    if (!el) return;
    const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
    let best = 0;
    for (const i of [1, 2]) {
      if (Math.abs(offsetOf(i) - el.scrollLeft) < Math.abs(offsetOf(best) - el.scrollLeft)) best = i;
    }
    setActiveMeal(atEnd ? 2 : best);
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

  const onTogglePin = (day: number, meal: MealType, personIds: string[]) => {
    remember();
    update((st) => ({ ...st, accepted: false, slots: toggleVariantPin(slots, day, meal, personIds) }));
  };

  const onAddEater = (day: number, meal: MealType, personIds: string[], recipeId: string, person: Person) => {
    const recipe = recipeById(recipeId);
    const warnings = recipe ? manualDishWarnings(recipe, [person], slots, state.persons) : [];
    if (warnings.length && !window.confirm(t(locale, "pin.warning", {
      rules: warnings.map((w) => t(locale, `pin.warn.${w}` as DictKey)).join(", "),
    }))) return;
    remember();
    update((st) => ({ ...st, accepted: false, weekPresence: present(day, meal, person.id, true, st),
      slots: addEater(slots, state.persons, day, meal, personIds, person.id) }));
  };

  const onRemoveEater = (day: number, meal: MealType, personIds: string[], personId: string) => {
    remember();
    setMessage("");
    update((st) => ({ ...st, accepted: false, weekPresence: present(day, meal, personId, false, st),
      slots: removeEater(slots, state.persons, day, meal, personIds, personId) }));
  };

  // breakfasts and fixed meals have no dish of their own: only presence changes
  const onPresence = (day: number, meal: MealType, personId: string, value: boolean) => {
    remember();
    setMessage("");
    update((st) => ({ ...st, accepted: false, weekPresence: present(day, meal, personId, value, st) }));
  };
  const onAddToEmpty = (day: number, meal: MealType, personId: string) => {
    remember();
    setMessage("");
    update((st) => ({ ...addPersonToMeal(st, day, meal, personId), accepted: false }));
  };

  return (
    <div className="mt-4">
      <nav aria-label={t(locale, "app.week")}
        className="sticky top-0 z-30 -mx-4 flex gap-1.5 bg-cream px-4 py-2 lg:hidden">
        {WEEK_MEALS.map((meal, i) => (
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
          <div className="grid grid-cols-[repeat(3,85vw)] gap-2 sm:grid-cols-[repeat(3,320px)] lg:grid-cols-[8rem_minmax(0,2fr)_minmax(0,3fr)_minmax(0,3fr)]">
            <span className="hidden lg:block" />
            {WEEK_MEALS.map((meal, i) => (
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
                  <span className="block font-body text-xs font-semibold text-ink/55">
                    {t(locale, "week.dayPrep", { n: dayPreparations(slots.filter((x) => meals.includes(x.meal)), day) })}
                  </span>
                </h3>
                {WEEK_MEALS.map((meal) => {
                  if (!meals.includes(meal)) return <span key={meal} />;
                  const slot = slots.find((x) => x.day === day && x.meal === meal);
                  return (
                    <WeekCell key={meal} locale={locale} day={day} meal={meal}
                      today={day === today} slot={slot} slots={slots}
                      fixed={state.fixedMeals.find((f) => f.id === slot?.fixedMealId)}
                      persons={state.persons} dragging={dragging}
                      onSelect={onSelect} onTogglePin={onTogglePin} onAddEater={onAddEater}
                      onRemoveEater={onRemoveEater} onPresence={onPresence} onAddToEmpty={onAddToEmpty}
                      onPin={(d, m) => setPinning({ day: d, meal: m })} skipped={skipped} lots={lots}
                      eaten={eaten ? Boolean(eaten[mealKey(day, meal)]) : undefined}
                      onEaten={() => { setUndo(null); onEaten(day, meal); }} />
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

      {pinning && (
        <PinDishDialog locale={locale} state={state} slots={slots}
          day={pinning.day} meal={pinning.meal}
          onCancel={() => setPinning(null)}
          onDone={(nextSlots, newRecipe) => {
            remember();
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

function WeekCell({ locale, day, meal, today, slot, slots, fixed, persons, dragging, onSelect, onTogglePin, onAddEater, onRemoveEater, onPresence, onAddToEmpty, onPin, skipped, eaten, onEaten, lots }: {
  lots: ReturnType<typeof stockLots>["lots"];
  skipped: Set<string>; eaten: boolean | undefined; onEaten: () => void;
  locale: Locale; day: number; meal: MealType; today: boolean;
  slot: PlanSlot | undefined; slots: PlanSlot[];
  fixed: FixedMeal | undefined; persons: Person[]; dragging: Move | null;
  onSelect: (slot: PlanSlot) => void;
  onTogglePin: (day: number, meal: MealType, personIds: string[]) => void;
  onPin: (day: number, meal: MealType) => void;
  onRemoveEater: (day: number, meal: MealType, personIds: string[], personId: string) => void;
  onPresence: (day: number, meal: MealType, personId: string, value: boolean) => void;
  onAddToEmpty: (day: number, meal: MealType, personId: string) => void;
  onAddEater: (day: number, meal: MealType, personIds: string[], recipeId: string, person: Person) => void;
}) {
  const [adding, setAdding] = useState<string | null>(null);
  const { setNodeRef, isOver } = useDroppable({ id: `${day}-${meal}`, data: { day, meal } });
  const variants = slot ? slotVariants(slot, persons) : [];
  const present = presentPersons(persons, day, meal);
  const target = dragging && dragging.meal === meal && dragging.day !== day;
  const absent = persons.filter((p) => !present.some((x) => x.id === p.id));
  return (
    <div ref={setNodeRef}
      data-testid={`grid-cell-${meal}-${day}`}
      className={`snap-start rounded-2xl p-2 ${
        target && isOver ? "bg-olive/25 ring-4 ring-terracotta"
          : target ? "bg-olive/10 ring-2 ring-olive"
            : "bg-white/70 ring-1 ring-sand"}`}>
      <div className={`mb-1.5 px-0.5 text-sm font-bold lg:hidden ${today ? "text-terracotta" : "text-deepgreen"}`}>
        {t(locale, `day.${day}` as DictKey)}{today && ` · ${t(locale, "week.today")}`}
      </div>
      {slot?.fixedBreakfast && present.length ? (
        <div className="space-y-1">
          {present.map((p) => (
            <div key={p.id} className="rounded-xl bg-parchment/80 px-2.5 py-1.5 text-sm">
              <RemoveChip locale={locale} name={firstName(p.name)} onClick={() => onPresence(day, meal, p.id, false)} />
              <span className="ml-1.5">{t(locale, `breakfast.${p.breakfast?.preset ?? "milkCereals"}` as DictKey)}</span>
              <span className="ml-1 font-bold text-olive">📌</span>
            </div>
          ))}
          <AddPerson label={t(locale, "week.addEater")} people={absent}
            onAdd={(id) => onPresence(day, meal, id, true)} />
        </div>
      ) : fixed ? (
        <div className="rounded-xl bg-parchment px-2.5 py-2.5">
          <span className="font-semibold">
            {t(locale, `fixed.${fixed.preset}` as DictKey)}
          </span>
          <span className="ml-1.5 text-xs font-bold text-olive">
            {t(locale, "fixed.badge")}
          </span>
          <div className="mt-1 flex flex-wrap gap-1">
            {present.map((p) => (
              <RemoveChip key={p.id} locale={locale} name={firstName(p.name)}
                onClick={() => onPresence(day, meal, p.id, false)} />
            ))}
          </div>
          <AddPerson label={t(locale, "week.addEater")} people={absent}
            onAdd={(id) => onPresence(day, meal, id, true)} />
        </div>
      ) : !slot || slot.skipped || !variants.length || slot.fixedBreakfast ? (
        <div className="px-2.5 py-1.5 text-sm text-ink/50">
          {t(locale, "meal.out")}
          <AddPerson label={t(locale, "week.addPerson")} people={persons}
            onAdd={(id) => slot?.fixedBreakfast ? onPresence(day, meal, id, true) : onAddToEmpty(day, meal, id)} />
        </div>
      ) : (
        <div className="grid gap-1.5 lg:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
          {variants.map((variant) => {
            const recipe = recipeById(variant.recipeId);
            const eaters = variant.personIds
              .map((id) => firstName(persons.find((p) => p.id === id)?.name ?? "—"))
              .join(" + ");
            const movable = meal !== "breakfast" && !variant.leftover;
            const move: Move = {
              day, meal, personIds: variant.personIds,
              dish: recipe?.names[locale] ?? "",
            };
            return (
              <DishCard key={variant.personIds.join("-")} move={move} disabled={!movable}
                className={`select-none rounded-xl px-2.5 pb-1 pt-2 ${
                  variant.manual
                    ? "bg-parchment ring-2 ring-terracotta"
                    : variant.leftover
                      ? "bg-olive/10 ring-1 ring-olive/40"
                      : "bg-parchment/80 ring-1 ring-sand"}`}>
                {meal === "breakfast" ? (
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-deepgreen">{eaters}</span>
                ) : (
                  <div className="mb-1 flex flex-wrap gap-1"
                    onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
                    {variant.personIds.map((id) => (
                      <RemoveChip key={id} locale={locale}
                        name={firstName(persons.find((p) => p.id === id)?.name ?? "—")}
                        onClick={() => onRemoveEater(day, meal, variant.personIds, id)} />
                    ))}
                  </div>
                )}
                <button className="block w-full text-left"
                  onClick={() => onSelect(slot)}>
                  <span className="block font-semibold leading-snug">
                    {recipe?.names[locale] ?? "—"}
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-1 text-[10px] font-bold">
                    {recipe && !variant.leftover && (() => {
                      const needed = recipe.ingredients.filter((i) => !STAPLE_IDS.has(i.id));
                      const n = needed.filter((i) => lotsCovering(lots, i.id).some((l) => l.remaining > 0)).length;
                      return n > 0 && (
                        <span className="rounded-full bg-white px-1.5 py-0.5 text-olive ring-1 ring-sand">
                          🏠 {t(locale, "meal.fromHome", { n, m: needed.length })}
                        </span>
                      );
                    })()}
                    {recipe?.ingredients.filter((i) => skipped.has(i.id)).map((i) => (
                      <span key={i.id} className="rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-900">
                        {t(locale, "meal.without", { item: ingredientById.get(i.id)?.names[locale] ?? i.id })}
                      </span>
                    ))}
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
                {meal !== "breakfast" && (() => {
                  const others = persons.filter((p) => !variant.personIds.includes(p.id));
                  const key = variant.personIds.join("-");
                  if (!others.length) return null;
                  return (
                    <div className="mt-1 flex flex-wrap justify-center gap-1"
                      onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
                      {adding === key ? others.map((p) => (
                        <button key={p.id} type="button" className="chip min-h-11 px-3 text-sm"
                          onClick={() => { setAdding(null); onAddEater(day, meal, variant.personIds, variant.recipeId, p); }}>
                          + {firstName(p.name)}
                        </button>
                      )) : (
                        <button type="button" className="min-h-9 px-2 text-xs font-bold text-olive underline-offset-4 hover:underline"
                          onClick={() => setAdding(key)}>
                          + {t(locale, "week.addEater")}
                        </button>
                      )}
                    </div>
                  );
                })()}
                {meal !== "breakfast" && !variant.leftover && (
                  <div className="flex justify-center">
                    <LockButton locale={locale} locked={Boolean(variant.manual)}
                      dish={recipe?.names[locale] ?? ""}
                      onToggle={() => onTogglePin(day, meal, variant.personIds)} />
                  </div>
                )}
              </DishCard>
            );
          })}
        </div>
      )}
      {meal !== "breakfast" && eaten !== undefined && slot && !slot.skipped && (fixed || variants.length > 0) && (
        <button type="button" aria-pressed={eaten} onClick={onEaten}
          className={`mt-1.5 min-h-11 w-full rounded-full px-3 text-sm font-bold ring-1 ${
            eaten ? "bg-deepgreen text-cream ring-deepgreen" : "bg-white text-deepgreen ring-olive"}`}>
          {eaten ? "✓ " : ""}{t(locale, "meal.eaten")}
        </button>
      )}
      {meal !== "breakfast" && !fixed && !eaten && (
        <button className="chip mt-1.5 min-h-11 px-3 text-sm"
          onClick={() => onPin(day, meal)}>
          {t(locale, "pin.add")}
        </button>
      )}
    </div>
  );
}

function RemoveChip({ locale, name, onClick }: { locale: Locale; name: string; onClick: () => void }) {
  return (
    <button type="button"
      className="min-h-9 rounded-full bg-white/80 px-2.5 text-xs font-bold uppercase tracking-wide text-deepgreen ring-1 ring-sand"
      aria-label={t(locale, "week.removeEater", { name })} title={t(locale, "week.removeEater", { name })}
      onClick={onClick}>
      {name} <span aria-hidden="true" className="text-clay">✕</span>
    </button>
  );
}

/** "+ …" that opens into one button per person. */
function AddPerson({ label, people, onAdd }: {
  label: string; people: Person[]; onAdd: (personId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!people.length) return null;
  return (
    <div className="mt-1 flex flex-wrap justify-center gap-1">
      {open ? people.map((p) => (
        <button key={p.id} type="button" className="chip min-h-11 px-3 text-sm"
          onClick={() => { setOpen(false); onAdd(p.id); }}>
          + {firstName(p.name)}
        </button>
      )) : (
        <button type="button" className="min-h-9 px-2 text-xs font-bold text-olive underline-offset-4 hover:underline"
          onClick={() => setOpen(true)}>
          + {label}
        </button>
      )}
    </div>
  );
}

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
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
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

const quickDishId = () => `custom-${Math.random().toString(36).slice(2, 10)}`;

function PinDishDialog({ locale, state, slots, day, meal, onCancel, onDone }: {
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
