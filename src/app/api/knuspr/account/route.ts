import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/server";
import { sql } from "@/lib/db";
import { householdForUser } from "@/lib/server-household";
import { decryptToken, encryptToken, picnicEncryptionConfigured as encryptionConfigured } from "@/lib/picnic";
import {
  addToKnusprCart, codeFromAddress, finishLogin, freshTokens, startLogin, type KnusprTokens,
} from "@/lib/knuspr-cart";

// Knuspr account of a household. Tokens are stored AES-256-GCM encrypted.
// The password is only ever typed on Knuspr's own login page.

async function context() {
  const user = await getSessionUser();
  if (!user || !sql || !encryptionConfigured()) return null;
  const household = await householdForUser(user.id);
  if (!household) return null;
  await sql`
    create table if not exists knuspr_connections (
      household_id uuid primary key references households(id) on delete cascade,
      encrypted_tokens text, encrypted_pending text,
      updated_at timestamptz not null default now())`;
  await sql`alter table knuspr_connections enable row level security`;
  await sql`revoke all on table knuspr_connections from public`;
  return { household };
}

const disabled = () => NextResponse.json({ configured: false, connected: false }, { status: 501 });
const row = async (id: string) =>
  (await sql!`select encrypted_tokens, encrypted_pending from knuspr_connections where household_id = ${id}`)[0];

export async function GET() {
  const ctx = await context();
  if (!ctx) return disabled();
  const stored = await row(ctx.household.id);
  return NextResponse.json({ configured: true, connected: Boolean(stored?.encrypted_tokens) });
}

export async function DELETE() {
  const ctx = await context();
  if (!ctx) return disabled();
  await sql!`delete from knuspr_connections where household_id = ${ctx.household.id}`;
  return NextResponse.json({ ok: true, connected: false });
}

export async function POST(request: Request) {
  const ctx = await context();
  if (!ctx) return disabled();
  const id = ctx.household.id;
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const save = async (tokens: KnusprTokens) => sql!`
    insert into knuspr_connections (household_id, encrypted_tokens, encrypted_pending, updated_at)
    values (${id}, ${encryptToken(JSON.stringify(tokens))}, null, now())
    on conflict (household_id) do update set encrypted_tokens = excluded.encrypted_tokens,
      encrypted_pending = null, updated_at = now()`;
  try {
    if (body.action === "start") {
      const { url, pending } = await startLogin();
      await sql!`
        insert into knuspr_connections (household_id, encrypted_pending, updated_at)
        values (${id}, ${encryptToken(JSON.stringify(pending))}, now())
        on conflict (household_id) do update set encrypted_pending = excluded.encrypted_pending, updated_at = now()`;
      return NextResponse.json({ url });
    }
    if (body.action === "finish") {
      const stored = await row(id);
      if (!stored?.encrypted_pending) return NextResponse.json({ error: "start_first" }, { status: 409 });
      const pending = JSON.parse(decryptToken(String(stored.encrypted_pending)));
      const code = codeFromAddress(String(body.address ?? ""), pending.state);
      if (!code) return NextResponse.json({ error: "wrong_address" }, { status: 400 });
      await save(await finishLogin(pending, code));
      return NextResponse.json({ connected: true });
    }
    if (body.action === "add") {
      const stored = await row(id);
      if (!stored?.encrypted_tokens) return NextResponse.json({ error: "knuspr_not_connected" }, { status: 409 });
      const before = JSON.parse(decryptToken(String(stored.encrypted_tokens))) as KnusprTokens;
      const tokens = await freshTokens(before);
      if (tokens !== before) await save(tokens);
      const lines = (Array.isArray(body.selections) ? body.selections : []).slice(0, 80)
        .map((raw) => {
          const x = raw as { key?: unknown; productId?: unknown; packs?: unknown };
          return {
            key: String(x.key ?? ""), productId: String(x.productId ?? ""),
            packs: Math.max(1, Math.min(20, Math.round(Number(x.packs) || 1))),
          };
        })
        .filter((x) => x.key && /^\d+$/.test(x.productId));
      return NextResponse.json({ added: await addToKnusprCart(tokens.accessToken, lines) });
    }
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (error) {
    // codes only: never tokens or upstream payloads
    console.warn("knuspr account:", error instanceof Error ? error.message.slice(0, 120) : "failed");
    return NextResponse.json({ error: "knuspr_failed" }, { status: 502 });
  }
}
