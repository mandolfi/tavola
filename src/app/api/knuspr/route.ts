import { NextResponse } from "next/server";
import { searchKnuspr } from "@/lib/knuspr";

export const maxDuration = 60;

const failed = () => NextResponse.json({ error: "knuspr_failed" }, { status: 502 });

/** GET ?q= — one search, public catalog data. */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ candidates: [] });
  try {
    return NextResponse.json({ candidates: await searchKnuspr(q) });
  } catch { return failed(); }
}

/** POST {items:[{key, searchTermDe}]} — one spaced search per shopping line. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { items?: unknown };
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 80)
    .map((raw) => raw as { key?: unknown; searchTermDe?: unknown; department?: unknown })
    .map((i) => ({ key: String(i.key ?? ""), term: String(i.searchTermDe ?? "").slice(0, 80), department: String(i.department ?? "") }))
    .filter((i) => i.key && i.term);
  const lines: { key: string; candidates: Awaited<ReturnType<typeof searchKnuspr>> }[] = [];
  let errors = 0;
  for (const [index, item] of items.entries()) {
    if (index > 0) await new Promise((r) => setTimeout(r, 150));
    try {
      lines.push({ key: item.key, candidates: await searchKnuspr(item.term, item.department) });
    } catch {
      lines.push({ key: item.key, candidates: [] });
      if (++errors >= 3 && errors === index + 1) return failed();
    }
  }
  return errors && errors === items.length ? failed() : NextResponse.json({ lines });
}
