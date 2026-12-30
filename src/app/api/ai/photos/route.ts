import { NextResponse } from "next/server";
import { modelFor, overLimit, readPhotos, type Photo } from "@/lib/ai";
import { aiSettings, monthSpend, recordRun } from "@/lib/ai-store";
import { getSessionUser } from "@/lib/auth/server";
import { sql } from "@/lib/db";
import { decryptToken } from "@/lib/picnic";
import { householdForUser } from "@/lib/server-household";
import type { Locale } from "@/lib/core";

export const maxDuration = 180;

const MEDIA = ["image/jpeg", "image/png", "image/webp"];

export async function POST(request: Request) {
  const user = await getSessionUser();
  const h = user && sql ? await householdForUser(user.id) : null;
  if (!h) return NextResponse.json({ error: "not_configured" }, { status: 501 });
  const body = (await request.json().catch(() => ({}))) as { photos?: Photo[]; locale?: string };
  const photos = (Array.isArray(body.photos) ? body.photos : []).slice(0, 8)
    .filter((p) => MEDIA.includes(p?.media) && typeof p.data === "string" && p.data.length < 3_000_000);
  if (!photos.length) return NextResponse.json({ error: "no_photos" }, { status: 400 });

  const s = await aiSettings(h.id);
  if (s.mode === "claude") return NextResponse.json({ error: "mode_claude" }, { status: 409 });
  if (s.mode === "own" && !s.keyEnc) return NextResponse.json({ error: "no_key" }, { status: 409 });
  const over = overLimit({
    mode: s.mode, limitUsd: s.limitUsd, ...(await monthSpend(h.id)),
    capHousehold: Number(process.env.TAVOLA_AI_CAP_USD) || undefined,
    capAll: Number(process.env.TAVOLA_AI_TOTAL_CAP_USD) || undefined,
  });
  if (over) return NextResponse.json({ error: over }, { status: 429 });

  const model = modelFor(s.model).id;
  const locale = (["it", "de", "en"].find((l) => l === body.locale) ?? "it") as Locale;
  try {
    const run = await readPhotos({ photos, model, locale, ownKey: s.mode === "own" ? decryptToken(s.keyEnc!) : undefined });
    await recordRun(h.id, { mode: s.mode, model, inputTokens: run.inputTokens, outputTokens: run.outputTokens, usd: run.usd });
    if (!run.items) return NextResponse.json({ error: "unreadable" }, { status: 502 });
    return NextResponse.json({ items: run.items, usd: run.usd });
  } catch (error) {
    const e = error as { status?: number; message?: string };
    // never the key, the token or the photos in the log
    console.warn("ai photos:", s.mode, e.status ?? "", String(e.message ?? "").slice(0, 200));
    const refused = [401, 402, 403].includes(e.status ?? 0) || /credit|billing|payment/i.test(e.message ?? "");
    return NextResponse.json({ error: refused ? (s.mode === "own" ? "key_refused" : "gateway_off") : "failed" }, { status: 502 });
  }
}
