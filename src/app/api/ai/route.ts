import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { MODELS } from "@/lib/ai";
import { aiSettings, hashToken, monthSpend, newToken, saveAiSettings } from "@/lib/ai-store";
import { getSessionUser } from "@/lib/auth/server";
import { sql } from "@/lib/db";
import { encryptToken, picnicEncryptionConfigured as canEncrypt } from "@/lib/picnic";
import { householdForUser } from "@/lib/server-household";

async function household() {
  const user = await getSessionUser();
  if (!user || !sql) return null;
  return householdForUser(user.id);
}

async function view(id: string) {
  const s = await aiSettings(id);
  return {
    mode: s.mode, model: s.model ?? MODELS[0].id, limitUsd: s.limitUsd,
    keyLast4: s.keyLast4, hasToken: s.hasToken, spent: (await monthSpend(id)).spent,
  };
}

export async function GET() {
  const h = await household();
  if (!h) return NextResponse.json({ error: "not_configured" }, { status: 501 });
  return NextResponse.json(await view(h.id));
}

export async function POST(request: Request) {
  const h = await household();
  if (!h) return NextResponse.json({ error: "not_configured" }, { status: 501 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
  let token: string | undefined;
  switch (body.action) {
    case "mode": {
      if (!["included", "own", "claude"].includes(String(body.mode))) return bad("bad_request");
      await saveAiSettings(h.id, { mode: body.mode as "included" | "own" | "claude" });
      break;
    }
    case "model": {
      const limit = body.limitUsd === null || body.limitUsd === "" ? null : Number(String(body.limitUsd).replace(",", "."));
      if (!MODELS.some((m) => m.id === body.model) || (limit !== null && !(limit >= 0 && limit <= 1000))) return bad("bad_limit");
      await saveAiSettings(h.id, { model: String(body.model), limitUsd: limit });
      break;
    }
    case "key": {
      const key = String(body.key ?? "").trim();
      if (!/^sk-ant-[\w-]{20,300}$/.test(key) || !canEncrypt()) return bad("bad_key");
      // costs nothing and tells a wrong key apart at once
      try { await new Anthropic({ apiKey: key }).models.list({ limit: 1 }); } catch { return bad("bad_key"); }
      await saveAiSettings(h.id, { mode: "own", keyEnc: encryptToken(key), keyLast4: key.slice(-4) });
      break;
    }
    case "removeKey": await saveAiSettings(h.id, { keyEnc: null, keyLast4: null }); break;
    case "token": {
      // shown once; only its hash is kept, and a new one replaces the old
      token = newToken();
      await saveAiSettings(h.id, { mode: "claude", tokenHash: hashToken(token) });
      break;
    }
    case "revokeToken": await saveAiSettings(h.id, { tokenHash: null }); break;
    default: return bad("unknown_action");
  }
  return NextResponse.json({ ...(await view(h.id)), token });
}
