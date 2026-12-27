import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/server";
import { sql } from "@/lib/db";

/** Join a household with an invite code (second parent). */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || !sql) return NextResponse.json({ error: "not_configured" }, { status: 501 });
  const { code } = (await request.json()) as { code?: string };
  if (!code) return NextResponse.json({ error: "missing_code" }, { status: 400 });
  const rows = await sql`
    select id from households where upper(invite_code) = upper(${code.trim()}) limit 1`;
  if (!rows[0]) return NextResponse.json({ error: "invalid_code" }, { status: 404 });
  await sql`
    insert into household_members (household_id, user_id, role)
    values (${rows[0].id}, ${user.id}, 'member')
    on conflict (household_id, user_id) do nothing`;
  return NextResponse.json({ ok: true, role: "member" });
}
