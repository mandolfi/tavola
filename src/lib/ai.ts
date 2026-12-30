// Reading photos with Claude: through Vercel AI Gateway (our credit) or with the family's own key.
import Anthropic from "@anthropic-ai/sdk";
import { getVercelOidcToken } from "@vercel/oidc";
import { MODEL_CHOICES } from "./ai-models";
import { CATALOG } from "./catalog";
import type { Locale } from "./core";
import { HOW_TO_READ, mergeSeen, readSeen, SEEN_SCHEMA, type Seen } from "./photo-inventory";

export const MODELS = MODEL_CHOICES;
export type ModelId = (typeof MODELS)[number]["id"];
export const modelFor = (id?: string | null) => MODELS.find((m) => m.id === id) ?? MODELS[0];
export const usdFor = (id: string, inputTokens: number, outputTokens: number) => {
  const m = modelFor(id);
  return (inputTokens * m.inUsd + outputTokens * m.outUsd) / 1_000_000;
};

export type Mode = "included" | "own" | "claude";

/** Why a reading is refused before it starts; null when it may run. Amounts in USD, this month. */
export function overLimit(x: {
  mode: Mode; limitUsd: number | null; spent: number; spentIncluded: number; allIncluded: number;
  capHousehold?: number; capAll?: number;
}): "limit_own" | "limit_included" | null {
  if (x.limitUsd !== null && x.spent >= x.limitUsd) return "limit_own";
  // the app's own credit is protected: anyone can register
  if (x.mode === "included" && (x.spentIncluded >= (x.capHousehold ?? 2) || x.allIncluded >= (x.capAll ?? 10)))
    return "limit_included";
  return null;
}

export interface Photo { media: "image/jpeg" | "image/png" | "image/webp"; data: string }

export async function readPhotos(input: { photos: Photo[]; model: ModelId; locale: Locale; ownKey?: string }) {
  const model = modelFor(input.model);
  const client = input.ownKey
    ? new Anthropic({ apiKey: input.ownKey })
    : new Anthropic({ apiKey: await getVercelOidcToken(), baseURL: "https://ai-gateway.vercel.sh" });
  const language = { it: "Italian", de: "German", en: "English" }[input.locale];
  const response = await client.messages.create({
    model: input.ownKey ? model.id : model.gateway,
    max_tokens: 12000,
    system: `${HOW_TO_READ} Write each name in ${language}. ingredientId: the id from this list when the food is in it, otherwise "".\n`
      + CATALOG.map((c) => `${c.id}=${c.names[input.locale]}`).join(";"),
    output_config: { effort: "low", format: { type: "json_schema", schema: SEEN_SCHEMA as unknown as Record<string, unknown> } },
    messages: [{
      role: "user",
      content: [
        ...input.photos.map((p) => ({ type: "image" as const, source: { type: "base64" as const, media_type: p.media, data: p.data } })),
        { type: "text" as const, text: "Make the inventory of these photos." },
      ],
    }],
  });
  const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let items: Seen[] | null = null;
  try {
    items = mergeSeen(readSeen((JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { items?: unknown }).items));
  } catch { /* cut off or refused: the cost is still recorded by the caller */ }
  return { items, ...usage, usd: usdFor(model.id, usage.inputTokens, usage.outputTokens) };
}
