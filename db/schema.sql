-- Tavola schema (Neon Postgres). Idempotent: safe to run repeatedly.
-- Run once in the Neon SQL editor (or psql "$DATABASE_URL" -f db/schema.sql).
-- Access model: only the Next.js server connects (DATABASE_URL is server-only).
-- Authorization is enforced in API routes by household membership checks.
-- RLS is enabled with no permissive policies as defence-in-depth so that
-- any future direct client role sees nothing by default.

create extension if not exists pgcrypto;

create table if not exists households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists household_members (
  household_id uuid not null references households(id) on delete cascade,
  user_id text not null,               -- Neon Auth user id
  role text not null check (role in ('owner','member')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists household_members_user_idx on household_members(user_id);

create table if not exists invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  code text not null unique,
  created_by text not null,
  expires_at timestamptz,
  accepted_by text,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists family_profiles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  age int not null check (age between 0 and 120),
  likes jsonb not null default '[]',
  dislikes jsonb not null default '[]',
  diets jsonb not null default '[]',
  allergies jsonb not null default '[]',
  presence jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists family_profiles_household_idx on family_profiles(household_id);

create table if not exists inventory_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  ingredient_id text,
  name text not null,
  qty numeric not null check (qty >= 0),
  unit text not null check (unit in ('g','ml','pc')),
  location text not null check (location in ('fridge','freezer','pantry')),
  expires_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists inventory_household_expiry_idx on inventory_items(household_id, expires_on);

create table if not exists meal_plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  week_start date not null,
  objective text not null,
  settings jsonb not null default '{}',
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id, week_start)
);

create table if not exists planned_meals (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references meal_plans(id) on delete cascade,
  day int not null check (day between 0 and 6),
  meal text not null check (meal in ('breakfast','lunch','dinner','snack')),
  recipe_id text,
  locked boolean not null default false,
  skipped boolean not null default false,
  leftover boolean not null default false,
  servings_override numeric,
  unique (plan_id, day, meal)
);

create table if not exists shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  plan_id uuid references meal_plans(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists shopping_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references shopping_lists(id) on delete cascade,
  ingredient_id text,
  name text not null,
  needed numeric not null default 0,
  packs int not null default 0,
  unit text not null default 'pc',
  est_cost numeric not null default 0,
  checked boolean not null default false,
  custom boolean not null default false
);

create table if not exists cart_comparisons (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  retailer text not null check (retailer in ('picnic','knuspr','rewe')),
  items_total numeric not null,
  delivery_fee numeric not null,
  total numeric not null,
  estimated boolean not null default true,
  created_at timestamptz not null default now()
);

-- Picnic auth token only (CR21): AES-256-GCM encrypted by the server with
-- TAVOLA_TOKEN_ENCRYPTION_KEY. The Picnic password is never stored.
create table if not exists picnic_connections (
  household_id uuid primary key references households(id) on delete cascade,
  encrypted_token text not null,
  country_code text not null default 'DE',
  connected_by text not null,
  updated_at timestamptz not null default now()
);

-- v1 sync document: the whole household UI state as JSONB, written by the
-- API after membership checks. Normalized tables above are the target model
-- for reporting/integrations; state sync keeps both parents in sync today.
create table if not exists household_state (
  household_id uuid primary key references households(id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table households enable row level security;
alter table household_members enable row level security;
alter table invites enable row level security;
alter table family_profiles enable row level security;
alter table inventory_items enable row level security;
alter table meal_plans enable row level security;
alter table planned_meals enable row level security;
alter table shopping_lists enable row level security;
alter table shopping_items enable row level security;
alter table cart_comparisons enable row level security;
alter table household_state enable row level security;
alter table picnic_connections enable row level security;

revoke all on all tables in schema public from public;

-- AI settings and spending (also created by the app on first use, see src/lib/ai-store.ts)
create table if not exists ai_settings (
  household_id uuid primary key references households(id) on delete cascade,
  mode text not null default 'included', model text, limit_usd numeric,
  encrypted_key text, key_last4 text, token_hash text unique,
  updated_at timestamptz not null default now()
);
create table if not exists ai_runs (
  id bigserial primary key,
  household_id uuid not null references households(id) on delete cascade,
  at timestamptz not null default now(), mode text not null, model text not null,
  input_tokens int not null, output_tokens int not null, usd numeric not null
);
alter table ai_settings enable row level security;
alter table ai_runs enable row level security;
