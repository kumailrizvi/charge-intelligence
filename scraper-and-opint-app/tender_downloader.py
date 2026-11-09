#!/usr/bin/env python3
"""CHRGE CanadaBuys downloader — local CSV only, no database writes."""

import argparse
import csv
import os
import platform
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = "https://canadabuys.canada.ca/opendata/pub/"
FEEDS = {
    "open": "openTenderNotice-ouvertAvisAppelOffres.csv",
    "new": "newTenderNotice-nouvelAvisAppelOffres.csv",
}
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

REQUIRED = {
    "title-titre-eng",
    "referenceNumber-numeroReference",
    "publicationDate-datePublication",
    "tenderClosingDate-appelOffresDateCloture",
    "noticeURL-URLavis-eng",
}

def validate(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        fields = set(reader.fieldnames or [])
        missing = REQUIRED - fields
        if missing:
            raise ValueError(f"Missing CSV columns: {sorted(missing)}")

        total = 0
        references = set()
        duplicates = 0
        for row in reader:
            ref = (
                row["referenceNumber-numeroReference"] or ""
            ).strip()
            if not ref:
                raise ValueError(
                    f"Missing reference number on row {total + 2}"
                )
            if ref in references:
                duplicates += 1
            references.add(ref)
            total += 1

    if not total:
        raise ValueError("CSV contains zero tenders")
    if duplicates:
        raise ValueError(
            f"{duplicates} duplicate reference numbers"
        )

    return total, len(fields)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--feed", choices=FEEDS, default="open"
    )
    parser.add_argument(
        "--out", default="/tmp/chrge-tenders-latest.csv"
    )
    args = parser.parse_args()

    destination = Path(args.out).expanduser().resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)

    system = platform.system()
    if system == "Darwin":
        chrome = Path(CHROME)
        if not chrome.is_file():
            raise SystemExit("STOP: macOS Google Chrome not found")
        browser_options = {"executable_path": str(chrome)}
    elif system == "Linux":
        if not os.environ.get("DISPLAY"):
            raise SystemExit(
                "STOP: Linux headed Chrome requires DISPLAY; "
                "run under xvfb-run"
            )
        browser_options = {}
    else:
        raise SystemExit(
            f"STOP: Unsupported platform: {system}"
        )

    print(
        f"Downloading CanadaBuys {args.feed} feed",
        flush=True
    )
    url = BASE + FEEDS[args.feed]

    with tempfile.TemporaryDirectory(
        prefix="chrge-tenders-"
    ) as temp:
        tempdir = Path(temp)
        staged = tempdir / "download.csv"

        with sync_playwright() as p:
            context = p.chromium.launch_persistent_context(
                str(tempdir / "chrome-profile"),
                headless=False,
                **browser_options,
                accept_downloads=True,
            )
            try:
                page = (
                    context.pages[0]
                    if context.pages else context.new_page()
                )

                with page.expect_download(
                    timeout=60000
                ) as download_info:
                    try:
                        page.goto(
                            url,
                            wait_until="commit",
                            timeout=45000
                        )
                    except Exception as exc:
                        if "Download is starting" not in str(exc):
                            raise

                download = download_info.value
                if download.failure():
                    raise RuntimeError(
                        f"Download failed: {download.failure()}"
                    )
                download.save_as(str(staged))
            finally:
                context.close()

        total, columns = validate(staged)
        print(
            f"PASS: {total} unique tenders, "
            f"{columns} columns"
        )

        fd, atomic_path = tempfile.mkstemp(
            prefix=".chrge-tenders-",
            suffix=".csv",
            dir=str(destination.parent),
        )
        os.close(fd)
        try:
            Path(atomic_path).write_bytes(
                staged.read_bytes()
            )
            os.replace(atomic_path, destination)
        finally:
            Path(atomic_path).unlink(missing_ok=True)

        print(
            f"PASS: Saved validated CSV to {destination}"
        )
        print(
            "PASS: No Supabase writes or GitHub operations"
        )

if __name__ == "__main__":
    main()
