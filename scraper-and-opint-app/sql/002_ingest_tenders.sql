-- CHRGE Step 68: transactional tender ingestion
-- LOCAL PREPARATION ONLY. Do not execute yet.
-- Target: ztdgchznmwcunbpngskb

BEGIN;

CREATE FUNCTION public.ingest_canadabuys_tenders(batch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    item jsonb;
    existing public.tenders%ROWTYPE;
    incoming jsonb;
    tender_id text;
    tender_title text;
    tender_url text;
    seen_ids text[] := ARRAY[]::text[];
    changed_keys jsonb;
    inserted_count integer := 0;
    updated_count integer := 0;
    unchanged_count integer := 0;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Unauthorized tender ingestion';
    END IF;

    IF batch IS NULL
       OR jsonb_typeof(batch) IS DISTINCT FROM 'array'
       OR jsonb_array_length(batch) NOT BETWEEN 1 AND 500 THEN
        RAISE EXCEPTION 'Expected an array of 1 to 500 tenders';
    END IF;

    -- Serialize calls using this ingestion function.
    PERFORM pg_catalog.pg_advisory_xact_lock(882234, 18);

    FOR item IN
        SELECT value
        FROM jsonb_array_elements(batch) AS elements(value)
    LOOP
        IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN
            RAISE EXCEPTION 'Tender must be a JSON object';
        END IF;

        tender_id := NULLIF(btrim(item->>'id'), '');
        tender_title := NULLIF(btrim(item->>'t'), '');

        IF tender_id IS NULL OR tender_title IS NULL THEN
            RAISE EXCEPTION 'Tender ID and title are required';
        END IF;

        IF tender_id = ANY(seen_ids) THEN
            RAISE EXCEPTION
                'Duplicate tender ID in batch: %', tender_id;
        END IF;
        seen_ids := array_append(seen_ids, tender_id);

        incoming := item;

        SELECT * INTO existing
        FROM public.tenders
        WHERE source = 'canadabuys'
          AND external_id = tender_id
        FOR UPDATE;

        tender_url := NULLIF(btrim(incoming->>'url'), '');

        IF FOUND THEN
            IF tender_url IS NULL
               AND existing.notice_url IS NOT NULL THEN
                tender_url := existing.notice_url;
                incoming := jsonb_set(
                    incoming, '{url}',
                    to_jsonb(tender_url), true
                );
            END IF;

            IF existing.payload IS DISTINCT FROM incoming THEN
                SELECT COALESCE(
                    jsonb_agg(k ORDER BY k), '[]'::jsonb
                )
                INTO changed_keys
                FROM (
                    SELECT k
                    FROM jsonb_object_keys(
                        existing.payload || incoming
                    ) AS keys(k)
                    WHERE existing.payload->k
                      IS DISTINCT FROM incoming->k
                ) differences;

                UPDATE public.tenders
                SET title = tender_title,
                    buyer = NULLIF(incoming->>'b', ''),
                    solicitation_number = NULLIF(incoming->>'s', ''),
                    published_on = NULLIF(incoming->>'p', '')::date,
                    closing_at_local = NULLIF(incoming->>'c', ''),
                    amendment_number = NULLIF(incoming->>'amendment', ''),
                    notice_url = tender_url,
                    status = NULLIF(incoming->>'status', ''),
                    payload = incoming,
                    last_seen_at = now()
                WHERE source = 'canadabuys'
                  AND external_id = tender_id;

                -- Only material tender changes create history events.
                -- Metadata and notice URL changes still update the
                -- tender record without generating amendment alerts.
                IF changed_keys ?| ARRAY[
                    't',
                    'b',
                    's',
                    'p',
                    'c',
                    'amendment',
                    'status'
                ] THEN
                    INSERT INTO public.tender_changes (
                        source, external_id, changed_fields,
                        previous_payload, current_payload
                    )
                    VALUES (
                        'canadabuys', tender_id, changed_keys,
                        existing.payload, incoming
                    );
                END IF;

                updated_count := updated_count + 1;
            ELSE
                UPDATE public.tenders
                SET last_seen_at = now()
                WHERE source = 'canadabuys'
                  AND external_id = tender_id;

                unchanged_count := unchanged_count + 1;
            END IF;
        ELSE
            INSERT INTO public.tenders (
                source, external_id, title, buyer,
                solicitation_number, published_on,
                closing_at_local, amendment_number,
                notice_url, status, payload
            )
            VALUES (
                'canadabuys', tender_id, tender_title,
                NULLIF(incoming->>'b', ''),
                NULLIF(incoming->>'s', ''),
                NULLIF(incoming->>'p', '')::date,
                NULLIF(incoming->>'c', ''),
                NULLIF(incoming->>'amendment', ''),
                tender_url,
                NULLIF(incoming->>'status', ''),
                incoming
            );

            inserted_count := inserted_count + 1;
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'inserted', inserted_count,
        'updated', updated_count,
        'unchanged', unchanged_count
    );
END;
$function$;

REVOKE ALL ON FUNCTION
    public.ingest_canadabuys_tenders(jsonb)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.ingest_canadabuys_tenders(jsonb)
    TO service_role;

COMMIT;
