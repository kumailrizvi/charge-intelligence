import unittest
import tempfile
import json
import subprocess
import sys
from pathlib import Path
from tender_quality_gate import audit, valid_http_url, parse_date

class TenderQualityGateTests(unittest.TestCase):

    def valid_record(self, identifier="test-1"):
        return {
            "id": identifier,
            "t": "Road construction",
            "url": "https://canadabuys.canada.ca/example",
            "c": "2027-12-01"
        }

    def test_valid_batch(self):
        result = audit([
            self.valid_record("a"),
            self.valid_record("b")
        ])
        self.assertTrue(result["ready_for_upload"])
        self.assertEqual(result["record_count"], 2)

    def test_duplicate_ids_blocked(self):
        result = audit([
            self.valid_record(),
            self.valid_record()
        ])
        self.assertFalse(result["ready_for_upload"])
        self.assertEqual(
            result["duplicate_ids"]["count"], 1
        )

    def test_missing_link_reported(self):
        row = self.valid_record()
        row.pop("url")
        result = audit([row])
        self.assertEqual(
            result["missing_official_urls"]["count"], 1
        )
        self.assertTrue(result["ready_for_upload"])

    def test_invalid_link_blocked(self):
        row = self.valid_record()
        row["url"] = "javascript:alert(1)"
        self.assertFalse(audit([row])["ready_for_upload"])

    def test_invalid_date_blocked(self):
        row = self.valid_record()
        row["c"] = "not-a-date"
        self.assertFalse(audit([row])["ready_for_upload"])

    def test_missing_date_reported(self):
        row = self.valid_record()
        row.pop("c")
        result = audit([row])
        self.assertEqual(
            result["missing_closing_dates"]["count"], 1
        )
        self.assertTrue(result["ready_for_upload"])

    def test_empty_input_blocked(self):
        with self.assertRaises(ValueError):
            audit([])

    def test_non_object_blocked(self):
        result = audit([self.valid_record(), "bad"])
        self.assertFalse(result["ready_for_upload"])

    def test_invalid_urls(self):
        self.assertFalse(valid_http_url("file:///tmp/data"))
        self.assertFalse(valid_http_url(""))
        self.assertTrue(valid_http_url("https://example.com"))

    def test_dates(self):
        self.assertEqual(parse_date("2027-12-01"), "2027-12-01")
        self.assertIsNone(parse_date("2027-99-01"))

    def test_cli_report_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            d = Path(directory)
            source = d / "input.json"
            report = d / "report.json"
            source.write_text(json.dumps([self.valid_record()]))

            command = [
                sys.executable,
                str(Path(__file__).with_name(
                    "tender_quality_gate.py"
                )),
                "--input", str(source),
                "--report", str(report)
            ]

            first = subprocess.run(
                command, capture_output=True, text=True
            )
            self.assertEqual(first.returncode, 0, first.stderr)
            self.assertTrue(report.exists())
            self.assertTrue(
                json.loads(report.read_text())["gate_passed"]
            )

            second = subprocess.run(
                command, capture_output=True, text=True
            )
            self.assertNotEqual(second.returncode, 0)

if __name__ == "__main__":
    unittest.main(verbosity=2)
