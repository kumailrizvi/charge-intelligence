import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch
from permit_quality_gate import audit
from permit_pipeline_safe import run

class PermitPipelineTests(unittest.TestCase):
    def record(self, identifier="TOR-1", city="Toronto"):
        return {
            "id": identifier,
            "city": city,
            "address": "100 King St",
            "lat": 43.65,
            "lng": -79.38
        }

    def test_valid_batch(self):
        self.assertTrue(audit([self.record()])["gate_passed"])

    def test_duplicate_id_blocked(self):
        result = audit([self.record(), self.record()])
        self.assertFalse(result["gate_passed"])

    def test_missing_id_blocked(self):
        row = self.record()
        row.pop("id")
        self.assertFalse(audit([row])["gate_passed"])

    def test_missing_address_warns(self):
        row = self.record()
        row.pop("address")
        result = audit([row])
        self.assertTrue(result["gate_passed"])
        self.assertEqual(
            result["missing_addresses"]["count"], 1
        )

    def test_invalid_coordinates_blocked(self):
        row = self.record()
        row["lat"] = 130
        self.assertFalse(audit([row])["gate_passed"])

    def test_baseline_drop_blocked(self):
        result = audit(
            [self.record()], baseline=10, max_drop=30
        )
        self.assertFalse(result["gate_passed"])
        self.assertTrue(result["excessive_drop"])

    def test_minimum_volume_blocked(self):
        self.assertFalse(audit(
            [self.record()], minimum=2
        )["gate_passed"])

    def test_city_coverage(self):
        result = audit([
            self.record("TOR-1", "Toronto"),
            self.record("VAN-1", "Vancouver")
        ])
        self.assertEqual(result["city_count"], 2)

    def test_non_object_blocked(self):
        self.assertFalse(audit([
            self.record(), "bad"
        ])["gate_passed"])

    def test_safe_runner_rejects_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d, "chrge-permits-dry-run.json").write_text("[]")
            with self.assertRaises(ValueError):
                run(d)

    def test_runner_only_uses_dry_run(self):
        with tempfile.TemporaryDirectory() as d:
            with patch(
                "permit_pipeline_safe.subprocess.run"
            ) as mocked:
                mocked.return_value.returncode = 1
                with self.assertRaises(RuntimeError):
                    run(d)
                args = mocked.call_args.args[0]
                self.assertIn("--dry-run", args)
                self.assertNotIn("--apply", args)

if __name__ == "__main__":
    unittest.main(verbosity=2)
