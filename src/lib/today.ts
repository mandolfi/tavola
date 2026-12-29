// The one thing to do now.
import type { HouseholdState } from "./state";

export type Step = "arrival" | "plan" | "approve" | "shop";

export function todayStep(state: HouseholdState): Step {
  if (state.order) return "arrival";
  if (!state.nextSlots.length) return "plan";
  return state.accepted ? "shop" : "approve";
}
