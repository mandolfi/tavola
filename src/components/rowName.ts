import { catalogById } from "@/lib/catalog";
import { ingredientById } from "@/lib/recipes";
import type { Locale } from "@/lib/core";

export const foodName = (locale: Locale, id: string | null, fallback: string) =>
  (id ? ingredientById.get(id)?.names[locale] ?? catalogById.get(id)?.names[locale] : null) ?? fallback;

export const rowName = (locale: Locale, row: { ingredientId: string | null; label: string | null; key: string }) =>
  row.label ?? foodName(locale, row.ingredientId, row.key);
