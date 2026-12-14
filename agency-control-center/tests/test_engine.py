import tempfile
import unittest
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from agency_core.engine import TaskEngine, PermissionGateway, PermissionDenied


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db = Path(self.temp.name) / "test.sqlite3"
        self.engine = TaskEngine(self.db)

    def tearDown(self):
        self.temp.cleanup()

    def create_approved_task(self, title):
        task_id = self.engine.create_task(title)
        self.engine.approve_task(task_id, "Test reviewer label")
        return task_id

    def test_create_and_execute_task(self):
        task_id = self.create_approved_task("Offline test")
        result = self.engine.execute_next()
        self.assertEqual(result["id"], task_id)
        self.assertEqual(result["status"], "COMPLETED")

    def test_human_approval_workflow(self):
        task_id = self.engine.create_task("Approval test", approval_required=True)
        self.assertEqual(self.engine.get_task(task_id)["status"], "PENDING_APPROVAL")
        self.assertIsNone(self.engine.execute_next())
        self.engine.approve_task(task_id, "Human reviewer")
        self.assertEqual(self.engine.get_task(task_id)["status"], "QUEUED")
        self.engine.execute_next()
        self.assertEqual(self.engine.get_task(task_id)["status"], "COMPLETED")

    def test_approval_bypass_rejected(self):
        with self.assertRaises(ValueError):
            self.engine.create_task("x", approval_required=False)

    def test_permission_limit(self):
        gateway = PermissionGateway(maximum_level="L1")
        with self.assertRaises(PermissionDenied):
            gateway.authorize("L2")

    def test_l3_requires_human_approval(self):
        gateway = PermissionGateway(maximum_level="L3")
        with self.assertRaises(PermissionDenied):
            gateway.authorize("L3", human_approved=False)
        self.assertTrue(gateway.authorize("L3", human_approved=True))

    def test_recovery(self):
        task_id = self.engine.create_task("Recovery test")
        self.engine.approve_task(task_id, "Test reviewer label")
        with self.engine._connect() as conn:
            conn.execute("UPDATE tasks SET status='RUNNING' WHERE id=?", (task_id,))
        recovered = self.engine.recover_interrupted()
        self.assertEqual(recovered, [task_id])
        self.assertEqual(self.engine.get_task(task_id)["status"], "PENDING_APPROVAL")


if __name__ == "__main__":
    unittest.main(verbosity=2)
