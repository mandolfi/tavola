"use client";
import { useMemo, useState } from "react";
import { generatePlan, objectiveAvailable, planTotals, sharedBaseIngredients, slotVariants, type Locale, type Objective } from "@/lib/core";
import { RECIPES, ingredientById } from "@/lib/recipes";
import { demoState } from "@/lib/state";
import { t, type DictKey } from "@/lib/i18n";

const OBJECTIVES: Objective[] = ["zeroWaste", "lowCost", "lowCal", "balanced", "quick"];

export default function DemoPlanner({ locale }: { locale: Locale }) {
  const [objective, setObjective] = useState<Objective>("zeroWaste");
  const demo = useMemo(() => demoState(), []);
  const slots = useMemo(
    () => generatePlan({
      persons: demo.persons, inventory: demo.inventory,
      settings: { ...demo.settings, objective, seed: 11 }, fixedMeals: demo.fixedMeals,
    }),
    [demo, objective],
  );
  const totals = useMemo(() => planTotals(slots, demo.persons, demo.inventory, demo.fixedMeals), [slots, demo]);
  const recipeName = (id: string | null) => RECIPES.find((r) => r.id === id)?.names[locale] ?? "—";
  const firstName = (name: string) => name.replace(/\s*\(demo\)/i, "").split(" ")[0];

  return (
    <div className="card p-5 sm:p-8" data-testid="demo-planner">
      <h2 className="font-display text-3xl text-deepgreen">{t(locale, "demo.title")}</h2>
      <p className="mt-2 max-w-2xl text-ink/75">{t(locale, "demo.sub")}</p>
      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label={t(locale, "demo.title")}>
        {OBJECTIVES.map((o) => (
          <button key={o} onClick={() => setObjective(o)} disabled={!objectiveAvailable(o)}
            title={!objectiveAvailable(o) ? t(locale, "objective.unavailable") : undefined}
            className={`chip ${objective === o ? "chip-on" : ""} disabled:cursor-not-allowed disabled:opacity-45`} aria-pressed={objective === o}>
            {t(locale, `objective.${o}` as DictKey)}
          </button>
        ))}
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-parchment p-4">
          <div className="text-sm text-ink/60">{t(locale, "demo.total")}</div>
          <div className="font-display text-3xl text-terracotta" data-testid="demo-total">{totals.preparations}</div>
        </div>
        <div className="rounded-2xl bg-parchment p-4">
          <div className="text-sm text-ink/60">{t(locale, "demo.kcal")}</div>
          <div className="font-display text-3xl text-deepgreen" data-testid="demo-kcal">{totals.vegetarianDinners}</div>
        </div>
        <div className="rounded-2xl bg-parchment p-4">
          <div className="text-sm text-ink/60">{t(locale, "demo.leftovers")}</div>
          <div className="font-display text-3xl text-deepgreen">{totals.leftoverMeals}</div>
        </div>
        <div className="rounded-2xl bg-parchment p-4">
          <div className="text-sm text-ink/60">{t(locale, "demo.veg")}</div>
          <div className="font-display text-3xl text-deepgreen">{totals.vegetarianDinners}</div>
        </div>
      </div>
      <div className="mt-6 grid gap-3 md:grid-cols-7">
        {[0, 1, 2, 3, 4, 5, 6].map((day) => (
          <div key={day} className="rounded-2xl bg-white p-3 ring-1 ring-sand">
            <div className="text-xs font-bold uppercase tracking-wide text-olive">
              {t(locale, `day.${day}` as DictKey)}
            </div>
            {(["lunch", "dinner"] as const).map((meal) => {
              const slot = slots.find((s) => s.day === day && s.meal === meal);
              return (
                <div key={meal} className="mt-2">
                  <div className="text-[11px] uppercase text-ink/50">{t(locale, `meal.${meal}` as DictKey)}</div>
                  {slot && !slot.skipped && slotVariants(slot, demo.persons).length ? (
                    <div className="space-y-0.5 text-sm font-medium leading-snug">
                      {slotVariants(slot, demo.persons).map((v) => (
                        <div key={v.personIds.join("-")}>
                          <span className="font-bold text-deepgreen">
                            {v.personIds.map((id) => firstName(demo.persons.find((p) => p.id === id)?.name ?? "—")).join(" + ")}:
                          </span>{" "}
                          {recipeName(v.recipeId)}{v.leftover ? ` · ${t(locale, "meal.leftover")}` : ""}
                        </div>
                      ))}
                      {sharedBaseIngredients(slot, demo.persons).length > 0 && (
                        <div className="text-xs font-semibold text-olive">
                          {t(locale, "meal.sharedBase", {
                            items: sharedBaseIngredients(slot, demo.persons)
                              .map((id) => ingredientById.get(id)?.names[locale] ?? id).join(" + "),
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-sm font-medium leading-snug">
                      {slot?.skipped ? t(locale, "meal.out") : recipeName(slot?.recipeId ?? null)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm text-ink/55">{t(locale, "demo.estimated")} {t(locale, "objective.unavailable")}</p>
    </div>
  );
}
