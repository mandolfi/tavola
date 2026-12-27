import { NextResponse } from "next/server";
import {
  addPicnicCart, createPicnicClient, decryptToken, encryptToken,
  isBlockedError, picnicEncryptionConfigured, previewPicnicCart,
} from "@/lib/picnic";
import { householdOf } from "@/lib/household";
import { currentUser, database } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const qty = (n: unknown) => Math.max(1, Math.min(20, Math.round(Number(n) || 1)));
const no = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The password is used once to log in and never stored; only the token, encrypted. */
export async function POST(request: Request) {
  const user = await currentUser();
  if (!picnicEncryptionConfigured() || !user) return no("picnic_unavailable", 501);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const sql = await database();
  const household = await householdOf(sql, user.id);
  if (!household) return no("picnic_unavailable", 501);
  const [row] = await sql`select encrypted_token from picnic_connections where household_id = ${household.id}`;
  try {
    if (body.action === "status") return NextResponse.json({ connected: Boolean(row) });
    if (body.action === "disconnect") {
      await sql`delete from picnic_connections where household_id = ${household.id}`;
      return NextResponse.json({ connected: false });
    }
    if (body.action === "connect") {
      const client = await createPicnicClient();
      const login = await client.auth.login(String(body.email ?? ""), String(body.password ?? ""));
      let key = login.authKey;
      if (login.secondFactorAuthenticationRequired) {
        const code = String(body.code ?? "").trim();
        if (!code) {
          await client.auth.generate2FACode("SMS");
          return NextResponse.json({ needsCode: true });
        }
        key = (await client.auth.verify2FACode(code)).authKey;
      }
      await sql`
        insert into picnic_connections (household_id, encrypted_token, connected_by)
        values (${household.id}, ${encryptToken(key)}, ${user.id})
        on conflict (household_id) do update set
          encrypted_token = excluded.encrypted_token, connected_by = excluded.connected_by, updated_at = now()`;
      return NextResponse.json({ connected: true });
    }
    if (!row) return no("picnic_not_connected", 409);
    const client = await createPicnicClient(decryptToken(String(row.encrypted_token)));
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 80) as Record<string, unknown>[];
    if (body.action === "preview") {
      return NextResponse.json({
        lines: await previewPicnicCart(client, items.map((i) => ({
          key: String(i.key), searchTermDe: String(i.term).slice(0, 80), label: String(i.label), packs: qty(i.packs),
        }))),
      });
    }
    if (body.action === "add") {
      return NextResponse.json(await addPicnicCart(client, items
        .filter((i) => /^s\d+$/.test(String(i.productId)))
        .map((i) => ({ key: String(i.key), productId: String(i.productId), packs: qty(i.packs) }))));
    }
    return no("unknown_action", 400);
  } catch (error) {
    // never echo credentials or upstream payloads
    return isBlockedError(error) ? no("picnic_blocked", 429) : no("picnic_failed", 502);
  }
}
