-- Clementina — database schema
-- Run this once in your Supabase project: Dashboard -> SQL Editor -> New query ->
-- paste all of this -> Run. Safe to run again; it uses "if not exists" / "or replace".

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- A household is one shared kitchen. You and your partner belong to the same one.
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Mi cocina',
  invite_code text unique not null default encode(gen_random_bytes(4), 'hex'),
  created_at  timestamptz not null default now()
);

-- Who belongs to which household.
create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- Live kitchen inventory.
create table if not exists public.pantry_items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null,
  category     text not null default 'Other',
  qty          text not null default '',
  status       text not null default 'have',   -- 'have' | 'out'
  added_at     bigint,
  created_at   timestamptz not null default now()
);
create index if not exists pantry_items_household on public.pantry_items(household_id);

-- Saved recipes (the full recipe JSON lives in data).
create table if not exists public.recipes (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  data         jsonb not null,
  main         text,
  saved_at     bigint,
  created_at   timestamptz not null default now()
);
create index if not exists recipes_household on public.recipes(household_id);

-- One current week plan per household (the whole plan JSON lives in data).
create table if not exists public.plans (
  household_id uuid primary key references public.households(id) on delete cascade,
  data         jsonb not null,
  updated_at   timestamptz not null default now()
);

-- Per-household settings: dietary notes and preferred language.
create table if not exists public.settings (
  household_id uuid primary key references public.households(id) on delete cascade,
  notes        text not null default '',
  lang         text not null default 'es',
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Membership helper + row-level security
-- ---------------------------------------------------------------------------

create or replace function public.is_member(h uuid)
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = h and m.user_id = auth.uid()
  );
$$;

alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.pantry_items      enable row level security;
alter table public.recipes           enable row level security;
alter table public.plans             enable row level security;
alter table public.settings          enable row level security;

-- Households: a member may see and rename their own household.
drop policy if exists households_select on public.households;
create policy households_select on public.households
  for select using (public.is_member(id));
drop policy if exists households_update on public.households;
create policy households_update on public.households
  for update using (public.is_member(id));

-- Memberships: you can see the rows that are yours, and leave (delete your own).
drop policy if exists members_select on public.household_members;
create policy members_select on public.household_members
  for select using (user_id = auth.uid() or public.is_member(household_id));
drop policy if exists members_delete on public.household_members;
create policy members_delete on public.household_members
  for delete using (user_id = auth.uid());

-- Data tables: full access for members of the owning household.
drop policy if exists pantry_all on public.pantry_items;
create policy pantry_all on public.pantry_items
  for all using (public.is_member(household_id)) with check (public.is_member(household_id));

drop policy if exists recipes_all on public.recipes;
create policy recipes_all on public.recipes
  for all using (public.is_member(household_id)) with check (public.is_member(household_id));

drop policy if exists plans_all on public.plans;
create policy plans_all on public.plans
  for all using (public.is_member(household_id)) with check (public.is_member(household_id));

drop policy if exists settings_all on public.settings;
create policy settings_all on public.settings
  for all using (public.is_member(household_id)) with check (public.is_member(household_id));

-- ---------------------------------------------------------------------------
-- RPCs for creating and joining a household (run as definer so a brand-new
-- user, who is not yet a member of anything, can still create or join one).
-- ---------------------------------------------------------------------------

create or replace function public.create_household(p_name text default 'Mi cocina')
returns public.households language plpgsql security definer
set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.households(name) values (coalesce(nullif(p_name,''),'Mi cocina'))
    returning * into h;
  insert into public.household_members(household_id, user_id) values (h.id, auth.uid());
  insert into public.settings(household_id) values (h.id) on conflict do nothing;
  return h;
end; $$;

create or replace function public.join_household(p_code text)
returns public.households language plpgsql security definer
set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into h from public.households
    where invite_code = lower(trim(p_code)) limit 1;
  if h.id is null then raise exception 'invalid invite code'; end if;
  insert into public.household_members(household_id, user_id)
    values (h.id, auth.uid()) on conflict do nothing;
  return h;
end; $$;

-- ---------------------------------------------------------------------------
-- Table privileges. PostgREST connects as the "anon" / "authenticated" roles;
-- without these grants every request is rejected with "permission denied for
-- table" before the row-level policies above even run. Row security still does
-- the real enforcement — these grants only let the roles reach the tables.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: push changes to every open device live.
-- ---------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.pantry_items;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.recipes;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.plans;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.settings;
exception when duplicate_object then null; end $$;
