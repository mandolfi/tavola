import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/server";
import { sql } from "@/lib/db";

/**
 * Delete account data: removes membership; if the user was the last member,
 * deletes the household (cascades to all household tables). The Neon Auth
 * identity itself is deleted via Neon Auth account settings / support flow.
 */
export async function DELETE() {
  const user = await getSessionUser();
  if (!user || !sql) return NextResponse.json({ error: "not_configured" }, { status: 501 });
  const memberships = await sql`
    select household_id from household_members where user_id = ${user.id}`;
  await sql`delete from household_members where user_id = ${user.id}`;
  for (const m of memberships) {
    const remaining = await sql`
      select count(*)::int as n from household_members where household_id = ${m.household_id}`;
    if (remaining[0].n === 0) {
      await sql`delete from households where id = ${m.household_id}`;
    }
  }
  return NextResponse.json({ ok: true });
}
