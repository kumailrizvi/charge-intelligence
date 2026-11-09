-- chrge v1: private lead tracking per authenticated user.
-- Apply after supabase_setup.sql and migration 002.
create table if not exists public.lead_pipeline (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  permit_id text not null references public.permits(id) on delete cascade,
  stage text not null default 'saved' check (stage in ('saved','contacted','meeting','won','lost')),
  notes text not null default '',
  next_follow_up date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, permit_id)
);
create index if not exists lead_pipeline_user_stage_idx on public.lead_pipeline(user_id, stage);
create index if not exists lead_pipeline_follow_up_idx on public.lead_pipeline(user_id, next_follow_up) where next_follow_up is not null;

alter table public.lead_pipeline enable row level security;

create policy "Read own leads" on public.lead_pipeline for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Save own leads" on public.lead_pipeline for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Update own leads" on public.lead_pipeline for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own leads" on public.lead_pipeline for delete to authenticated
  using ((select auth.uid()) = user_id);

create trigger lead_pipeline_updated_at before update on public.lead_pipeline
  for each row execute function public.update_updated_at();
