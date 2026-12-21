#!/usr/bin/env python3
"""Offline city coverage guard. Never uploads or modifies source data."""
import argparse
import json
from pathlib import Path

def audit(baseline, report):
    reference = baseline["city_counts"]
    current = report.get("cities", {})
    issues = []

    if report.get("gate_passed") is not True:
        issues.append("Source quality gate did not pass")

    if not isinstance(current, dict):
        return ["Invalid municipality counts"]

    for city, expected in reference.items():
        actual = current.get(city)

        if not isinstance(actual, int) or actual < 0:
            issues.append(f"{city}: missing or invalid count")
            continue

        drop = 100 * (expected - actual) / expected
        if drop > baseline["maximum_city_drop_percent"]:
            issues.append(
                f"{city}: {expected} -> {actual}, "
                f"decline {drop:.1f}%"
            )

    total = report.get("record_count")
    if not isinstance(total, int) or total < 0:
        issues.append("Missing valid total record count")
    else:
        drop = 100 * (baseline["total"] - total) / baseline["total"]
        if drop > baseline["maximum_total_drop_percent"]:
            issues.append(f"Overall record decline {drop:.1f}%")

    if len(current) < len(reference):
        issues.append("Expected municipalities missing")

    return issues

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline", required=True)
    parser.add_argument("--report", required=True)
    args = parser.parse_args()

    baseline = json.loads(Path(args.baseline).read_text())
    report = json.loads(Path(args.report).read_text())

    issues = audit(baseline, report)
    print("Expected municipalities:", len(baseline["city_counts"]))
    print("Expected baseline records:", baseline["total"])
    print("Current reported records:", report.get("record_count"))

    if issues:
        for issue in issues:
            print("FAIL:", issue)
        raise SystemExit("STOP: Municipality coverage guard failed")

    print("PASS: Municipality coverage guard")
    print("NOTE: Baseline is provisional; not proof of source freshness")

if __name__ == "__main__":
    main()
