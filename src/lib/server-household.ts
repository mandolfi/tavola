import { sql } from "./db";

/** Household lookup shared by API routes (membership checked per call). */
export async function householdForUser(userId: string) {
  if (!sql) return null;
  const rows = await sql`
    select h.id, h.name, h.invite_code, m.role, s.state
    from household_members m
    join households h on h.id = m.household_id
    left join household_state s on s.household_id = h.id
    where m.user_id = ${userId}
    limit 1`;
  return rows[0] ?? null;
}
