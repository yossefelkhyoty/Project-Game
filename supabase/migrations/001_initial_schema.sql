-- ============================================================================
-- El-Mashro3 (المشروع) — Supabase Initial Schema Migration (Idempotent)
-- Safe to run multiple times inside Supabase Dashboard -> SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1) Players (User Profiles, Guest/Auth Links, Friend Codes & 3D Skins)
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  player_code text not null unique,
  display_name text not null default 'شريك',
  selected_skin text not null default 'mr_hazem',
  unlocked_skins jsonb not null default '["mr_hazem","abdelaty","abdo_elbalf","eyad_elmogy","ahmed_magdy","marwan_serry","manager","marketing","ops","finance"]'::jsonb,
  is_guest boolean not null default true,
  email text unique,
  password_hash text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists idx_players_code on public.players(player_code);
create index if not exists idx_players_auth_user on public.players(auth_user_id);

-- 2) Projects (Independent Supermarket Save Slots — Max 3 Owned per Player)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.players(id) on delete cascade,
  invite_code text not null unique,
  city_room_key text,
  shop_name text not null,
  business_type text not null default 'supermarket',
  lot_id text not null default 'lot_A',
  join_mode text not null default 'coop',
  shop_level int not null default 1,
  shop_xp int not null default 0,
  group_cash numeric not null default 5000,
  star_rating numeric(2,1) not null default 3.0,
  reputation int not null default 25,
  hype int not null default 15,
  floor_tier int not null default 1,
  current_electricity_bill numeric not null default 0,
  unpaid_electricity_bill numeric not null default 0,
  customers_served_total int not null default 0,
  is_open boolean not null default false,
  store_meta jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_projects_owner on public.projects(owner_id);
create index if not exists idx_projects_invite on public.projects(invite_code);
create index if not exists idx_projects_city_lot on public.projects(city_room_key, lot_id);
create index if not exists idx_projects_leaderboard_cash on public.projects(group_cash desc, shop_level desc);
create index if not exists idx_projects_leaderboard_rating on public.projects(star_rating desc, group_cash desc);

-- 3) Project Members (Co-op Team Memberships & Roles)
create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  role text not null default 'manager' check (role in ('manager', 'cashier', 'stocker', 'delivery', 'marketing', 'ops', 'finance')),
  joined_at timestamptz not null default now(),
  unique (project_id, player_id)
);

create index if not exists idx_project_members_player on public.project_members(player_id);
create index if not exists idx_project_members_project on public.project_members(project_id);

-- 4) Project Furniture (Shelves, Fridges Tier 1-3, Produce Stands, Checkout, Decor)
create table if not exists public.project_furniture (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  furniture_uid text not null,
  type text not null,
  tier int not null default 1,
  pos_x double precision not null default 0,
  pos_z double precision not null default 0,
  rotation_y double precision not null default 0,
  stocked_items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique (project_id, furniture_uid)
);

create index if not exists idx_project_furniture_project on public.project_furniture(project_id);

-- 5) Project Quests (Active & Completed Quests per Project)
create table if not exists public.project_quests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  quest_id text not null,
  progress int not null default 0,
  completed boolean not null default false,
  quest_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (project_id, quest_id)
);

create index if not exists idx_project_quests_project on public.project_quests(project_id);

-- 6) Friends (Player Friends List & Pending Requests)
create table if not exists public.friends (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  friend_id uuid not null references public.players(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  unique (player_id, friend_id),
  check (player_id <> friend_id)
);

create index if not exists idx_friends_player on public.friends(player_id);
create index if not exists idx_friends_friend on public.friends(friend_id);

-- 7) Enforce Max 3 Owned/Member Projects per Player & Max 4 Co-op Members
create or replace function public.enforce_max_3_projects_owner()
returns trigger
language plpgsql
security definer
as $$
declare
  owned_count int;
begin
  select count(*) into owned_count
  from public.projects
  where owner_id = new.owner_id;

  if owned_count >= 3 then
    raise exception 'MAX_PROJECTS_REACHED: الحد الأقصى 3 مشاريع لكل لاعب';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_max_3_projects_owner on public.projects;
create trigger trg_enforce_max_3_projects_owner
before insert on public.projects
for each row execute function public.enforce_max_3_projects_owner();

create or replace function public.enforce_project_member_limits()
returns trigger
language plpgsql
security definer
as $$
declare
  user_project_count int;
  member_count int;
begin
  select count(*) into user_project_count
  from public.project_members
  where player_id = new.player_id;

  if user_project_count >= 3 then
    raise exception 'MAX_PROJECTS_REACHED: لا يمكن المشاركة في أكثر من 3 مشاريع';
  end if;

  select count(*) into member_count
  from public.project_members
  where project_id = new.project_id;

  if member_count >= 4 then
    raise exception 'PROJECT_FULL: الفريق مكتمل (الحد الأقصى 4 لاعبين)';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_project_member_limits on public.project_members;
create trigger trg_enforce_project_member_limits
before insert on public.project_members
for each row execute function public.enforce_project_member_limits();

-- 8) Row-Level Security (RLS) & Policies
alter table public.players enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_furniture enable row level security;
alter table public.project_quests enable row level security;
alter table public.friends enable row level security;

-- Players policies
drop policy if exists "Players viewable for profiles & leaderboard" on public.players;
create policy "Players viewable for profiles & leaderboard"
on public.players for select
using (true);

drop policy if exists "Players manage own row via Supabase Auth" on public.players;
create policy "Players manage own row via Supabase Auth"
on public.players for all
using (auth.uid() = auth_user_id)
with check (auth.uid() = auth_user_id);

-- Projects policies
drop policy if exists "Public leaderboard read access on projects" on public.projects;
create policy "Public leaderboard read access on projects"
on public.projects for select
using (true);

drop policy if exists "Owners manage their projects via Supabase Auth" on public.projects;
create policy "Owners manage their projects via Supabase Auth"
on public.projects for all
using (
  exists (
    select 1 from public.players pl
    where pl.id = owner_id and pl.auth_user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.players pl
    where pl.id = owner_id and pl.auth_user_id = auth.uid()
  )
);

-- Project members policies
drop policy if exists "Members read project memberships" on public.project_members;
create policy "Members read project memberships"
on public.project_members for select
using (
  exists (
    select 1 from public.players pl
    where pl.id = player_id and pl.auth_user_id = auth.uid()
  )
);

-- Project furniture & quests policies
drop policy if exists "Project members read furniture" on public.project_furniture;
create policy "Project members read furniture"
on public.project_furniture for select
using (true);

drop policy if exists "Project members read quests" on public.project_quests;
create policy "Project members read quests"
on public.project_quests for select
using (true);

-- Friends policies
drop policy if exists "Players read own friends" on public.friends;
create policy "Players read own friends"
on public.friends for select
using (
  exists (
    select 1 from public.players pl
    where (pl.id = player_id or pl.id = friend_id) and pl.auth_user_id = auth.uid()
  )
);

-- 9) Explicit Schema & Table Grants (ensure service_role / postgres never get 42501 permission denied)
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all privileges on all tables in schema public to postgres, service_role;
grant all privileges on all sequences in schema public to postgres, service_role;
grant select, insert, update, delete on public.players, public.projects, public.project_members, public.project_furniture, public.project_quests, public.friends to authenticated;
grant select on public.players, public.projects, public.project_furniture, public.project_quests to anon;

-- 10) Auto-update updated_at trigger on projects
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_projects_touch_updated_at on public.projects;
create trigger trg_projects_touch_updated_at
before update on public.projects
for each row execute function public.touch_updated_at();
