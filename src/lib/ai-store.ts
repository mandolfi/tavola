// AI settings and spending per household. Tables are created on first use.
import { createHash, randomBytes } from "node:crypto";
import { sql } from "./db";
import type { Mode } from "./ai";

export interface AiSettings {
  mode: Mode; model: string | null; limitUsd: number | null;
  keyEnc: string | null; keyLast4: string | null; hasToken: boolean;
}

let ready: Promise<unknown> | null = null;
export function ensureAiTables() {
  ready ??= (async () => {
    await sql!`create table if not exists ai_settings (
      household_id uuid primary key references households(id) on delete cascade,
      mode text not null default 'included', model text, limit_usd numeric,
      encrypted_key text, key_last4 text, token_hash text unique,
      updated_at timestamptz not null default now())`;
    await sql!`create table if not exists ai_runs (
      id bigserial primary key,
      household_id uuid not null references households(id) on delete cascade,
      at timestamptz not null default now(), mode text not null, model text not null,
      input_tokens int not null, output_tokens int not null, usd numeric not null)`;
    await sql!`alter table ai_settings enable row level security`;
    await sql!`alter table ai_runs enable row level security`;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

export async function aiSettings(householdId: string): Promise<AiSettings> {
  await ensureAiTables();
  const [r] = await sql!`select * from ai_settings where household_id = ${householdId}`;
  return {
    mode: (r?.mode as Mode) ?? "included", model: (r?.model as string) ?? null,
    limitUsd: r?.limit_usd == null ? null : Number(r.limit_usd),
    keyEnc: (r?.encrypted_key as string) ?? null, keyLast4: (r?.key_last4 as string) ?? null,
    hasToken: Boolean(r?.token_hash),
  };
}

export async function saveAiSettings(householdId: string, patch: Partial<Omit<AiSettings, "hasToken">> & { tokenHash?: string | null }) {
  const now = await aiSettings(householdId);
  const [r] = await sql!`select token_hash from ai_settings where household_id = ${householdId}`;
  const s = { ...now, ...patch };
  const token = patch.tokenHash !== undefined ? patch.tokenHash : ((r?.token_hash as string) ?? null);
  await sql!`
    insert into ai_settings (household_id, mode, model, limit_usd, encrypted_key, key_last4, token_hash, updated_at)
    values (${householdId}, ${s.mode}, ${s.model}, ${s.limitUsd}, ${s.keyEnc}, ${s.keyLast4}, ${token}, now())
    on conflict (household_id) do update set mode = excluded.mode, model = excluded.model,
      limit_usd = excluded.limit_usd, encrypted_key = excluded.encrypted_key,
      key_last4 = excluded.key_last4, token_hash = excluded.token_hash, updated_at = now()`;
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => `tv_${randomBytes(24).toString("base64url")}`;

export async function householdForToken(token: string): Promise<string | null> {
  if (!sql || !token.startsWith("tv_")) return null;
  await ensureAiTables();
  const [r] = await sql`select household_id from ai_settings where token_hash = ${hashToken(token)}`;
  return (r?.household_id as string) ?? null;
}

export async function monthSpend(householdId: string) {
  await ensureAiTables();
  const [r] = await sql!`select
      coalesce(sum(usd) filter (where household_id = ${householdId}), 0) as mine,
      coalesce(sum(usd) filter (where household_id = ${householdId} and mode = 'included'), 0) as mine_included,
      coalesce(sum(usd) filter (where mode = 'included'), 0) as all_included
    from ai_runs where at >= date_trunc('month', now())`;
  return { spent: Number(r.mine), spentIncluded: Number(r.mine_included), allIncluded: Number(r.all_included) };
}

export async function recordRun(householdId: string, run: { mode: Mode; model: string; inputTokens: number; outputTokens: number; usd: number }) {
  await sql!`insert into ai_runs (household_id, mode, model, input_tokens, output_tokens, usd)
    values (${householdId}, ${run.mode}, ${run.model}, ${run.inputTokens}, ${run.outputTokens}, ${run.usd})`;
}
