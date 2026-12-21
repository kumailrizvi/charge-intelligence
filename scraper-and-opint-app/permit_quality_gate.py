#!/usr/bin/env python3
"""Read-only quality gate for CHRGE commercial permit records."""

import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path

MAX_RECORDS = 500000

def audit(rows, *, minimum=1, baseline=None, max_drop=30):
    if not isinstance(rows, list):
        raise ValueError("Expected a JSON array")
    if len(rows) > MAX_RECORDS:
        raise ValueError("Excessive record count")
    if minimum < 1:
        raise ValueError("Minimum must be positive")
    if not 0 <= max_drop <= 100:
        raise ValueError("Invalid maximum drop percentage")

    ids = set()
    duplicates = []
    missing_ids = []
    missing_cities = []
    missing_addresses = []
    invalid_coordinates = []
    cities = Counter()
    unexpected_types = []

    for index, record in enumerate(rows):
        if not isinstance(record, dict):
            unexpected_types.append(index)
            continue

        identifier = record.get("id")
        identifier = (
            str(identifier).strip()
            if identifier is not None else ""
        )

        if not identifier:
            missing_ids.append(index)
        elif identifier in ids:
            duplicates.append(identifier)
        else:
            ids.add(identifier)

        city = str(record.get("city") or
                   record.get("ct") or "").strip()
        if not city:
            missing_cities.append(index)
        else:
            cities[city] += 1

        address = str(record.get("address") or
                      record.get("a") or "").strip()
        if not address:
            missing_addresses.append(index)

        for lat_key, lon_key in (
            ("lat", "lng"),
            ("latitude", "longitude")
        ):
            if lat_key not in record and lon_key not in record:
                continue

            lat = record.get(lat_key)
            lon = record.get(lon_key)
            if lat in (None, "") and lon in (None, ""):
                continue

            try:
                lat = float(lat)
                lon = float(lon)
                valid = (
                    math.isfinite(lat) and
                    math.isfinite(lon) and
                    -90 <= lat <= 90 and
                    -180 <= lon <= 180
                )
            except (ValueError, TypeError):
                valid = False

            if not valid:
                invalid_coordinates.append(index)

    previous = baseline if isinstance(baseline, int) and baseline > 0 else None
    drop_percent = (
        round(100 * (previous - len(rows)) / previous, 2)
        if previous is not None else None
    )
    excessive_drop = (
        drop_percent is not None and drop_percent > max_drop
    )

    blockers = (
        len(duplicates) +
        len(missing_ids) +
        len(unexpected_types) +
        len(invalid_coordinates)
    )

    passed = (
        blockers == 0 and
        len(rows) >= minimum and
        not excessive_drop
    )

    return {
        "schema_version": 1,
        "record_count": len(rows),
        "unique_ids": len(ids),
        "cities": dict(sorted(cities.items())),
        "city_count": len(cities),
        "duplicates": {
            "count": len(duplicates),
            "examples": duplicates[:20]
        },
        "missing_ids": {
            "count": len(missing_ids),
            "examples": missing_ids[:20]
        },
        "missing_cities": {
            "count": len(missing_cities),
            "examples": missing_cities[:20]
        },
        "missing_addresses": {
            "count": len(missing_addresses),
            "examples": missing_addresses[:20]
        },
        "invalid_coordinates": {
            "count": len(invalid_coordinates),
            "examples": invalid_coordinates[:20]
        },
        "invalid_record_types": {
            "count": len(unexpected_types),
            "examples": unexpected_types[:20]
        },
        "baseline_count": previous,
        "drop_percent": drop_percent,
        "maximum_allowed_drop_percent": max_drop,
        "excessive_drop": excessive_drop,
        "minimum_required": minimum,
        "blocking_issues": blockers,
        "gate_passed": passed,
        "notes": [
            "Missing addresses and cities are reported.",
            "Missing coordinates are allowed.",
            "Count comparisons require a trusted baseline.",
            "A passing audit does not authorize database writes."
        ]
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--report", required=True)
    parser.add_argument("--minimum", type=int, default=1)
    parser.add_argument("--baseline", type=int)
    parser.add_argument("--max-drop", type=float, default=30)
    args = parser.parse_args()

    source = Path(args.input).expanduser().resolve()
    report = Path(args.report).expanduser().resolve()

    if not source.is_file():
        raise SystemExit("STOP: Input JSON missing")
    if report.exists() or report == source:
        raise SystemExit("STOP: Refusing to overwrite file")

    data = source.read_bytes()
    rows = json.loads(data.decode("utf-8-sig"))

    result = audit(
        rows,
        minimum=args.minimum,
        baseline=args.baseline,
        max_drop=args.max_drop
    )
    result["input_sha256"] = hashlib.sha256(data).hexdigest()
    result["audited_at"] = datetime.now(
        timezone.utc
    ).isoformat()

    report.parent.mkdir(parents=True, exist_ok=True)
    with report.open("x", encoding="utf-8") as output:
        json.dump(result, output, indent=2)
        output.write("\n")

    print("PERMITS:", result["record_count"])
    print("UNIQUE IDS:", result["unique_ids"])
    print("CITIES:", result["city_count"])
    print("DUPLICATES:", result["duplicates"]["count"])
    print("MISSING ADDRESSES:",
          result["missing_addresses"]["count"])
    print("INVALID COORDINATES:",
          result["invalid_coordinates"]["count"])
    print("DROP PERCENT:", result["drop_percent"])
    print("GATE:", "PASS" if result["gate_passed"] else "FAIL")
    print("REPORT:", report)

    if not result["gate_passed"]:
        raise SystemExit(1)

if __name__ == "__main__":
    main()
