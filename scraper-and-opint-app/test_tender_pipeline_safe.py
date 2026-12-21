import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch
from tender_pipeline_safe import process

class SafeTenderPipelineTests(unittest.TestCase):

    def test_missing_input_is_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError):
                process(Path(d) / "missing.csv", d)

    def test_non_csv_input_is_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "file.txt"
            p.write_text("test")
            with self.assertRaises(ValueError):
                process(p, d)

    def test_preexisting_output_is_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "test.csv"
            p.write_text("id,title\n1,Test")
            (Path(d) / "chrge-tenders-normalized.json").write_text("[]")
            with self.assertRaises(ValueError):
                process(p, d)

    def test_invalid_quality_gate_stops_uploader(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "test.csv"
            p.write_text("test")
            calls = []

            def fake_run(command):
                calls.append(command)
                if "tender_quality_gate.py" in command[1]:
                    raise RuntimeError("Quality check failed")

            with patch(
                "tender_pipeline_safe.run",
                side_effect=fake_run
            ):
                with self.assertRaises(RuntimeError):
                    process(p, d)

            self.assertEqual(len(calls), 2)
            self.assertFalse(
                any("tender_cloud_upload.py" in c[1] for c in calls)
            )

    def test_no_apply_flag_present(self):
        src = Path(__file__).with_name(
            "tender_pipeline_safe.py"
        ).read_text()
        self.assertNotIn('"--apply"', src)
        self.assertNotIn("SERVICE_ROLE_KEY", src)

if __name__ == "__main__":
    unittest.main(verbosity=2)
