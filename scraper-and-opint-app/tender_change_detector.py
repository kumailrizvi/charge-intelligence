#!/usr/bin/env python3
"""Compare consecutive CHRGE tender snapshots. Local-only."""

import argparse
import json
import re
import html
from pathlib import Path

FIELDS = (
    "t", "s", "p", "c", "b", "cat", "r",
    "n", "m", "u", "d", "url", "a",
    "amendment", "amended_at", "status",
    "delivery_regions"
)

def canonical(value):
    if isinstance(value, list):
        return sorted(set(canonical(x) for x in value))
    if isinstance(value, str):
        text = html.unescape(value)
        text = re.sub(r"<[^>]+>", " ", text)
        return " ".join(text.split())
    return value

def load(path):
    rows = json.loads(
        Path(path).read_text(encoding="utf-8")
    )
    if not isinstance(rows, list) or not rows:
        raise ValueError("Expected nonempty tender list")

    result = {}
    for row in rows:
        ident = row.get("id")
        if not isinstance(ident, str) or not ident.strip():
            raise ValueError("Invalid tender ID")
        if ident in result:
            raise ValueError(f"Duplicate ID: {ident}")
        result[ident] = row
    return result

def compare(old, new):
    added = sorted(new.keys() - old.keys())
    absent = sorted(old.keys() - new.keys())
    changes = []

    for ident in sorted(old.keys() & new.keys()):
        changed = [
            field for field in FIELDS
            if canonical(old[ident].get(field)) !=
               canonical(new[ident].get(field))
        ]
        if changed:
            changes.append((ident, changed))

    return added, absent, changes

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--baseline", required=True)
    parser.add_argument("--init", action="store_true")
    args = parser.parse_args()

    current = load(args.input)
    baseline = Path(args.baseline)

    if args.init:
        if baseline.exists():
            raise SystemExit(
                "STOP: Baseline exists; refusing overwrite"
            )
        baseline.parent.mkdir(
            parents=True, exist_ok=True
        )
        baseline.write_text(
            Path(args.input).read_text(encoding="utf-8"),
            encoding="utf-8"
        )
        print(
            "PASS: Initial baseline created "
            f"({len(current)} tenders)"
        )
        print("No alerts generated on initialization")
        return

    if not baseline.is_file():
        raise SystemExit(
            "STOP: Baseline missing; run with --init"
        )

    old = load(baseline)
    added, absent, changes = compare(old, current)

    print("=== CHRGE INCREMENTAL TENDER COMPARISON ===")
    print("Baseline tenders:", len(old))
    print("Current tenders:", len(current))
    print("New:", len(added))
    print(
        "Absent (not automatically closed):",
        len(absent)
    )
    print("Changed:", len(changes))

    for ident in added[:5]:
        print("NEW:", ident)
    for ident in absent[:5]:
        print("ABSENT:", ident)
    for ident, fields in changes[:15]:
        print(
            "CHANGED:", ident, ", ".join(fields)
        )

    print("PASS: Comparison finished")
    print("PASS: Baseline unchanged; no database writes")

if __name__ == "__main__":
    main()
