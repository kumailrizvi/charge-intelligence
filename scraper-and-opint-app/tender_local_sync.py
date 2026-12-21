#!/usr/bin/env python3
"""CHRGE tender pipeline. Local-only; never writes to Supabase."""

import argparse
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
STATE = Path.home() / "Library" / "Application Support" / "CHRGE" / "tenders"
BASELINE = STATE / "baseline.json"

def detector():
    path = HERE / "tender_change_detector.py"
    spec = importlib.util.spec_from_file_location("tender_detector", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(
        prefix=".chrge-", suffix=".json", dir=path.parent
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)

def main():
    ap = argparse.ArgumentParser()
    group = ap.add_mutually_exclusive_group(required=True)
    group.add_argument("--source", help="Existing CanadaBuys CSV")
    group.add_argument(
        "--download", action="store_true",
        help="Download via visible Chrome before processing"
    )
    ap.add_argument(
        "--apply", action="store_true",
        help="Advance the LOCAL baseline after a successful run"
    )
    args = ap.parse_args()

    d = detector()
    with tempfile.TemporaryDirectory(prefix="chrge-sync-") as temp:
        temp = Path(temp)
        csv_path = (
            Path(args.source).expanduser()
            if args.source else temp / "feed.csv"
        )
        normalized_path = temp / "normalized.json"

        if args.download:
            subprocess.run([
                sys.executable,
                str(HERE / "tender_downloader.py"),
                "--feed", "open",
                "--out", str(csv_path),
            ], check=True)

        if not csv_path.is_file():
            raise SystemExit("STOP: Source CSV missing")

        subprocess.run([
            sys.executable,
            str(HERE / "tender_normalizer.py"),
            "--input", str(csv_path),
            "--out", str(normalized_path),
        ], check=True)

        current = d.load(normalized_path)

        if BASELINE.exists():
            previous = d.load(BASELINE)
            if len(current) < len(previous) * 0.5:
                raise SystemExit(
                    "STOP: More than half the prior tenders absent; "
                    "refusing to advance baseline"
                )
            added, absent, changes = d.compare(previous, current)
        else:
            previous = None
            added, absent, changes = [], [], []

        report = {
            "checked_at_utc": datetime.now(
                timezone.utc
            ).isoformat(),
            "baseline_initialized": previous is not None,
            "previous_count": (
                len(previous) if previous else None
            ),
            "current_count": len(current),
            "new_ids": added,
            "absent_ids": absent,
            "changed": [
                {"id": ident, "fields": fields}
                for ident, fields in changes
            ],
        }

        print("\n=== CHRGE LOCAL SYNC REPORT ===")
        print("Current:", len(current))

        if previous is None:
            print(
                "No persistent baseline yet; "
                "first-run initialization"
            )
        else:
            print("Previous:", len(previous))
            print("New:", len(added))
            print("Changed:", len(changes))
            print(
                "Absent (not automatically closed):",
                len(absent)
            )
            for ident, fields in changes[:5]:
                print(
                    "CHANGED:",
                    ident, ", ".join(fields)
                )

        if args.apply:
            if previous is not None:
                archive = STATE / "archive"
                archive.mkdir(
                    parents=True, exist_ok=True
                )
                name = datetime.now(
                    timezone.utc
                ).strftime("%Y%m%dT%H%M%S%fZ") + ".json"
                atomic_json(
                    archive / name,
                    list(previous.values())
                )

            atomic_json(
                STATE / "latest-report.json",
                report
            )
            atomic_json(
                BASELINE,
                list(current.values())
            )
            print("PASS: Local baseline advanced")
        else:
            print(
                "PREVIEW ONLY: Persistent baseline unchanged"
            )

        print(
            "PASS: No Supabase, GitHub or Vercel operations"
        )

if __name__ == "__main__":
    main()
