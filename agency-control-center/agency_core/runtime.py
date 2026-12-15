import json
from pathlib import Path

from agency_core.engine import TaskEngine, MockProvider, PermissionGateway
from agency_core.worker_pool import WorkerPool

ALLOWED_PROVIDERS = ("mock", "suite", "xai", "grok")


def load_settings(settings_path):
    path = Path(settings_path)
    with path.open("r", encoding="utf-8") as file:
        settings = json.load(file)

    if not isinstance(settings, dict):
        raise ValueError("Settings must be a JSON object")

    required = {
        "safe_mode",
        "provider",
        "network_enabled",
        "shell_execution_enabled",
        "automatic_project_writes",
        "human_approval_required",
        "maximum_permission_level",
        "max_workers",
    }
    missing = required.difference(settings)
    if missing:
        raise ValueError("Missing settings: " + ", ".join(sorted(missing)))

    if settings["safe_mode"] is not True:
        raise ValueError("Safe mode must remain enabled")

    provider = str(settings.get("provider") or "").strip().lower()
    settings["provider"] = provider
    if provider not in ALLOWED_PROVIDERS:
        raise ValueError("provider must be one of: " + ", ".join(ALLOWED_PROVIDERS))

    for key in ("shell_execution_enabled", "automatic_project_writes"):
        if settings[key] is not False:
            raise ValueError(key + " must remain disabled")

    if settings["human_approval_required"] is not True:
        raise ValueError("Human approval must remain required")

    if settings["maximum_permission_level"] not in ("L0", "L1", "L2"):
        raise ValueError("Runtime permission ceiling must be L0-L2 (L3 only via engine tests)")

    workers = settings["max_workers"]
    if isinstance(workers, bool) or not isinstance(workers, int):
        raise ValueError("max_workers must be an integer")
    if not 1 <= workers <= WorkerPool.MAX_ALLOWED_WORKERS:
        raise ValueError("max_workers must be between 1 and 3")

    return settings


class AgencyRuntime:
    def __init__(self, settings, engine, worker_pool, recovered_task_ids=None):
        self.settings = settings
        self.engine = engine
        self.worker_pool = worker_pool
        self.recovered_task_ids = list(recovered_task_ids or [])

    def create_task(self, title, **kwargs):
        requested_level = kwargs.get("required_level", "L0")
        self.engine.permissions.authorize(requested_level, False)
        kwargs["approval_required"] = True
        return self.engine.create_task(title, **kwargs)

    def approve_task(self, task_id, reviewer_label):
        return self.engine.approve_task(task_id, reviewer_label)

    def get_task(self, task_id):
        return self.engine.get_task(task_id)

    def run_pending_tasks(self):
        return self.worker_pool.run_until_empty()


def build_runtime(settings_path, database_path, provider=None):
    settings = load_settings(settings_path)

    settings_file = Path(settings_path).resolve()
    database_file = Path(database_path).resolve()

    if database_file == settings_file:
        raise ValueError("Database path cannot overwrite the settings file")
    if database_file.parent != settings_file.parent:
        raise ValueError("Database must be inside the approved settings directory")

    permissions = PermissionGateway(maximum_level=settings["maximum_permission_level"])
    engine = TaskEngine(
        database_path,
        provider=provider or MockProvider(),
        permissions=permissions,
    )
    recovered_task_ids = engine.recover_interrupted()
    pool = WorkerPool(engine, max_workers=settings["max_workers"])
    return AgencyRuntime(settings, engine, pool, recovered_task_ids)
