"use client";
// What used to sit on every card: who eats, lock, choose a dish, keep a new idea.
import { useState } from "react";
import {
  addEater, recipeById, removeEater, slotVariants, toggleVariantPin, type Locale, type MealType, type PlanSlot,
} from "@/lib/core";
import { emptyCustomRecipe } from "@/lib/custom-recipes";
import { ingredientById } from "@/lib/recipes";
import { t } from "@/lib/i18n";
import { uid } from "@/lib/format";
import { addPersonToMeal, presenceKey, type WeekView } from "@/lib/weeks";
import { PinDishDialog } from "./WeekGrid";

const firstName = (name: string) => (name || "—").replace(/\s*\(demo\)/i, "").split(" ")[0];

export default function MealExtras({ locale, slot, view, updateWeek }: {
  locale: Locale; slot: PlanSlot; view: WeekView;
  updateWeek: (fn: (v: WeekView) => WeekView) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const { day, meal } = slot;
  const noDish = Boolean(slot.fixedMealId || slot.fixedBreakfast);
  const variants = slot.skipped || noDish ? [] : slotVariants(slot, view.persons);
  const eating = new Set(variants.flatMap((v) => v.personIds));
  const here = (id: string, value: boolean, v: WeekView) => ({ ...v.weekPresence, [presenceKey(day, meal as MealType, id)]: value });
  const chip = "chip min-h-11";

  const saveIdea = (recipeId: string) => updateWeek((v) => {
    const recipe = recipeById(recipeId)!;
    return { ...v, customRecipes: [...v.customRecipes, {
      ...emptyCustomRecipe(`custom-${uid()}`), name: recipe.names[locale], url: recipe.sourceUrl ?? "",
      ingredientsText: recipe.ingredients.map((i) => ingredientById.get(i.id)?.names[locale] ?? i.id).join(", "),
    }] };
  });

  return (
    <div className="mt-4 space-y-3">
      {(variants.length ? variants : [null]).map((variant) => {
        const recipe = recipeById(variant?.recipeId);
        const saved = recipe && view.customRecipes.some((r) => r.name.toLowerCase() === recipe.names[locale].toLowerCase());
        return (
          <div key={variant?.personIds.join("-") ?? "none"} className="rounded-2xl bg-parchment/70 p-3">
            {variants.length > 1 && <p className="mb-1 font-semibold text-deepgreen">{recipe?.names[locale]}</p>}
            <div className="flex flex-wrap gap-1.5">
              {view.persons.map((p) => {
                const on = variant ? variant.personIds.includes(p.id) : noDish && view.weekPresence[presenceKey(day, meal as MealType, p.id)] !== false;
                // someone already eating the other dish is moved there first
                if (!on && eating.has(p.id)) return null;
                return (
                  <button key={p.id} type="button" aria-pressed={on} className={`${chip} ${on ? "chip-on" : ""}`}
                    onClick={() => updateWeek((v) => {
                      if (noDish) return { ...v, accepted: false, weekPresence: here(p.id, !on, v) };
                      if (!variant) return { ...addPersonToMeal(v, day, meal as MealType, p.id), accepted: false };
                      return { ...v, accepted: false, weekPresence: here(p.id, !on, v), slots: on
                        ? removeEater(v.slots, v.persons, day, meal as MealType, variant.personIds, p.id)
                        : addEater(v.slots, v.persons, day, meal as MealType, variant.personIds, p.id) };
                    })}>{firstName(p.name)}</button>
                );
              })}
            </div>
            {variant && !variant.leftover && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" aria-pressed={Boolean(variant.manual)} className={`${chip} ${variant.manual ? "chip-on" : ""}`}
                  onClick={() => updateWeek((v) => ({ ...v, slots: toggleVariantPin(v.slots, day, meal as MealType, variant.personIds) }))}>
                  🔒 {t(locale, "meal.lock")}
                </button>
                {recipe && recipe.source !== "custom" && (
                  <button type="button" disabled={saved} className={chip} onClick={() => saveIdea(recipe.id)}>
                    {t(locale, saved ? "card.saved" : "card.save")}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!noDish && (
        <button type="button" className="btn-ghost w-full" onClick={() => setChoosing(true)}>{t(locale, "card.choose")}</button>
      )}
      {choosing && (
        <PinDishDialog locale={locale} state={view} slots={view.slots} day={day} meal={meal as MealType}
          onCancel={() => setChoosing(false)}
          onDone={(slots, recipe) => {
            updateWeek((v) => ({ ...v, accepted: false, slots, customRecipes: recipe ? [...v.customRecipes, recipe] : v.customRecipes }));
            setChoosing(false);
          }} />
      )}
    </div>
  );
}
