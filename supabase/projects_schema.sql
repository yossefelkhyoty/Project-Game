-- ============================================================
-- EL-MASHRO3 (المشروع) — Multi-Project Save Slots, Profiles & Co-op Invites
-- ============================================================

create extension if not exists "pgcrypto";

-- 1) Player Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  friend_code char(6) unique,
  display_name text not null default 'شريك المشروع' check (char_length(display_name) between 1 and 28),
  selected_skin text not null default 'manager',
  unlocked_skins jsonb not null default '["manager","marketing","ops","finance","cake_cap","drink_cap","director"]'::jsonb,
  is_guest boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) Independent Project Save Slots
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  shop_name text not null check (char_length(shop_name) between 1 and 40),
  business_type text not null default 'supermarket',
  invite_code char(6) unique not null,
  shop_level int not null default 1,
  shop_xp int not null default 0,
  group_cash bigint not null default 5000,
  star_rating numeric(3,1) not null default 3.2,
  reputation int not null default 20,
  hype int not null default 10,
  floor_tier int not null default 1,
  decor_theme jsonb not null default '{"floorTheme":"terracotta_cream","wallTheme":"pastel_cream","decorProps":[],"placedDecor":[]}'::jsonb,
  shelves_state jsonb not null default '{}'::jsonb,
  inventory_boxes jsonb not null default '{}'::jsonb,
  city_room_key text,
  lot_id text not null default 'lot_A',
  join_mode text not null default 'coop',
  last_played_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.projects add column if not exists city_room_key text;
alter table public.projects add column if not exists lot_id text not null default 'lot_A';
alter table public.projects add column if not exists join_mode text not null default 'coop';

-- 2b) Friends & Friend Requests
create table if not exists public.friends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  unique (user_id, friend_id)
);

create index if not exists idx_friends_user on public.friends(user_id);
create index if not exists idx_friends_friend on public.friends(friend_id);

-- 3) Co-op Team Membership Link (Up to 4 players per project)
create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('manager', 'marketing', 'ops', 'finance')),
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index if not exists idx_projects_invite_code on public.projects(invite_code);
create index if not exists idx_project_members_user on public.project_members(user_id);

-- 4) Enforce MAX 3 Projects per User + MAX 4 Members per Project
create or replace function public.enforce_project_slot_limits()
returns trigger
language plpgsql
security definer
as $$
declare
  user_project_count int;
  project_member_count int;
begin
  select count(*) into user_project_count
  from public.project_members
  where user_id = new.user_id;

  if user_project_count >= 3 then
    raise exception 'MAX_PROJECTS_REACHED: لا يمكن المشاركة في أكثر من 3 مشاريع في نفس الوقت';
  end if;

  select count(*) into project_member_count
  from public.project_members
  where project_id = new.project_id;

  if project_member_count >= 4 then
    raise exception 'PROJECT_FULL: الفريق مكتمل (الحد الأقصى 4 لاعبين)';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_project_slot_limits on public.project_members;
create trigger trg_enforce_project_slot_limits
before insert on public.project_members
for each row execute function public.enforce_project_slot_limits();

create or replace function public.enforce_owner_max_projects()
returns trigger
language plpgsql
security definer
as $$
declare
  member_slots int;
begin
  select count(*) into member_slots
  from public.project_members
  where user_id = new.owner_id;

  if member_slots >= 3 then
    raise exception 'MAX_PROJECTS_REACHED: وصلت للحد الأقصى (3 مشاريع)';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_owner_max_projects on public.projects;
create trigger trg_enforce_owner_max_projects
before insert on public.projects
for each row execute function public.enforce_owner_max_projects();

-- 5) Helper to generate unique 6-char invite code
create or replace function public.generate_invite_code()
returns char(6)
language plpgsql
as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text := '';
  i int;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(chars, floor(random() * length(chars) + 1)::int, 1);
    end loop;
    exit when not exists (select 1 from public.projects where invite_code = code);
  end loop;
  return code;
end;
$$;

