# -*- coding: utf-8 -*-
"""
خلبان خودکار محدود (Guarded Autopilot)

اجازه دارد:
- آزمون محلی امن
- پیشنهاد مرحله بعدی (mock یا Grok)
- صف وظیفه L0/L1 برای تأیید انسان

اجازه ندارد بدون تأیید:
- ثبت مالی واقعی Suite
- shell از راه دور
- خاموش کردن auth
- نوشتن خودکار در کل پروژه
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from .auto_test import run_all_safe_tests
from .grok_client import GrokClient, GrokClientError

ROOT = Path(__file__).resolve().parents[1]

FORBIDDEN_AUTO = (
    "disable auth",
    "requireAuth false permanently",
    "0.0.0.0 public",
    "rm -rf",
    "format c:",
    "exfiltrat",
    "steal",
)


class Autopilot:
    def __init__(self, settings: dict, task_store=None):
        self.settings = settings or {}
        self.task_store = task_store
        self.grok = GrokClient(settings)

    def status(self) -> Dict[str, Any]:
        g = self.grok.available()
        return {
            "mode": "guarded",
            "human_approval_required": bool(self.settings.get("human_approval_required", True)),
            "safe_mode": bool(self.settings.get("safe_mode", True)),
            "network_enabled": bool(self.settings.get("network_enabled")),
            "shell_execution_enabled": bool(self.settings.get("shell_execution_enabled")),
            "automatic_project_writes": bool(self.settings.get("automatic_project_writes")),
            "max_permission_level": self.settings.get("maximum_permission_level") or "L1",
            "grok": g,
            "policy": [
                "آزمون محلی بدون تأیید اجرا می‌شود",
                "هر پیشنهاد نوشتن/مالی → PENDING_APPROVAL",
                "کلید API فقط env، نه فایل پروژه",
                "بدون shell و بدون باز کردن شبکه عمومی",
            ],
        }

    def run_tests(self) -> Dict[str, Any]:
        return run_all_safe_tests()

    def propose_plan(self, context: str = "") -> Dict[str, Any]:
        summary = context or self._default_context()
        if self.grok.available().get("ready"):
            try:
                text = self.grok.plan_safe_next_steps(summary)
                source = "grok"
            except GrokClientError as e:
                text = self._mock_plan()
                source = "mock_fallback:" + str(e)
        else:
            text = self._mock_plan()
            source = "mock"

        # فیلتر پیشنهادهای خطرناک
        low = text.lower()
        blocked = [b for b in FORBIDDEN_AUTO if b in low]
        return {
            "at": datetime.now(timezone.utc).isoformat(),
            "source": source,
            "plan": text,
            "blocked_markers": blocked,
            "requires_human_review": True,
            "note": "این فقط پیشنهاد است؛ اجرا خودکار مالی/ساخت گسترده انجام نمی‌شود.",
        }

    def cycle(self) -> Dict[str, Any]:
        """یک دور: تست → پیشنهاد → گزارش. بدون اجرای مالی."""
        tests = self.run_tests()
        plan = self.propose_plan(
            "نتایج تست: passed=%s failed=%s\n%s"
            % (tests.get("passed"), tests.get("failed"), json.dumps(tests.get("results", [])[:8], ensure_ascii=False))
        )
        return {
            "tests": {"ok": tests.get("ok"), "passed": tests.get("passed"), "failed": tests.get("failed"), "path": tests.get("report_path")},
            "plan": plan,
            "next_human_actions": [
                "اگر تست fail است: Apply-Safe-Upgrade.ps1 و START.bat",
                "برای Grok واقعی: XAI_API_KEY + network_enabled + provider=xai (اختیاری)",
                "عملیات مالی فقط از Suite با confirm",
            ],
        }

    def _default_context(self) -> str:
        return (
            "پروژه smart-platform-alm: Suite محلی + orchestrator-core + ACC. "
            "هدف: پایداری API ارکستراتور، ایجنت‌های مالی با تأیید، بدون ریسک امنیتی."
        )

    def _mock_plan(self) -> str:
        return (
            "• اجرای Apply-Safe-Upgrade.ps1 و اطمینان از سبز بودن تست‌های محلی\n"
            "• ری‌استارت server با START.bat و چک /api/orchestrator/status\n"
            "• تست دستی یک هزینه با confirm (نه auto-approve)\n"
            "• در production: host=127.0.0.1 و orchestrator.requireAuth=true\n"
            "• کلید XAI فقط در env؛ هرگز در git\n"
        )
