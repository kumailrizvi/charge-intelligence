-- CHRGE: PREPARED ONLY. DO NOT APPLY WITHOUT EXPLICIT APPROVAL.
BEGIN;

CREATE TABLE public.company_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profile_object CHECK (jsonb_typeof(profile) = 'object'),
  CONSTRAINT profile_size CHECK (pg_column_size(profile) <= 65536)
);

ALTER TABLE public.company_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_profiles FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.company_profiles FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE
ON public.company_profiles TO authenticated;

CREATE POLICY profile_read ON public.company_profiles
FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

CREATE POLICY profile_insert ON public.company_profiles
FOR INSERT TO authenticated
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY profile_update ON public.company_profiles
FOR UPDATE TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY profile_delete ON public.company_profiles
FOR DELETE TO authenticated
USING ((SELECT auth.uid()) = user_id);

CREATE TABLE public.opportunity_alert_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  preferences jsonb NOT NULL DEFAULT
    '{"permits":true,"tenders":true,"threshold":60}'::jsonb,
  seen jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT preferences_object
    CHECK (jsonb_typeof(preferences) = 'object'),
  CONSTRAINT seen_object
    CHECK (jsonb_typeof(seen) = 'object'),
  CONSTRAINT preferences_size
    CHECK (pg_column_size(preferences) <= 8192),
  CONSTRAINT seen_size
    CHECK (pg_column_size(seen) <= 262144)
);

ALTER TABLE public.opportunity_alert_state
ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_alert_state
FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.opportunity_alert_state FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE
ON public.opportunity_alert_state TO authenticated;

CREATE POLICY alerts_read ON public.opportunity_alert_state
FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

CREATE POLICY alerts_insert ON public.opportunity_alert_state
FOR INSERT TO authenticated
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY alerts_update ON public.opportunity_alert_state
FOR UPDATE TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY alerts_delete ON public.opportunity_alert_state
FOR DELETE TO authenticated
USING ((SELECT auth.uid()) = user_id);

COMMIT;
