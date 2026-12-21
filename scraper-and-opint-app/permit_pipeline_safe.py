#!/usr/bin/env python3
"""Offline-only CHRGE permit scraper and audit runner.

Runs the existing scraper in dry-run mode.
Never passes a production upload command.
"""

import argparse
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent

def run(input_dir, days=365, minimum=1, baseline=None):
    directory = Path(input_dir).expanduser().resolve()

    if not directory.is_dir():
        raise ValueError("Output directory must exist")

    if not isinstance(days, int) or not 1 <= days <= 730:
        raise ValueError("Days must be 1–730")

    output = directory / "chrge-permits-dry-run.json"
    report = directory / "chrge-permits-quality-report.json"

    if output.exists() or report.exists():
        raise ValueError("Refusing to overwrite outputs")

    print("STAGE 1: Scrape permits (DRY RUN ONLY)")
    command = [
        sys.executable, str(ROOT / "scraper.py"),
        "--days", str(days),
        "--dry-run",
        "--out", str(output)
    ]

    result = subprocess.run(
        command, cwd=ROOT, timeout=900
    )
    if result.returncode:
        raise RuntimeError("Permit scraper dry run failed")

    if not output.is_file():
        raise RuntimeError("Scraper did not create output JSON")

    print("STAGE 2: Validate permit records")
    audit_command = [
        sys.executable,
        str(ROOT / "permit_quality_gate.py"),
        "--input", str(output),
        "--report", str(report),
        "--minimum", str(minimum)
    ]

    if baseline is not None:
        audit_command += ["--baseline", str(baseline)]

    result = subprocess.run(
        audit_command, cwd=ROOT, timeout=120
    )
    if result.returncode:
        raise RuntimeError("Permit quality gate failed")

    summary = json.loads(report.read_text())
    if not summary.get("gate_passed"):
        raise RuntimeError("Permit quality gate did not pass")

    print("PIPELINE: PASS")
    print("DRY RUN:", output)
    print("QUALITY REPORT:", report)
    print("NO DATABASE UPLOAD")
    return output, report

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--days", type=int, default=365)
    parser.add_argument("--minimum", type=int, default=1)
    parser.add_argument("--baseline", type=int)
    args = parser.parse_args()

    try:
        run(
            args.output_dir, days=args.days,
            minimum=args.minimum, baseline=args.baseline
        )
    except (
        ValueError, RuntimeError, subprocess.TimeoutExpired
    ) as error:
        raise SystemExit("STOP: " + str(error)) from None

if __name__ == "__main__":
    main()
