import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/server";
import { sql } from "@/lib/db";
import { restoreLegacyState } from "@/lib/restore";
import type { HouseholdState } from "@/lib/state";

/**
 * Household state sync. Both parents (two Neon Auth accounts, same household)
 * read/write the same JSONB document; membership is checked on every call.
 * Without DATABASE_URL / session this returns 501 and the client stays in
 * local demo mode.
 */
async function householdFor(userId: string) {
  if (!sql) return null;
  await restoreLegacyState();
  const rows = await sql`
    select h.id, h.name, h.invite_code, m.role, s.state
    from household_members m
    join households h on h.id = m.household_id
    left join household_state s on s.household_id = h.id
    where m.user_id = ${userId}
    limit 1`;
  return rows[0] ?? null;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user || !sql) return NextResponse.json({ error: "not_configured" }, { status: 501 });
  const row = await householdFor(user.id);
  // a household created by the rewrite has no earlier data to show
  if (!row || (row.state as { v?: number } | null)?.v) return NextResponse.json({ state: null });
  return NextResponse.json({ state: row.state, role: row.role });
}

export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user || !sql) return NextResponse.json({ error: "not_configured" }, { status: 501 });
  const state = (await request.json()) as HouseholdState;
  // a tab still running the rewrite sends another shape: never store it
  if (!Array.isArray(state?.persons)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  let row = await householdFor(user.id);
  if (!row) {
    const code = state.inviteCode || "TAV-" + Math.random().toString(36).slice(2, 8).toUpperCase();
    const created = await sql`
      insert into households (name, invite_code)
      values (${state.householdName || "My household"}, ${code})
      returning id, name, invite_code`;
    await sql`
      insert into household_members (household_id, user_id, role)
      values (${created[0].id}, ${user.id}, 'owner')
      on conflict do nothing`;
    row = { ...created[0], role: "owner", state: null };
  }
  // a list written from outside since this tab loaded is newer than the tab's own
  const stamp = Number(state.inventoryStamp) || 0;
  const [saved] = await sql`
    insert into household_state (household_id, state, updated_by, updated_at)
    values (${row.id}, ${JSON.stringify(state)}::jsonb, ${user.id}, now())
    on conflict (household_id) do update set
      state = case
        when coalesce((household_state.state->>'inventoryStamp')::bigint, 0) > ${stamp}::bigint
        then excluded.state || jsonb_build_object(
          'inventory', household_state.state->'inventory',
          'inventoryStamp', household_state.state->'inventoryStamp')
        else excluded.state end,
      updated_by = excluded.updated_by, updated_at = now()
    returning state->'inventory' as inventory, (state->>'inventoryStamp')::bigint as stamp`;
  const newer = Number(saved.stamp ?? 0) > stamp
    ? { inventory: saved.inventory, inventoryStamp: Number(saved.stamp) } : {};
  await sql`update households set name = ${state.householdName || row.name} where id = ${row.id}`;
  return NextResponse.json({ ok: true, role: row.role, ...newer });
}
