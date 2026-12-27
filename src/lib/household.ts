import { randomBytes } from "node:crypto";

/** The neon tagged-template client, or anything shaped like it. */
export type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Record<string, unknown>[]>;

/**
 * Same tables as the previous app, so accounts, households, saved data and the
 * Picnic connection carry over. `legacy` keeps the last state the previous app
 * wrote. Tables the app never used are dropped only when empty.
 */
export async function ensureSchema(sql: Sql) {
  await sql`create table if not exists households (
    id uuid primary key default gen_random_uuid(), name text not null,
    invite_code text not null unique, created_at timestamptz not null default now())`;
  await sql`create table if not exists household_members (
    household_id uuid not null references households(id) on delete cascade, user_id text not null,
    role text not null check (role in ('owner','member')), created_at timestamptz not null default now(),
    primary key (household_id, user_id))`;
  await sql`create table if not exists household_state (
    household_id uuid primary key references households(id) on delete cascade,
    state jsonb not null, updated_at timestamptz not null default now(), updated_by text)`;
  await sql`alter table household_state add column if not exists version int not null default 0`;
  await sql`alter table household_state add column if not exists legacy jsonb`;
  await sql`create table if not exists picnic_connections (
    household_id uuid primary key references households(id) on delete cascade,
    encrypted_token text not null, country_code text not null default 'DE',
    connected_by text not null, updated_at timestamptz not null default now())`;
  await sql`do $$
    declare t text; empty boolean;
    begin
      foreach t in array array['invites','family_profiles','inventory_items','planned_meals',
        'shopping_items','shopping_lists','meal_plans','cart_comparisons'] loop
        if to_regclass(t) is not null then
          execute format('select not exists (select 1 from %I)', t) into empty;
          if empty then
            begin execute format('drop table %I', t);
            exception when dependent_objects_still_exist then null;
            end;
          end if;
        end if;
      end loop;
    end $$`;
}

export interface Household { id: string; inviteCode: string; state: unknown; version: number }

/** The household the user joined last. */
export async function householdOf(sql: Sql, userId: string): Promise<Household | null> {
  const [row] = await sql`
    select h.id, h.invite_code, s.state, coalesce(s.version, 0) as version
    from household_members m
    join households h on h.id = m.household_id
    left join household_state s on s.household_id = h.id
    where m.user_id = ${userId}
    order by m.created_at desc limit 1`;
  return row ? { id: String(row.id), inviteCode: String(row.invite_code), state: row.state ?? null, version: Number(row.version) } : null;
}

/** Saves only on top of `version`; null means someone else saved first. */
export async function saveState(sql: Sql, userId: string, state: unknown, version: number): Promise<number | null> {
  let household = await householdOf(sql, userId);
  if (!household) {
    const code = "TAV-" + randomBytes(5).toString("hex").toUpperCase();
    const [created] = await sql`insert into households (name, invite_code) values ('Tavola', ${code}) returning id`;
    await sql`insert into household_members (household_id, user_id, role) values (${created.id}, ${userId}, 'owner')`;
    household = { id: String(created.id), inviteCode: code, state: null, version: 0 };
  }
  if (household.version !== version) return null;
  const [row] = await sql`
    insert into household_state as h (household_id, state, version, updated_by)
    values (${household.id}, ${JSON.stringify(state)}::jsonb, 1, ${userId})
    on conflict (household_id) do update set
      legacy = case when h.state->>'v' is null then h.state else h.legacy end,
      state = excluded.state, version = h.version + 1,
      updated_by = excluded.updated_by, updated_at = now()
    where h.version = ${version}
    returning version`;
  return row ? Number(row.version) : null;
}

/** Second parent: join with the code shown in the other account. */
export async function joinHousehold(sql: Sql, userId: string, code: string): Promise<boolean> {
  const [household] = await sql`select id from households where upper(invite_code) = upper(${code.trim()})`;
  if (!household) return false;
  await sql`
    insert into household_members (household_id, user_id, role) values (${household.id}, ${userId}, 'member')
    on conflict (household_id, user_id) do update set created_at = now()`;
  return true;
}
