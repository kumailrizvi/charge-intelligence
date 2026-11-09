-- chrge / OPINT migration 002 — run in Supabase SQL Editor after supabase_setup.sql
-- Adds the columns the v3 scraper writes, and closes the plan/paywall holes.

-- 1. New permit columns
alter table permits
  add column if not exists permit_num       text,
  add column if not exists application_date date,
  add column if not exists postal_fsa       text,
  add column if not exists work_type        text,
  add column if not exists structure_type   text,
  add column if not exists current_use      text,
  add column if not exists proposed_use     text,
  add column if not exists change_of_use    boolean default false,
  add column if not exists est_cost         bigint,
  add column if not exists status_raw       text,
  add column if not exists stage            text,      -- applied | issued | building | completed
  add column if not exists signal_reasons   jsonb default '[]'::jsonb,
  add column if not exists source_url       text;

create index if not exists permits_stage_idx   on permits(stage);
create index if not exists permits_change_idx  on permits(change_of_use) where change_of_use;
create index if not exists permits_applied_idx on permits(application_date desc);

-- 2. Permits readable by signed-in users only (was: anyone with the public key)
drop policy if exists "Public read access" on permits;
drop policy if exists "Signed-in users can read permits" on permits;
create policy "Signed-in users can read permits"
  on permits for select to authenticated using (true);

-- 3. Users can no longer give themselves a paid plan
create or replace function handle_new_user()
returns trigger as $$
begin
  insert into user_profiles (id, full_name, plan)
  values (new.id, new.raw_user_meta_data->>'full_name', 'free');   -- never trust plan from the browser
  return new;
end;
$$ language plpgsql security definer;

create or replace function protect_plan()
returns trigger as $$
begin
  if new.plan is distinct from old.plan and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'plan can only be changed by billing';
  end if;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists user_profiles_protect_plan on user_profiles;
create trigger user_profiles_protect_plan
  before update on user_profiles
  for each row execute function protect_plan();
