# -*- coding: utf-8 -*-
"""جریان عملیاتی یکپارچه: ماژول → وظیفه → تأیید → handoff → (اختیاری) Suite"""
from __future__ import annotations

from pathlib import Path

from agency_core.handoff import write_handoff
from agency_core.module_catalog import role_for_module, load_roles_catalog


def create_task_from_module(runtime, mod, template_index=0, reviewer=None, auto_approve=False):
    """از ماژول یک وظیفه می‌سازد؛ در صورت auto_approve بلافاصله تأیید می‌کند."""
    roles = load_roles_catalog()
    tpls = (mod or {}).get("templates") or []
    if template_index < 0 or (tpls and template_index >= len(tpls)):
        template_index = 0
    title = tpls[template_index] if tpls else (mod.get("title") or "وظیفه ماژول")
    level = mod.get("level") or "L0"
    if level == "L2":
        level = "L1"
    if level not in ("L0", "L1"):
        level = "L0"
    role_id, _role = role_for_module(mod, roles)
    task_id = runtime.create_task(title, required_level=level, role_id=role_id)
    result = {"task_id": task_id, "title": title, "role_id": role_id, "approved": False, "handoff": None}
    if auto_approve:
        who = reviewer or ((runtime.settings.get("ui") or {}).get("default_reviewer") or "مدیر")
        runtime.approve_task(task_id, who)
        result["approved"] = True
    return result


def full_module_pipeline(runtime, mod, handoff_dir, template_index=0, reviewer=None, auto_approve=True):
    """پیشنهادهای ۱–۴ در یک جریان: الگو از ماژول، وظیفه، تأیید، دستورکار."""
    roles = load_roles_catalog()
    step1 = {"module_id": mod.get("id"), "title": mod.get("title"), "agent_id": mod.get("agent_id")}
    created = create_task_from_module(
        runtime, mod, template_index=template_index, reviewer=reviewer, auto_approve=auto_approve
    )
    task = runtime.get_task(created["task_id"])
    handoff_path = None
    if task:
        handoff_path = write_handoff(task, Path(handoff_dir), roles)
        created["handoff"] = str(handoff_path)
    return {
        "step_module": step1,
        "step_task": created,
        "task": task,
        "suite_hint": {
            "send_text": created.get("title"),
            "agent_id": mod.get("agent_id"),
            "note": "متن را در زبانه Suite ارسال کنید؛ عملیات مالی فقط با JWT و confirm",
        },
    }
