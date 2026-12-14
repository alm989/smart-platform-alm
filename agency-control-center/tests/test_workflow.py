import tempfile
import unittest
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from agency_core.runtime import build_runtime
from agency_core.module_catalog import find_module
from agency_core.workflow import full_module_pipeline, create_task_from_module


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        base = Path(self.temp.name)
        self.settings = base / "settings.json"
        self.settings.write_text(
            Path(ROOT / "data" / "settings.json").read_text(encoding="utf-8"),
            encoding="utf-8",
        )
        self.db = base / "agency.sqlite3"
        self.runtime = build_runtime(str(self.settings), str(self.db))
        self.handoff = base / "handoff"

    def tearDown(self):
        self.temp.cleanup()

    def test_pipeline_report_module(self):
        mod = find_module("report") or find_module("accounting")
        self.assertIsNotNone(mod)
        out = full_module_pipeline(
            self.runtime, mod, self.handoff, template_index=0, auto_approve=True
        )
        self.assertTrue(out["step_task"]["task_id"].startswith("T-"))
        self.assertTrue(out["step_task"]["approved"])
        self.assertTrue(out["step_task"]["handoff"])

    def test_create_without_approve(self):
        mod = find_module("inventory") or find_module("accounting")
        r = create_task_from_module(self.runtime, mod, auto_approve=False)
        t = self.runtime.get_task(r["task_id"])
        self.assertEqual(t["status"], "PENDING_APPROVAL")


if __name__ == "__main__":
    unittest.main(verbosity=2)
