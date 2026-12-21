#!/usr/bin/env python3
"""Offline data-quality audit for CHRGE normalized tenders.

Read-only source processing. No network calls or Supabase access.
A failed audit never modifies the input file.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlparse

REQUIRED = ("id", "t")
MAX_RECORDS = 200000
MAX_ID_LENGTH = 300

def parse_date(value):
    if not value:
        return None
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text:
        return None
    try:
        return datetime.fromisoformat(
            text.replace("Z", "+00:00")
        ).date().isoformat()
    except ValueError:
        return None

def valid_http_url(value):
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        parsed = urlparse(value.strip())
        return (
            parsed.scheme in ("http", "https")
            and bool(parsed.hostname)
            and not parsed.username
            and not parsed.password
        )
    except ValueError:
        return False

def find_source_url(record):
    for key in ("url", "source_url", "notice_url"):
        value = record.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""

def record_fingerprint(record):
    content = json.dumps(
        record, sort_keys=True,
        ensure_ascii=False, separators=(",", ":"),
        default=str
    )
    return hashlib.sha256(
        content.encode("utf-8")
    ).hexdigest()

def audit(rows):
    if not isinstance(rows, list):
        raise ValueError("Expected a JSON array of tenders")
    if not rows:
        raise ValueError("Input contains zero tenders")
    if len(rows) > MAX_RECORDS:
        raise ValueError("Input exceeds maximum record count")

    problems = []
    missing_urls = []
    invalid_urls = []
    missing_closing_dates = []
    invalid_closing_dates = []
    missing_titles = []
    duplicates = []
    ids = set()
    sources = Counter()
    statuses = Counter()
    seen_fingerprints = set()
    identical_content = 0

    for index, item in enumerate(rows):
        if not isinstance(item, dict):
            problems.append({
                "index": index, "issue": "record_not_object"
            })
            continue

        id_value = item.get("id")
        identifier = str(id_value).strip() if id_value is not None else ""

        if not identifier or len(identifier) > MAX_ID_LENGTH:
            problems.append({
                "index": index, "issue": "invalid_id"
            })
            continue

        if identifier in ids:
            duplicates.append(identifier)
        ids.add(identifier)

        title = item.get("t") or item.get("title") or ""
        if not isinstance(title, str) or not title.strip():
            missing_titles.append(identifier)

        url = find_source_url(item)
        if not url:
            missing_urls.append(identifier)
        elif not valid_http_url(url):
            invalid_urls.append(identifier)

        closing = (
            item.get("c")
            or item.get("closing_at_local")
            or item.get("closing_date")
        )
        if not closing:
            missing_closing_dates.append(identifier)
        elif not parse_date(closing):
            invalid_closing_dates.append(identifier)

        source = str(item.get("source") or "unknown")
        status = str(item.get("status") or "unknown")
        sources[source] += 1
        statuses[status] += 1

        fingerprint = record_fingerprint(item)
        if fingerprint in seen_fingerprints:
            identical_content += 1
        seen_fingerprints.add(fingerprint)

    blockers = (
        len(problems) + len(duplicates) +
        len(missing_titles) + len(invalid_urls) +
        len(invalid_closing_dates)
    )

    return {
        "schema_version": 1,
        "record_count": len(rows),
        "unique_ids": len(ids),
        "ready_for_upload": blockers == 0,
        "blocking_issues": blockers,
        "duplicate_ids": {
            "count": len(duplicates),
            "examples": duplicates[:20]
        },
        "invalid_records": {
            "count": len(problems),
            "examples": problems[:20]
        },
        "missing_titles": {
            "count": len(missing_titles),
            "examples": missing_titles[:20]
        },
        "missing_official_urls": {
            "count": len(missing_urls),
            "examples": missing_urls[:20]
        },
        "invalid_urls": {
            "count": len(invalid_urls),
            "examples": invalid_urls[:20]
        },
        "missing_closing_dates": {
            "count": len(missing_closing_dates),
            "examples": missing_closing_dates[:20]
        },
        "invalid_closing_dates": {
            "count": len(invalid_closing_dates),
            "examples": invalid_closing_dates[:20]
        },
        "identical_content_records": identical_content,
        "source_breakdown": dict(sources),
        "status_breakdown": dict(statuses),
        "notes": [
            "Missing official URLs are reported, not invented.",
            "Missing closing dates are reported, not guessed.",
            "This audit does not prove URLs are reachable.",
            "Dates without timezone offsets are checked for format only.",
            "A passing audit does not authorize an upload."
        ]
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--report", required=True)
    parser.add_argument(
        "--strict-links", action="store_true",
        help="Also fail when official URLs are missing"
    )
    args = parser.parse_args()

    source = Path(args.input).expanduser().resolve()
    report = Path(args.report).expanduser().resolve()

    if not source.is_file():
        raise SystemExit("STOP: Input JSON not found")
    if report.exists():
        raise SystemExit("STOP: Report already exists; refusing overwrite")
    if source == report:
        raise SystemExit("STOP: Report cannot overwrite input")

    rows = json.loads(source.read_text(encoding="utf-8"))
    result = audit(rows)
    result["input_sha256"] = hashlib.sha256(
        source.read_bytes()
    ).hexdigest()

    strict_failure = (
        args.strict_links and
        result["missing_official_urls"]["count"] > 0
    )

    result["strict_links_enabled"] = args.strict_links
    result["gate_passed"] = (
        result["ready_for_upload"] and not strict_failure
    )

    report.parent.mkdir(parents=True, exist_ok=True)
    with report.open("x", encoding="utf-8") as output:
        json.dump(result, output, indent=2, ensure_ascii=False)
        output.write("\n")

    print("RECORDS:", result["record_count"])
    print("UNIQUE IDS:", result["unique_ids"])
    print("DUPLICATE IDS:", result["duplicate_ids"]["count"])
    print("MISSING OFFICIAL URLS:",
          result["missing_official_urls"]["count"])
    print("INVALID URLS:", result["invalid_urls"]["count"])
    print("MISSING CLOSING DATES:",
          result["missing_closing_dates"]["count"])
    print("INVALID CLOSING DATES:",
          result["invalid_closing_dates"]["count"])
    print("BLOCKING ISSUES:", result["blocking_issues"])
    print("GATE:", "PASS" if result["gate_passed"] else "FAIL")
    print("REPORT:", report)

    if not result["gate_passed"]:
        raise SystemExit(1)

if __name__ == "__main__":
    main()
