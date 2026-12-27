import { NextResponse } from "next/server";
import {
  THEMEALDB_CATEGORIES, mapMeal, type TheMealDbMeal,
} from "@/lib/themealdb";
import type { Recipe } from "@/lib/recipes";

/**
 * TheMealDB proxy with prudent in-memory cache (12h) and timeout.
 * Key from THEMEALDB_API_KEY; default "1" is TheMealDB's public test key
 * for development/education — a public release needs a supporter key.
 * On any failure returns an empty list: the client falls back to the
 * local recipe catalogue, the app never breaks because of this API.
 */
export const dynamic = "force-dynamic";

const PER_CATEGORY = 12;
const CACHE_MS = 12 * 60 * 60 * 1000;
let cache: { at: number; recipes: Recipe[]; stats: object } | null = null;

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(5000),
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`TheMealDB ${res.status}`);
  return res.json();
}

export async function GET() {
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return NextResponse.json({ recipes: cache.recipes, stats: cache.stats, cached: true });
  }
  const key = process.env.THEMEALDB_API_KEY?.trim() || "1";
  const base = `https://www.themealdb.com/api/json/v1/${key}`;
  try {
    const lists = await Promise.all(THEMEALDB_CATEGORIES.map(async (cat) => {
      const data = await fetchJson(`${base}/filter.php?c=${cat}`) as {
        meals?: { idMeal: string }[] | null;
      };
      return (data.meals ?? []).slice(0, PER_CATEGORY).map((m) => m.idMeal);
    }));
    const ids = [...new Set(lists.flat())];
    const meals: TheMealDbMeal[] = [];
    for (let i = 0; i < ids.length; i += 10) {
      const batch = await Promise.all(ids.slice(i, i + 10).map(async (id) => {
        const data = await fetchJson(`${base}/lookup.php?i=${id}`) as {
          meals?: TheMealDbMeal[] | null;
        };
        return data.meals?.[0] ?? null;
      }));
      meals.push(...batch.filter((m): m is TheMealDbMeal => !!m));
    }
    const mapped = meals.map(mapMeal).filter((m) => m !== null);
    const recipes = mapped.map((m) => m.recipe);
    const stats = {
      fetched: meals.length,
      mappedRecipes: recipes.length,
      ingredientMappingPct: mapped.length
        ? Math.round(100 * mapped.reduce((a, m) => a + m.mapped, 0)
          / Math.max(1, mapped.reduce((a, m) => a + m.total, 0)))
        : 0,
      testKey: key === "1",
    };
    cache = { at: Date.now(), recipes, stats };
    return NextResponse.json({ recipes, stats, cached: false });
  } catch {
    // Fallback: local catalogue only. Never break the planner.
    return NextResponse.json({ recipes: [], stats: { fetched: 0, mappedRecipes: 0 }, cached: false });
  }
}
