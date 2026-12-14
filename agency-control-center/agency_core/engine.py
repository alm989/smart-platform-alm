import json
import sqlite3
import threading
from contextlib import contextmanager
import uuid
from datetime import datetime, timezone
from pathlib import Path


def now():
    return datetime.now(timezone.utc).isoformat()


class PermissionDenied(Exception):
    pass


class PermissionGateway:
    LEVELS = {"L0": 0, "L1": 1, "L2": 2, "L3": 3}

    def __init__(self, maximum_level="L1"):
        if maximum_level not in self.LEVELS:
            raise ValueError("Unknown permission level")
        self.maximum_level = maximum_level

    def authorize(self, requested_level, human_approved=False):
        if requested_level not in self.LEVELS:
            raise PermissionDenied("Unknown permission level")
        if self.LEVELS[requested_level] > self.LEVELS[self.maximum_level]:
            raise PermissionDenied("Requested level exceeds configured limit")
        if requested_level == "L3" and not human_approved:
            raise PermissionDenied("L3 requires explicit human approval")
        return True


class MockProvider:
    name = "mock"

    def generate(self, title, task_id):
        return {
            "provider": self.name,
            "task_id": task_id,
            "output": "Mock execution completed for: " + title,
            "mode": "offline_simulation",
        }


class TaskEngine:
    def __init__(self, database_path, provider=None, permissions=None):
        self.database_path = Path(database_path)
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self.provider = provider or MockProvider()
        self.permissions = permissions or PermissionGateway()
        self.lock = threading.RLock()
        self._initialize()

    @contextmanager
    def _connect(self):
        conn = sqlite3.connect(str(self.database_path), timeout=15)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _initialize(self):
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    status TEXT NOT NULL,
                    required_level TEXT NOT NULL,
                    human_approved INTEGER NOT NULL DEFAULT 0,
                    role_id TEXT,
                    result TEXT,
                    error TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            # migrate older DBs without role_id
            cols = [r[1] for r in conn.execute("PRAGMA table_info(tasks)").fetchall()]
            if "role_id" not in cols:
                conn.execute("ALTER TABLE tasks ADD COLUMN role_id TEXT")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS audit (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id TEXT,
                    event TEXT NOT NULL,
                    details TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )

    def _audit(self, conn, task_id, event, details=None):
        conn.execute(
            "INSERT INTO audit(task_id,event,details,created_at) VALUES(?,?,?,?)",
            (task_id, event, json.dumps(details or {}, ensure_ascii=False), now()),
        )

    def create_task(self, title, required_level="L0", approval_required=True, role_id=None):
        if approval_required is not True:
            raise ValueError("Human approval cannot be disabled")
        if not isinstance(title, str) or not title.strip():
            raise ValueError("Task title is required")
        if required_level not in self.permissions.LEVELS:
            raise ValueError("Invalid permission level")

        task_id = "T-" + uuid.uuid4().hex[:12].upper()
        status = "PENDING_APPROVAL"
        timestamp = now()

        with self.lock, self._connect() as conn:
            conn.execute(
                """INSERT INTO tasks
                (id,title,status,required_level,human_approved,role_id,created_at,updated_at)
                VALUES(?,?,?,?,?,?,?,?)""",
                (
                    task_id,
                    title.strip(),
                    status,
                    required_level,
                    0,
                    role_id,
                    timestamp,
                    timestamp,
                ),
            )
            self._audit(
                conn,
                task_id,
                "task_created",
                {"status": status, "required_level": required_level, "role_id": role_id},
            )
        return task_id

    def approve_task(self, task_id, reviewer_label):
        if not isinstance(reviewer_label, str) or not reviewer_label.strip():
            raise ValueError("Reviewer label is required")
        with self.lock, self._connect() as conn:
            row = conn.execute("SELECT status FROM tasks WHERE id=?", (task_id,)).fetchone()
            if row is None:
                raise KeyError("Task not found")
            if row["status"] != "PENDING_APPROVAL":
                raise ValueError("Task is not awaiting approval")
            conn.execute(
                """UPDATE tasks SET status='QUEUED', human_approved=1,
                updated_at=? WHERE id=?""",
                (now(), task_id),
            )
            self._audit(
                conn,
                task_id,
                "approval_recorded",
                {
                    "reviewer_label": reviewer_label.strip(),
                    "identity_authenticated": False,
                },
            )

    def execute_next(self):
        with self.lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM tasks WHERE status='QUEUED' ORDER BY created_at,id LIMIT 1"
            ).fetchone()
            if row is None:
                return None

            task = dict(row)
            permission_error = None
            try:
                self.permissions.authorize(
                    task["required_level"], bool(task["human_approved"])
                )
            except PermissionDenied as exc:
                permission_error = exc
                conn.execute(
                    "UPDATE tasks SET status='FAILED',error=?,updated_at=? WHERE id=? AND status='QUEUED'",
                    (str(exc), now(), task["id"]),
                )
                self._audit(conn, task["id"], "execution_rejected", {"reason": str(exc)})

            if permission_error is None:
                conn.execute(
                    "UPDATE tasks SET status='RUNNING',updated_at=? WHERE id=? AND status='QUEUED'",
                    (now(), task["id"]),
                )
                self._audit(
                    conn,
                    task["id"],
                    "execution_started",
                    {"provider": self.provider.name},
                )

        if permission_error is not None:
            raise permission_error

        try:
            result = self.provider.generate(task["title"], task["id"])
            with self.lock, self._connect() as conn:
                conn.execute(
                    "UPDATE tasks SET status='COMPLETED',result=?,error=NULL,updated_at=? WHERE id=?",
                    (json.dumps(result, ensure_ascii=False), now(), task["id"]),
                )
                self._audit(
                    conn,
                    task["id"],
                    "execution_completed",
                    {"provider": self.provider.name},
                )
            return self.get_task(task["id"])
        except Exception as exc:
            with self.lock, self._connect() as conn:
                conn.execute(
                    "UPDATE tasks SET status='FAILED',error=?,updated_at=? WHERE id=?",
                    (str(exc), now(), task["id"]),
                )
                self._audit(conn, task["id"], "execution_failed", {"error": str(exc)})
            raise

    def get_task(self, task_id):
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
            return dict(row) if row else None

    def list_tasks(self):
        with self._connect() as conn:
            return [
                dict(row)
                for row in conn.execute(
                    "SELECT * FROM tasks ORDER BY created_at,id"
                ).fetchall()
            ]

    def audit_events(self, task_id=None):
        with self._connect() as conn:
            if task_id:
                rows = conn.execute(
                    "SELECT * FROM audit WHERE task_id=? ORDER BY id", (task_id,)
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM audit ORDER BY id").fetchall()
            return [dict(row) for row in rows]

    def recover_interrupted(self):
        recovered = []
        with self.lock, self._connect() as conn:
            rows = conn.execute("SELECT id FROM tasks WHERE status='RUNNING'").fetchall()
            for row in rows:
                task_id = row["id"]
                conn.execute(
                    "UPDATE tasks SET status='PENDING_APPROVAL',human_approved=0,updated_at=? WHERE id=?",
                    (now(), task_id),
                )
                self._audit(
                    conn,
                    task_id,
                    "recovery_reapproval_required",
                    {"reason": "interrupted execution; previous approval invalidated"},
                )
                recovered.append(task_id)
        return recovered
