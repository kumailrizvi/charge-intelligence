#!/usr/bin/env python3
"""CHRGE offline tender processing pipeline.

CSV -> normalizer -> quality gate -> uploader dry run.

No production upload argument, credentials, or network calls.
All stages stop immediately on failure.
"""

import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent

def run(command):
    result = subprocess.run(
        command,
        cwd=ROOT,
        text=True,
        capture_output=True,
        timeout=180
    )
    if result.stdout:
        print(result.stdout.rstrip())
    if result.returncode:
        if result.stderr:
            print(result.stderr.rstrip(), file=sys.stderr)
        raise RuntimeError(
            "Pipeline stage failed: " +
            Path(command[1]).name
        )

def process(source, output_dir, strict_links=False):
    source = Path(source).expanduser().resolve()
    output_dir = Path(output_dir).expanduser().resolve()

    if not source.is_file() or source.suffix.lower() != ".csv":
        raise ValueError("Input must be an existing CSV file")

    if not output_dir.is_dir():
        raise ValueError("Output directory must already exist")

    normalized = output_dir / "chrge-tenders-normalized.json"
    report = output_dir / "chrge-tenders-quality-report.json"

    if normalized.exists() or report.exists():
        raise ValueError(
            "Outputs already exist; refusing overwrite"
        )

    print("STAGE 1: Normalize CanadaBuys CSV")
    run([
        sys.executable,
        str(ROOT / "tender_normalizer.py"),
        "--input", str(source),
        "--out", str(normalized)
    ])

    print("\nSTAGE 2: Audit tender quality")
    command = [
        sys.executable,
        str(ROOT / "tender_quality_gate.py"),
        "--input", str(normalized),
        "--report", str(report)
    ]
    if strict_links:
        command.append("--strict-links")
    run(command)

    audit = json.loads(report.read_text(encoding="utf-8"))
    if not audit.get("gate_passed"):
        raise ValueError("Tender quality audit did not pass")

    print("\nSTAGE 3: Offline uploader validation")
    # No --apply argument is accepted or supplied.
    run([
        sys.executable,
        str(ROOT / "tender_cloud_upload.py"),
        "--input", str(normalized)
    ])

    print("\nPIPELINE: PASS")
    print("NORMALIZED:", normalized)
    print("QUALITY REPORT:", report)
    print("TENDER COUNT:", audit["record_count"])
    print("No network upload or database writes")
    return normalized, report

def main():
    parser = argparse.ArgumentParser(
        description="CHRGE safe offline tender pipeline"
    )
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--strict-links", action="store_true")
    args = parser.parse_args()

    try:
        process(
            args.input,
            args.output_dir,
            args.strict_links
        )
    except (ValueError, RuntimeError, subprocess.TimeoutExpired) as exc:
        raise SystemExit("STOP: " + str(exc)) from None

if __name__ == "__main__":
    main()
