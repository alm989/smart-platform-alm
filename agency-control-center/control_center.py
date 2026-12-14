#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Agency Control Center FINAL 3.0 — interactive CLI"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from agency_core.runtime import build_runtime
from agency_core.handoff import write_handoff
from agency_core.suite_bridge import SuiteBridge, SuiteBridgeError

DATA = ROOT / "data"
SETTINGS = DATA / "settings.json"
DB = DATA / "agency.sqlite3"
HANDOFF = ROOT / "handoff"
RESULTS = ROOT / "results"
ROLES_PATH = ROOT / "roles" / "finance_ops_roles.json"


def load_roles():
    if not ROLES_PATH.exists():
        return {}
    data = json.loads(ROLES_PATH.read_text(encoding="utf-8"))
    return {r["id"]: r for r in data.get("roles", [])}


def print_task(t):
    if not t:
        print("(empty)")
        return
    print(
        "{id} | {status} | {level} | role={role} | {title}".format(
            id=t.get("id"),
            status=t.get("status"),
            level=t.get("required_level"),
            role=t.get("role_id") or "-",
            title=(t.get("title") or "")[:60],
        )
    )


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    HANDOFF.mkdir(parents=True, exist_ok=True)
    RESULTS.mkdir(parents=True, exist_ok=True)
    if not SETTINGS.exists():
        print("Missing data/settings.json")
        return 1

    runtime = build_runtime(str(SETTINGS), str(DB))
    roles = load_roles()
    session_jwt = None

    print("=== Agency Control Center FINAL 3.0 ===")
    print("settings:", runtime.settings.get("version"))
    if runtime.recovered_task_ids:
        print("recovered for re-approval:", ", ".join(runtime.recovered_task_ids))

    menu = """
1) ثبت وظیفه
2) نمایش صف
3) تأیید وظیفه
4) ساخت handoff
5) اجرای Mock صف (execute)
6) audit یک وظیفه
7) Suite health (localhost)
8) Suite status (نیاز JWT)
9) Suite request متنی (نیاز JWT + bridge فعال)
0) خروج
"""
    while True:
        print(menu)
        choice = input("گزینه: ").strip()
        try:
            if choice == "0":
                break
            elif choice == "1":
                title = input("عنوان وظیفه: ").strip()
                role = input("نقش (accounting/report/...) خالی=general: ").strip() or None
                level = input("سطح L0/L1 (پیش‌فرض L0): ").strip() or "L0"
                tid = runtime.create_task(title, required_level=level, role_id=role)
                print("created:", tid)
            elif choice == "2":
                for t in runtime.engine.list_tasks():
                    print_task(t)
            elif choice == "3":
                tid = input("Task ID: ").strip()
                who = input("برچسب بازبین: ").strip()
                runtime.approve_task(tid, who)
                print("approved -> QUEUED")
            elif choice == "4":
                tid = input("Task ID: ").strip()
                t = runtime.get_task(tid)
                if not t:
                    print("not found")
                    continue
                path = write_handoff(t, HANDOFF, roles)
                print("handoff:", path)
            elif choice == "5":
                out = runtime.run_pending_tasks()
                print("completed:", len(out.get("completed") or []))
                print("errors:", out.get("errors"))
            elif choice == "6":
                tid = input("Task ID (خالی=همه): ").strip() or None
                for ev in runtime.engine.audit_events(tid):
                    print(ev.get("id"), ev.get("event"), ev.get("details"))
            elif choice == "7":
                # allow health even if bridge disabled: temporary enable check host only
                sb_settings = dict(runtime.settings)
                sb_settings["network_enabled"] = True
                sb = dict(sb_settings.get("suite_bridge") or {})
                sb["enabled"] = True
                sb_settings["suite_bridge"] = sb
                bridge = SuiteBridge(sb_settings)
                print(bridge.health())
            elif choice == "8":
                if not session_jwt:
                    session_jwt = input("JWT Bearer token: ").strip()
                sb_settings = dict(runtime.settings)
                sb_settings["network_enabled"] = True
                sb = dict(sb_settings.get("suite_bridge") or {})
                sb["enabled"] = True
                sb_settings["suite_bridge"] = sb
                bridge = SuiteBridge(sb_settings)
                print(json.dumps(bridge.status(session_jwt), ensure_ascii=False, indent=2)[:2000])
            elif choice == "9":
                if not (
                    runtime.settings.get("suite_bridge", {}).get("enabled")
                    and runtime.settings.get("network_enabled")
                ):
                    print(
                        "پل Suite در settings خاموش است.\n"
                        "برای فعال‌سازی موقت آزمایشی: network_enabled و suite_bridge.enabled را true کنید."
                    )
                    continue
                if not session_jwt:
                    session_jwt = input("JWT: ").strip()
                text = input("متن درخواست فارسی: ").strip()
                bridge = SuiteBridge(runtime.settings)
                res = bridge.request_text(session_jwt, text)
                print(json.dumps(res, ensure_ascii=False, indent=2)[:3000])
                RESULTS.mkdir(exist_ok=True)
                (RESULTS / "last-suite-response.json").write_text(
                    json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8"
                )
            else:
                print("unknown option")
        except (SuiteBridgeError, ValueError, KeyError, PermissionError) as e:
            print("ERROR:", e)
        except Exception as e:
            print("ERROR:", type(e).__name__, e)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
