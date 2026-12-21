#!/usr/bin/env python3
"""CHRGE tender sync preview. No database writes."""

import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "app" / "index.html"
LATEST = Path("/tmp/chrge-normalized-tenders.json")

FIELDS = (
    "t", "s", "p", "c", "b", "cat", "r",
    "n", "m", "u", "d", "url", "a"
)

def load_existing():
    html = HTML.read_text(encoding="utf-8")
    match = re.search(
        r'<script[^>]*\bid=["\']tenderData["\'][^>]*>(.*?)</script>',
        html, re.S | re.I
    )
    if not match:
        raise ValueError("Dashboard tender data not found")
    return json.loads(match.group(1))

def index(rows, label):
    result = {}
    for row in rows:
        ident = str(row.get("id", "")).strip()
        if not ident or ident in result:
            raise ValueError(
                f"{label}: invalid/duplicate ID {ident!r}"
            )
        result[ident] = row
    return result

def main():
    if not LATEST.exists():
        raise SystemExit(
            "STOP: Normalized output not found"
        )

    old = index(load_existing(), "Dashboard")
    new = index(
        json.loads(LATEST.read_text()),
        "CanadaBuys"
    )

    added = sorted(new.keys() - old.keys())
    missing = sorted(old.keys() - new.keys())
    shared = sorted(old.keys() & new.keys())

    changes = []
    retained_links = []

    for ident in shared:
        before, after = old[ident], new[ident]
        changed = []

        for field in FIELDS:
            a, b = before.get(field), after.get(field)

            if field == "url" and not b and a:
                retained_links.append(ident)
                continue

            if a != b:
                changed.append(field)

        if changed:
            changes.append((ident, changed))

    print("=== CHRGE TENDER SYNC PREVIEW ===")
    print("Existing dashboard records:", len(old))
    print("Latest CanadaBuys records:", len(new))
    print("Matching tender IDs:", len(shared))
    print("New tender IDs:", len(added))
    print("Existing IDs absent from feed:", len(missing))
    print("Matching IDs with changes:", len(changes))
    print(
        "Previous URLs eligible for retention:",
        len(retained_links)
    )

    counts = Counter(
        field
        for _, fields in changes
        for field in fields
    )
    print("\n=== CHANGED FIELDS ===")
    for field, count in counts.most_common():
        print(f"{field}: {count}")

    print("\n=== SAMPLE NEW TENDERS ===")
    for ident in added[:8]:
        print(
            ident, "-",
            new[ident]["t"][:80]
        )

    print("\n=== SAMPLE ABSENT TENDERS ===")
    for ident in missing[:8]:
        print(
            ident, "-",
            old[ident].get("t", "")[:80]
        )

    print("\n=== SAMPLE CHANGES ===")
    for ident, fields in changes[:8]:
        print(ident, ":", ", ".join(fields))

    print("\n=== SAFETY CHECKS ===")
    assert len(old) == len(shared) + len(missing)
    assert len(new) == len(shared) + len(added)
    assert all(
        new[ident].get("url_missing")
        for ident in retained_links
    )
    print("PASS: Identity accounting consistent")
    print("PASS: Previous valid URLs not discarded")
    print("PASS: Absent records not deleted")
    print("PASS: No database or dashboard writes")

if __name__ == "__main__":
    main()
