# -*- coding: utf-8 -*-
"""
کلاینت اختیاری xAI Grok — فقط با کلید محیطی، بدون ذخیره در دیسک پروژه.
شبکه فقط اگر settings.network_enabled و provider=xai باشد.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional

DEFAULT_BASE = "https://api.x.ai/v1"
DEFAULT_MODEL = "grok-2-latest"


class GrokClientError(Exception):
    pass


class GrokClient:
    def __init__(self, settings: Optional[dict] = None):
        self.settings = settings or {}
        self.enabled = (
            bool(self.settings.get("network_enabled"))
            and str(self.settings.get("provider") or "").lower() in ("xai", "grok")
        )
        self.api_key = (os.environ.get("XAI_API_KEY") or os.environ.get("GROK_API_KEY") or "").strip()
        xai = self.settings.get("xai") or {}
        self.base_url = str(xai.get("base_url") or DEFAULT_BASE).rstrip("/")
        self.model = str(xai.get("model") or DEFAULT_MODEL)
        self.timeout = int(xai.get("timeout_seconds") or 45)
        if self.timeout < 5:
            self.timeout = 5
        if self.timeout > 120:
            self.timeout = 120

    def available(self) -> Dict[str, Any]:
        return {
            "enabled_in_settings": self.enabled,
            "has_api_key": bool(self.api_key),
            "ready": bool(self.enabled and self.api_key),
            "model": self.model,
            "note": "کلید فقط از متغیر محیطی XAI_API_KEY خوانده می‌شود؛ در git ذخیره نشود.",
        }

    def chat(self, messages: List[Dict[str, str]], temperature: float = 0.2) -> str:
        if not self.enabled:
            raise GrokClientError("شبکه/provider خاموش است. در settings: network_enabled=true و provider=xai")
        if not self.api_key:
            raise GrokClientError("XAI_API_KEY در محیط تنظیم نشده است")
        url = self.base_url + "/chat/completions"
        body = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "stream": False,
        }
        data = json.dumps(body).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Authorization": "Bearer " + self.api_key,
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            try:
                detail = e.read().decode("utf-8")[:400]
            except Exception:
                detail = str(e)
            raise GrokClientError("HTTP " + str(e.code) + ": " + detail) from e
        except urllib.error.URLError as e:
            raise GrokClientError("اتصال: " + str(e.reason)) from e
        choices = raw.get("choices") or []
        if not choices:
            raise GrokClientError("پاسخ خالی از API")
        msg = (choices[0].get("message") or {}).get("content") or ""
        return str(msg).strip()

    def plan_safe_next_steps(self, project_summary: str) -> str:
        system = (
            "You are a senior engineer for a local Iranian ERP (smart-platform-alm). "
            "Propose ONLY safe local steps: tests, docs, non-destructive checks. "
            "Never suggest disabling auth, exposing ports, storing secrets in git, "
            "running arbitrary shell from the internet, or auto-approving financial writes. "
            "Reply in Persian, concise bullet list."
        )
        return self.chat(
            [
                {"role": "system", "content": system},
                {"role": "user", "content": project_summary[:6000]},
            ],
            temperature=0.2,
        )