-- 6) Atomic RPC: Create Project Slot & Join Owner
create or replace function public.create_project_slot(
  p_shop_name text,
  p_role text default 'manager',
  p_business_type text default 'supermarket'
)
returns public.projects
language plpgsql
security definer
as $$
declare
  v_uid uuid := auth.uid();
  v_code char(6);
  v_project public.projects;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED';
  end if;

  v_code := public.generate_invite_code();

  insert into public.projects (owner_id, shop_name, business_type, invite_code)
  values (v_uid, p_shop_name, coalesce(p_business_type, 'supermarket'), v_code)
  returning * into v_project;

  insert into public.project_members (project_id, user_id, role)
  values (v_project.id, v_uid, coalesce(p_role, 'manager'));

  return v_project;
end;
$$;

-- 7) Atomic RPC: Lookup & Join Project by 6-Character Invite Code
create or replace function public.join_project_by_invite_code(
  p_invite_code text,
  p_role text default 'ops'
)
returns public.projects
language plpgsql
security definer
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(trim(p_invite_code));
  v_project public.projects;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select * into v_project
  from public.projects
  where invite_code = v_clean
  limit 1;

  if v_project.id is null then
    raise exception 'INVITE_NOT_FOUND: كود الدعوة غير صحيح';
  end if;

  insert into public.project_members (project_id, user_id, role)
  values (v_project.id, v_uid, coalesce(p_role, 'ops'))
  on conflict (project_id, user_id) do update set role = excluded.role;

  return v_project;
end;
$$;

-- 8) Row-Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;

drop policy if exists "profiles_select_self_or_teammates" on public.profiles;
create policy "profiles_select_self_or_teammates"
on public.profiles for select
using (
  auth.uid() = id
  or exists (
    select 1
    from public.project_members pm1
    join public.project_members pm2 on pm1.project_id = pm2.project_id
    where pm1.user_id = auth.uid() and pm2.user_id = profiles.id
  )
);

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self"
on public.profiles for insert
with check (auth.uid() = id);

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
on public.profiles for update
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "projects_select_member" on public.projects;
create policy "projects_select_member"
on public.projects for select
using (
  owner_id = auth.uid()
  or exists (
    select 1 from public.project_members pm
    where pm.project_id = projects.id and pm.user_id = auth.uid()
  )
);

drop policy if exists "projects_insert_owner" on public.projects;
create policy "projects_insert_owner"
on public.projects for insert
with check (owner_id = auth.uid());

drop policy if exists "projects_update_member" on public.projects;
create policy "projects_update_member"
on public.projects for update
using (
  owner_id = auth.uid()
  or exists (
    select 1 from public.project_members pm
    where pm.project_id = projects.id and pm.user_id = auth.uid()
  )
);

drop policy if exists "projects_delete_owner" on public.projects;
create policy "projects_delete_owner"
on public.projects for delete
using (owner_id = auth.uid());

drop policy if exists "members_select_same_project" on public.project_members;
create policy "members_select_same_project"
on public.project_members for select
using (
  user_id = auth.uid()
  or exists (
    select 1 from public.project_members pm
    where pm.project_id = project_members.project_id and pm.user_id = auth.uid()
  )
);

drop policy if exists "members_delete_self" on public.project_members;
create policy "members_delete_self"
on public.project_members for delete
using (user_id = auth.uid());

-- Global Leaderboard public read access for project rankings & friend lookup
drop policy if exists "projects_select_leaderboard" on public.projects;
create policy "projects_select_leaderboard"
on public.projects for select
using (true);

drop policy if exists "profiles_select_public_summary" on public.profiles;
create policy "profiles_select_public_summary"
on public.profiles for select
using (true);

-- Friends RLS
alter table public.friends enable row level security;

drop policy if exists "friends_select_own" on public.friends;
create policy "friends_select_own"
on public.friends for select
using (auth.uid() = user_id or auth.uid() = friend_id);

drop policy if exists "friends_insert_own" on public.friends;
create policy "friends_insert_own"
on public.friends for insert
with check (auth.uid() = user_id);

drop policy if exists "friends_update_own" on public.friends;
create policy "friends_update_own"
on public.friends for update
using (auth.uid() = user_id or auth.uid() = friend_id);

drop policy if exists "friends_delete_own" on public.friends;
create policy "friends_delete_own"
on public.friends for delete
using (auth.uid() = user_id or auth.uid() = friend_id);
