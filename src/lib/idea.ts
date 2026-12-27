import { ingredientById, INGREDIENTS } from "./ingredients";
import { TAGS, type Dish, type State, type Tag } from "./types";

/** Text to paste into any AI chat. No names, no network call from the app. */
export function ideaPrompt(state: State, request: string): string {
  const home = state.pantry.map((i) => `${i.name} ${i.qty}${ingredientById.get(i.ingredient ?? "")?.unit ?? ""}${i.useBy ? ` (entro ${i.useBy})` : ""}`);
  const avoid = state.people.map((p, n) => {
    const list = [...p.dislikes.map((d) => ingredientById.get(d)?.names.it ?? d), ...p.allergies];
    return list.length ? `persona ${n + 1}: ${list.join(", ")}` : "";
  }).filter(Boolean);
  return [
    "Proponimi UNA cena per la famiglia.",
    `Persone a tavola: ${state.people.length}. Al massimo ${state.rules.maxMinutes} minuti ai fornelli.`,
    home.length ? `In casa: ${home.join("; ")}.` : "",
    avoid.length ? `Da evitare. ${avoid.join("; ")}.` : "",
    request.trim() ? `Richiesta: ${request.trim()}` : "",
    "Rispondi SOLO con un blocco JSON così:",
    `{"name":"...","minutes":25,"tags":["veg"],"ingredients":[{"id":"zucchini","qty":150}],"recipe":"2-4 frasi"}`,
    `tags possibili: ${TAGS.join(", ")}. qty = per un adulto, nell'unità indicata.`,
    `id possibili (unità): ${INGREDIENTS.map((i) => `${i.id}(${i.unit})`).join(", ")}.`,
  ].filter(Boolean).join("\n");
}

/** Read the pasted answer. Unknown ingredients and tags are dropped. */
export function parseIdea(text: string, id: string): Dish | null {
  try {
    const raw = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Record<string, unknown>;
    const name = String(raw.name ?? "").trim().slice(0, 80);
    const ingredients = (Array.isArray(raw.ingredients) ? raw.ingredients : [])
      .map((a: { id?: unknown; qty?: unknown }) => ({ id: String(a?.id), qty: Number(a?.qty) }))
      .filter((a) => ingredientById.has(a.id) && a.qty > 0);
    if (!name || !ingredients.length) return null;
    return {
      id, name, ingredients,
      tags: (Array.isArray(raw.tags) ? raw.tags : []).filter((t): t is Tag => TAGS.includes(t as Tag)),
      minutes: Number(raw.minutes) > 0 ? Number(raw.minutes) : 30,
      notFor: [], keeps: false, status: "new", recipe: String(raw.recipe ?? "").slice(0, 600),
    };
  } catch {
    return null;
  }
}
