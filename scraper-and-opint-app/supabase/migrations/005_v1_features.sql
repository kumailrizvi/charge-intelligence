-- chrge v1: profiles, alerts, and AI usage; apply after 004.
create table if not exists public.alert_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 email text not null,
 enabled boolean not null default false,
 cities text[] not null default '{}',
 categories text[] not null default '{}',
 last_sent_at timestamptz,
 created_at timestamptz not null default now()
);
alter table public.alert_preferences enable row level security;
create policy "Own alert preferences read" on public.alert_preferences for select to authenticated using ((select auth.uid())=user_id);
create policy "Own alert preferences insert" on public.alert_preferences for insert to authenticated with check ((select auth.uid())=user_id);
create policy "Own alert preferences update" on public.alert_preferences for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "Own alert preferences delete" on public.alert_preferences for delete to authenticated using ((select auth.uid())=user_id);
create table if not exists public.ai_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 mode text not null check(mode in ('pitch','rank','bidpack')),
 requests integer not null default 0,
 input_tokens integer not null default 0,
 output_tokens integer not null default 0,
 primary key(user_id,day,mode)
);
alter table public.ai_usage enable row level security;
-- No user policies: usage counters may only be modified by trusted server code.
