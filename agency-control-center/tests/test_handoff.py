import tempfile
import unittest
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from agency_core.handoff import write_handoff


class HandoffTests(unittest.TestCase):
    def test_write(self):
        with tempfile.TemporaryDirectory() as d:
            path = write_handoff(
                {
                    "id": "T-TEST",
                    "title": "گزارش مالی",
                    "status": "QUEUED",
                    "required_level": "L0",
                    "role_id": "report",
                },
                d,
                {"report": {"suite_agent": "report_agent"}},
            )
            text = Path(path).read_text(encoding="utf-8")
            self.assertIn("T-TEST", text)
            self.assertIn("report_agent", text)


if __name__ == "__main__":
    unittest.main(verbosity=2)
