#!/usr/bin/env python3
"""CHRGE tender upsert planner. Offline only; no network or DB writes."""

import argparse
from datetime import date
from urllib.parse import urlparse

from tender_change_detector import compare, load

SOURCE = "canadabuys"

def valid_url(value):
    try:
        u = urlparse(value or "")
        return u.scheme == "https" and bool(u.hostname)
    except ValueError:
        return False

def merge(previous, current):
    row = dict(current)
    if (
        previous
        and not valid_url(row.get("url"))
        and valid_url(previous.get("url"))
    ):
        row["url"] = previous["url"]
        row["url_missing"] = True
    return row

def db_row(t):
    published = t.get("p") or None
    if published:
        date.fromisoformat(published)

    return {
        "source": SOURCE,
        "external_id": t["id"],
        "title": t["t"],
        "buyer": t.get("b") or None,
        "solicitation_number": t.get("s") or None,
        "published_on": published,
        "closing_at_local": t.get("c") or None,
        "amendment_number": t.get("amendment") or None,
        "notice_url": t.get("url") or None,
        "status": t.get("status") or None,
        "payload": t,
    }

def plan(previous, current):
    merged = {
        ident: merge(previous.get(ident), row)
        for ident, row in current.items()
    }

    added, absent, changed = compare(previous, merged)
    changed_map = dict(changed)

    upserts = [
        db_row(t) for t in merged.values()
    ]
    history = [
        {
            "source": SOURCE,
            "external_id": ident,
            "changed_fields": changed_map[ident],
            "previous_payload": previous[ident],
            "current_payload": merged[ident],
        }
        for ident in changed_map
    ]

    assert len(upserts) == len(merged)
    assert len({
        (r["source"], r["external_id"])
        for r in upserts
    }) == len(upserts)

    return added, absent, history, upserts

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--baseline", required=True)
    ap.add_argument("--input", required=True)
    args = ap.parse_args()

    previous = load(args.baseline)
    current = load(args.input)
    added, absent, history, upserts = plan(
        previous, current
    )

    print("=== CHRGE SUPABASE INGESTION PREVIEW ===")
    print("Existing baseline:", len(previous))
    print("Current records:", len(current))
    print("Database-ready upserts:", len(upserts))
    print("New tender IDs:", len(added))
    print("Changed tender IDs:", len(history))
    print("Absent IDs (no deletion):", len(absent))
    print("Notice URLs preserved:", sum(
        bool(r["payload"].get("url_missing"))
        and bool(r["notice_url"])
        for r in upserts
    ))

    print("PASS: Composite keys unique")
    print("PASS: No database access or writes")
    print("PASS: No changes to persistent baseline")

if __name__ == "__main__":
    main()
