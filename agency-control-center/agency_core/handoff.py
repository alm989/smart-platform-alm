from datetime import datetime, timezone
from pathlib import Path


def write_handoff(task, handoff_dir, roles_map=None):
    handoff_dir = Path(handoff_dir)
    handoff_dir.mkdir(parents=True, exist_ok=True)
    task_id = task["id"]
    role = (task.get("role_id") or "general")
    suite_hint = ""
    if roles_map and role in roles_map:
        suite_hint = roles_map[role].get("suite_agent", "")

    body = []
    body.append("# Handoff / دستورکار")
    body.append("")
    body.append("- Task ID: `" + task_id + "`")
    body.append("- Title: " + str(task.get("title") or ""))
    body.append("- Status: " + str(task.get("status") or ""))
    body.append("- Level: " + str(task.get("required_level") or ""))
    body.append("- Role: " + str(role))
    if suite_hint:
        body.append("- Suggested Suite agent: `" + suite_hint + "`")
    body.append("- Generated (UTC): " + datetime.now(timezone.utc).isoformat())
    body.append("")
    body.append("## Instructions")
    body.append("1. Review the title and acceptance criteria with a human.")
    body.append("2. If financial: execute only via Suite orchestrator with JWT + confirm.")
    body.append("3. Do not run shell commands or edit files outside the approved workspace.")
    body.append("4. Return evidence/result to Control Center results folder.")
    body.append("")
    body.append("## Persian note")
    body.append("این دستورکار برای اجرای انسانی یا ایجنت خارجی است؛ مرکز کنترل به‌تنهایی عملیات مالی انجام نمی‌دهد.")

    path = handoff_dir / (task_id + ".md")
    path.write_text("\n".join(body) + "\n", encoding="utf-8")
    return path
