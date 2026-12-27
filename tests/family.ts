import { initialState, person } from "@/lib/state";

/** Invented household for the tests. */
export const family = () => ({
  ...initialState(),
  people: [person("a", "A"), person("b", "B"), person("c", "C", 0.6), person("d", "D", 0.6)],
});
