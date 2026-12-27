import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/server";
import { sql } from "@/lib/db";
import { householdForUser } from "@/lib/server-household";
import {
  addPicnicCart, createPicnicClient, decryptToken, encryptToken,
  isBlockedError, picnicEncryptionConfigured, previewPicnicCart,
  type PicnicCartItemInput,
} from "@/lib/picnic";

/**
 * Picnic account connection + real cart filling (CR20-21).
 * Password: received over HTTPS, used once for login, never stored/logged.
 * Only the Picnic auth token is persisted, AES-256-GCM encrypted.
 * Without session/DB/encryption key the feature reports disabled.
 */

async function ensureTable() {
  if (!sql) return;
  await sql`
    create table if not exists picnic_connections (
      household_id uuid primary key references households(id) on delete cascade,
      encrypted_token text not null,
      country_code text not null default 'DE',
      connected_by text not null,
      updated_at timestamptz not null default now()
    )`;
  await sql`alter table picnic_connections enable row level security`;
  await sql`revoke all on table picnic_connections from public`;
}

async function context() {
  const user = await getSessionUser();
  if (!user || !sql) return null;
  const household = await householdForUser(user.id);
  if (!household) return null;
  return { user, household };
}

function disabled(reason: string) {
  return NextResponse.json({ configured: false, connected: false, reason }, { status: 501 });
}

export async function GET() {
  if (!picnicEncryptionConfigured()) return disabled("encryption_key_missing");
  const ctx = await context();
  if (!ctx) return disabled("login_or_household_missing");
  await ensureTable();
  const rows = await sql!`
    select household_id, updated_at from picnic_connections
    where household_id = ${ctx.household.id}`;
  return NextResponse.json({
    configured: true,
    connected: rows.length > 0,
    updatedAt: rows[0]?.updated_at ?? null,
  });
}

export async function DELETE() {
  const ctx = await context();
  if (!ctx) return disabled("login_or_household_missing");
  await ensureTable();
  // Best-effort logout at Picnic, then always delete our token.
  try {
    const rows = await sql!`
      select encrypted_token from picnic_connections
      where household_id = ${ctx.household.id}`;
    if (rows[0]?.encrypted_token && picnicEncryptionConfigured()) {
      const client = await createPicnicClient(decryptToken(String(rows[0].encrypted_token)));
      await client.auth.logout().catch(() => null);
    }
  } catch { /* token deletion below still happens */ }
  await sql!`delete from picnic_connections where household_id = ${ctx.household.id}`;
  return NextResponse.json({ ok: true, connected: false });
}

export async function POST(request: Request) {
  if (!picnicEncryptionConfigured()) return disabled("encryption_key_missing");
  const ctx = await context();
  if (!ctx) return disabled("login_or_household_missing");
  await ensureTable();
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");

  try {
    if (action === "connect") {
      const email = String(body.email ?? "").trim();
      const password = String(body.password ?? "");
      const code = String(body.code ?? "").trim();
      if (!email || !password) {
        return NextResponse.json({ error: "credentials_missing" }, { status: 400 });
      }
      const client = await createPicnicClient();
      const login = await client.auth.login(email, password);
      let authKey = login.authKey;
      if (login.secondFactorAuthenticationRequired) {
        if (!code) {
          await client.auth.generate2FACode("SMS");
          return NextResponse.json({ needsCode: true });
        }
        authKey = (await client.auth.verify2FACode(code)).authKey;
      }
      await sql!`
        insert into picnic_connections (household_id, encrypted_token, country_code, connected_by, updated_at)
        values (${ctx.household.id}, ${encryptToken(authKey)}, 'DE', ${ctx.user.id}, now())
        on conflict (household_id)
        do update set encrypted_token = excluded.encrypted_token,
          connected_by = excluded.connected_by, updated_at = now()`;
      return NextResponse.json({ ok: true, connected: true });
    }

    if (action === "preview" || action === "add") {
      const rows = await sql!`
        select encrypted_token from picnic_connections
        where household_id = ${ctx.household.id}`;
      if (!rows[0]?.encrypted_token) {
        return NextResponse.json({ error: "picnic_not_connected" }, { status: 409 });
      }
      const client = await createPicnicClient(decryptToken(String(rows[0].encrypted_token)));
      if (action === "preview") {
        const items = (Array.isArray(body.items) ? body.items : [])
          .slice(0, 80)
          .map((raw) => {
            const item = raw as Partial<PicnicCartItemInput>;
            return {
              key: String(item.key ?? ""),
              searchTermDe: String(item.searchTermDe ?? "").slice(0, 80),
              label: String(item.label ?? item.searchTermDe ?? ""),
              packs: Math.max(1, Math.min(20, Math.round(Number(item.packs) || 1))),
            };
          })
          .filter((item) => item.key && item.searchTermDe);
        const lines = await previewPicnicCart(client, items);
        return NextResponse.json({ lines });
      }
      const selections = (Array.isArray(body.selections) ? body.selections : [])
        .slice(0, 80)
        .map((raw) => {
          const item = raw as { key?: unknown; productId?: unknown; packs?: unknown };
          return {
            key: String(item.key ?? ""),
            productId: String(item.productId ?? ""),
            packs: Math.max(1, Math.min(20, Math.round(Number(item.packs) || 1))),
          };
        })
        .filter((item) => item.key && /^s\d+$/.test(item.productId));
      const result = await addPicnicCart(client, selections);
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (error) {
    if (isBlockedError(error)) {
      return NextResponse.json({ error: "picnic_blocked", blocked: true }, { status: 429 });
    }
    // Never echo credentials or upstream payloads.
    return NextResponse.json({ error: "picnic_failed" }, { status: 502 });
  }
}
