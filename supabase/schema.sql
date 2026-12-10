-- المشروع (EL-MASHRO3) — Supabase / PostgreSQL Schema
-- مطابق لـ TECH_PLAN.md مع سياسات Row-Level Security وفهارس الأداء

create extension if not exists pgcrypto;

-- 1) المجموعات (الأصحاب)
create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code char(6) unique not null,
  cash bigint not null default 5000 check (cash >= 0),
  reputation int not null default 20 check (reputation between 0 and 100),
  hype int not null default 10 check (hype between 0 and 200),
  xp int not null default 0 check (xp >= 0),
  chapter int not null default 1 check (chapter between 1 and 5),
  created_at timestamptz not null default now()
);

-- 2) اللاعبون
create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid,
  group_id uuid references groups(id) on delete cascade,
  name text not null,
  role text not null check (role in ('manager', 'marketing', 'ops', 'finance')),
  avatar jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- 3) قطع الأرض في حي المشاريع
create table if not exists plots (
  id text primary key,
  district_id text not null,
  tx int not null,
  ty int not null,
  w int not null default 2,
  h int not null default 2,
  zone text not null,
  position text not null check (position in ('corner', 'mid', 'end', 'alley')),
  base_traffic int not null,
  rent_per_day int not null check (rent_per_day > 0),
  owner_group uuid references groups(id) on delete set null,
  shop_name text default '',
  business_type text not null default 'empty' check (business_type in ('empty', 'cafe', 'bakery', 'supermarket', 'gaming', 'bookstore')),
  level int not null default 0 check (level >= 0),
  reputation int not null default 20,
  hype int not null default 0,
  lease_ends_at timestamptz
);

-- 4) سجل الشيفتات (أيام اللعب)
create table if not exists shifts (
  id bigserial primary key,
  group_id uuid not null references groups(id) on delete cascade,
  plot_id text not null references plots(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  customers_served int not null default 0,
  customers_lost int not null default 0,
  revenue bigint not null default 0,
  costs bigint not null default 0,
  hype_before int not null default 0,
  hype_after int not null default 0,
  events jsonb not null default '[]'
);

-- 5) سجل التقييمات والزيارات بين اللاعبين
create table if not exists plot_reviews (
  id bigserial primary key,
  plot_id text not null references plots(id) on delete cascade,
  reviewer_group_id uuid references groups(id) on delete set null,
  reviewer_name text not null,
  rating int not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_groups_invite_code on groups (invite_code);
create index if not exists idx_players_group_id on players (group_id);
create index if not exists idx_plots_district_id on plots (district_id);
create index if not exists idx_plots_owner_group on plots (owner_group);
create index if not exists idx_shifts_group_started on shifts (group_id, started_at desc);
create index if not exists idx_reviews_plot on plot_reviews (plot_id, created_at desc);

-- تفعيل Row-Level Security
alter table groups enable row level security;
alter table players enable row level security;
alter table shifts enable row level security;

-- اللاعب يشوف بس ماليات وسجلات مجموعته
create policy "group_members_select_own_group" on groups
  for select using (
    id in (select group_id from players where auth_user_id = auth.uid())
  );

create policy "group_members_select_own_shifts" on shifts
  for select using (
    group_id in (select group_id from players where auth_user_id = auth.uid())
  );

create policy "players_select_same_group" on players
  for select using (
    group_id in (select group_id from players where auth_user_id = auth.uid())
  );
