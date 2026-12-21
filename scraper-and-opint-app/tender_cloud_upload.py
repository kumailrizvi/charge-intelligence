#!/usr/bin/env python3
"""CHRGE CanadaBuys -> Supabase ingestion uploader.

Default: offline preview, no network.
Live mode requires explicit --apply, project confirmation,
and Supabase credentials. Do not use --apply until approved.
"""

import argparse
import hashlib
import json
import os
import sys
from datetime import date, datetime
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse

PROJECT_ID = "ztdgchznmwcunbpngskb"
BATCH_SIZE = 500
REQUIRED = ("id", "t", "b", "s", "c", "status")


def load_and_validate(path):
    data = json.loads(Path(path).read_text())

    if not isinstance(data, list) or not data:
        raise ValueError("Expected a nonempty JSON list")

    ids = set()

    for index, item in enumerate(data):
        if not isinstance(item, dict):
            raise ValueError(f"Row {index} is not an object")

        for field in REQUIRED:
            value = item.get(field)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(
                    f"Row {index}: invalid required field {field}"
                )

        ident = item["id"]

        if ident in ids:
            raise ValueError(f"Duplicate tender ID: {ident}")

        ids.add(ident)

        if item.get("p"):
            date.fromisoformat(item["p"])

        datetime.fromisoformat(item["c"])

        url = item.get("url")

        if url:
            parsed = urlparse(url)
            if parsed.scheme not in ("https", "http") or not parsed.netloc:
                raise ValueError(f"Invalid notice URL: {ident}")

    return data


def chunks(rows):
    for start in range(0, len(rows), BATCH_SIZE):
        yield rows[start:start + BATCH_SIZE]


def upload_batch(rows, supabase_url, service_key):
    endpoint = (
        supabase_url.rstrip("/")
        + "/rest/v1/rpc/ingest_canadabuys_tenders"
    )

    payload = json.dumps(
        {"batch": rows},
        separators=(",", ":")
    ).encode("utf-8")

    request = Request(
        endpoint,
        data=payload,
        headers={
            "apikey": service_key,
            "Authorization": "Bearer " + service_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )

    with urlopen(request, timeout=120) as response:
        result = json.loads(response.read().decode("utf-8"))

    if not isinstance(result, dict):
        raise ValueError("Unexpected Supabase response")

    for field in ("inserted", "updated", "unchanged"):
        if not isinstance(result.get(field), int):
            raise ValueError("Invalid ingestion response: " + field)

    total = sum(result[k] for k in (
        "inserted", "updated", "unchanged"
    ))

    if total != len(rows):
        raise ValueError("Supabase processed an unexpected row count")

    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--input",
        default="/tmp/chrge-normalized-tenders.json"
    )
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--confirm-project", default="")
    args = parser.parse_args()

    rows = load_and_validate(args.input)
    batches = list(chunks(rows))

    print("=== CHRGE CLOUD TENDER UPLOADER ===")
    print("Records validated:", len(rows))
    print("Batch size:", BATCH_SIZE)
    print("Number of batches:", len(batches))

    for number, batch in enumerate(batches, 1):
        content = json.dumps(
            batch, sort_keys=True, separators=(",", ":")
        ).encode()
        digest = hashlib.sha256(content).hexdigest()[:12]
        print(
            f"Batch {number}: {len(batch)} records "
            f"| checksum {digest}"
        )

    if not args.apply:
        print("PASS: Offline dry-run complete")
        print("PASS: No network access or Supabase writes")
        return

    if args.confirm_project != PROJECT_ID:
        raise ValueError("STOP: Project confirmation mismatch")

    url = os.environ.get("SUPABASE_URL", "")
    key = os.environ.get("SUPABASE_SERVICE_KEY", "")

    if not url or not key:
        raise ValueError("Missing Supabase environment credentials")

    parsed = urlparse(url)

    if (
        parsed.scheme != "https"
        or parsed.hostname != PROJECT_ID + ".supabase.co"
        or parsed.username is not None
        or parsed.password is not None
        or parsed.port is not None
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("STOP: Supabase project URL mismatch")

    print("LIVE INGESTION ENABLED")

    totals = {"inserted": 0, "updated": 0, "unchanged": 0}

    for number, batch in enumerate(batches, 1):
        try:
            result = upload_batch(batch, url, key)
        except (HTTPError, URLError, ValueError) as exc:
            print(
                f"STOP: Batch {number} failed. "
                "Inspect the database before retrying.",
                file=sys.stderr
            )
            raise SystemExit(1) from None

        for key_name in totals:
            totals[key_name] += result[key_name]

        print(f"Batch {number} committed:", result)

    print("TOTAL:", totals)


if __name__ == "__main__":
    main()
