-- CHRGE tender storage — PREPARATION ONLY
-- Do not execute until existing Supabase schema is inspected.
-- Project: ztdgchznmwcunbpngskb
-- Closing times have no supplied UTC offset.
-- Preserve local-clock values rather than guessing timezone.

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenders (
    source TEXT NOT NULL,
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    buyer TEXT,
    solicitation_number TEXT,
    published_on DATE,
    closing_at_local TEXT,
    amendment_number TEXT,
    notice_url TEXT,
    status TEXT,
    payload JSONB NOT NULL,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (source, external_id)
);

CREATE INDEX IF NOT EXISTS chrge_tenders_published_idx
    ON public.tenders (published_on DESC);

CREATE INDEX IF NOT EXISTS chrge_tenders_last_seen_idx
    ON public.tenders (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS public.tender_changes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source TEXT NOT NULL,
    external_id TEXT NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    changed_fields JSONB NOT NULL,
    previous_payload JSONB,
    current_payload JSONB NOT NULL,
    FOREIGN KEY (source, external_id)
        REFERENCES public.tenders (source, external_id)
        ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS chrge_tender_changes_lookup_idx
    ON public.tender_changes (
        source, external_id, observed_at DESC
    );

-- No anonymous/public access policies added yet.
ALTER TABLE public.tenders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tender_changes ENABLE ROW LEVEL SECURITY;

COMMIT;
