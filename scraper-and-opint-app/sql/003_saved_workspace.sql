-- CHRGE saved workspace migration.
-- PREPARATION ONLY. Do not apply without explicit approval.
BEGIN;

CREATE TABLE IF NOT EXISTS public.saved_opportunities (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('tender','permit')),
  external_id text NOT NULL CHECK (length(external_id) BETWEEN 1 AND 200),
  title text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT '',
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, type, external_id)
);

CREATE TABLE IF NOT EXISTS public.saved_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('tender','permit')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  filters jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(filters) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS saved_opportunities_recent_idx
  ON public.saved_opportunities(user_id, saved_at DESC);

CREATE INDEX IF NOT EXISTS saved_searches_user_idx
  ON public.saved_searches(user_id, created_at DESC);

ALTER TABLE public.saved_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_searches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.saved_opportunities FROM PUBLIC, anon;
REVOKE ALL ON public.saved_searches FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.saved_opportunities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.saved_searches TO authenticated;

CREATE POLICY "saved_opportunities_select_own"
  ON public.saved_opportunities FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_opportunities_insert_own"
  ON public.saved_opportunities FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_opportunities_update_own"
  ON public.saved_opportunities FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_opportunities_delete_own"
  ON public.saved_opportunities FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_searches_select_own"
  ON public.saved_searches FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_searches_insert_own"
  ON public.saved_searches FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_searches_update_own"
  ON public.saved_searches FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_searches_delete_own"
  ON public.saved_searches FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

COMMIT;
