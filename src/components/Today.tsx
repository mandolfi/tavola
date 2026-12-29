"use client";
// The one thing to do now.
import { recipeById, slotVariants, type Locale, type PlanSlot } from "@/lib/core";
import { t, type DictKey } from "@/lib/i18n";
import { todayStep } from "@/lib/today";
import { todayIndex } from "@/lib/week-nav";
import { weekPersons } from "@/lib/weeks";
import type { HouseholdState } from "@/lib/state";
import Arrival from "./Arrival";

export default function Today({ locale, state, currentSlots, nextSlots, update, onPlan, onApprove, onList, onClose }: {
  locale: Locale; state: HouseholdState; currentSlots: PlanSlot[]; nextSlots: PlanSlot[];
  update: (fn: (s: HouseholdState) => HouseholdState) => void;
  onPlan: () => void; onApprove: () => void; onList: () => void; onClose: () => void;
}) {
  const step = todayStep(state);
  const today = todayIndex();
  const persons = weekPersons(state.persons, state.presence);
  const slot = currentSlots.find((s) => s.day === today && s.meal === "dinner");
  const fixed = state.fixedMeals.find((f) => f.id === slot?.fixedMealId);
  const tonight = fixed ? t(locale, `fixed.${fixed.preset}` as DictKey)
    : slot && !slot.skipped
      ? [...new Set(slotVariants(slot, persons).map((v) => recipeById(v.recipeId)?.names[locale]).filter(Boolean))].join(" · ")
      : "";
  const action = step === "plan" ? { label: "today.plan", run: onPlan }
    : step === "approve" ? { label: "today.approve", run: onApprove }
    : step === "shop" ? { label: "today.list", run: onList } : null;
  return (
    <section className="mx-auto mt-4 max-w-xl">
      {tonight && (
        <div className="card p-5">
          <p className="text-sm font-bold uppercase tracking-wide text-olive">{t(locale, "today.tonight")}</p>
          <p className="font-display text-2xl text-deepgreen">{tonight}</p>
        </div>
      )}
      {step === "arrival"
        ? <Arrival locale={locale} state={state} slots={nextSlots.length ? nextSlots : currentSlots} update={update} />
        : action && (
          <button className="btn-primary mt-6 w-full !py-5 font-display text-xl" onClick={action.run}>
            {t(locale, action.label as DictKey)}
          </button>
        )}
      {state.nextSlots.length > 0 && (
        <button className="btn-ghost mt-3 w-full" onClick={onClose}>✓ {t(locale, "week.close")}</button>
      )}
    </section>
  );
}
