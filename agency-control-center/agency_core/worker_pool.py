from concurrent.futures import ThreadPoolExecutor, as_completed
import threading

from agency_core.engine import PermissionDenied


class WorkerPool:
    MAX_ALLOWED_WORKERS = 3

    def __init__(self, engine, max_workers=1):
        if isinstance(max_workers, bool) or not isinstance(max_workers, int):
            raise ValueError("max_workers must be an integer")
        if not 1 <= max_workers <= self.MAX_ALLOWED_WORKERS:
            raise ValueError("max_workers must be between 1 and 3")
        self.engine = engine
        self.max_workers = max_workers

    def run_until_empty(self):
        completed = []
        errors = []
        result_lock = threading.Lock()

        def worker():
            while True:
                try:
                    result = self.engine.execute_next()
                except PermissionDenied as exc:
                    with result_lock:
                        errors.append({"type": type(exc).__name__, "message": str(exc)})
                    continue
                except Exception as exc:
                    with result_lock:
                        errors.append({"type": type(exc).__name__, "message": str(exc)})
                    break
                if result is None:
                    break
                with result_lock:
                    completed.append(result)

        with ThreadPoolExecutor(
            max_workers=self.max_workers, thread_name_prefix="agency-worker"
        ) as executor:
            futures = [executor.submit(worker) for _ in range(self.max_workers)]
            for future in as_completed(futures):
                future.result()

        return {
            "completed": completed,
            "errors": errors,
            "worker_limit": self.max_workers,
        }
