-- ═══════════════════════════════════════════════════════════════
-- OPINT — Supabase Database Setup
-- Run this in: Supabase Dashboard → SQL Editor → New query
-- ═══════════════════════════════════════════════════════════════

-- 1. PERMITS TABLE
create table if not exists permits (
  id              text primary key,          -- e.g. TOR-2024-08812
  city            text not null,
  address         text not null,
  neighbourhood   text,
  lat             double precision,
  lng             double precision,
  description     text,
  issued_date     date,
  licence_date    date,
  status          text default 'pending',    -- 'pending' | 'licenced'
  category        text default 'retail',
  signal          integer default 50,
  sqft            integer,
  permit_type     text,
  raw_data        jsonb,                     -- store original API response
  scraped_at      timestamptz default now(),
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

-- 2. INDEX for fast filtering
create index if not exists permits_city_idx      on permits(city);
create index if not exists permits_category_idx  on permits(category);
create index if not exists permits_status_idx    on permits(status);
create index if not exists permits_signal_idx    on permits(signal desc);
create index if not exists permits_issued_idx    on permits(issued_date desc);

-- 3. AUTO-UPDATE updated_at on any change
create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create or replace trigger permits_updated_at
  before update on permits
  for each row execute function update_updated_at();

-- 4. ENABLE ROW LEVEL SECURITY (read-only for anon users)
alter table permits enable row level security;

create policy "Public read access"
  on permits for select
  using (true);

-- 5. USERS TABLE (stores plan info alongside Supabase auth)
create table if not exists user_profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  plan        text default 'free',     -- 'free' | 'pro' | 'enterprise'
  created_at  timestamptz default now()
);

alter table user_profiles enable row level security;

create policy "Users can read own profile"
  on user_profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on user_profiles for update
  using (auth.uid() = id);

-- Auto-create profile on signup
create or replace function handle_new_user()
returns trigger as $$
begin
  insert into user_profiles (id, full_name, plan)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    coalesce(new.raw_user_meta_data->>'plan', 'free')
  );
  return new;
end;
$$ language plpgsql security definer;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ═══════════════════════════════════════════════════════════════
-- Done! Your database is ready.
-- ═══════════════════════════════════════════════════════════════
