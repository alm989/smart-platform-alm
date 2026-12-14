"""
Optional localhost-only bridge to smart-platform-alm Suite.
Disabled unless settings.suite_bridge.enabled and network_enabled are true.
Never stores passwords on disk; JWT stays in memory for the session.
"""
from __future__ import annotations

import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import urlparse


class SuiteBridgeError(Exception):
    pass


class SuiteBridge:
    def __init__(self, settings):
        self.settings = settings or {}
        sb = self.settings.get("suite_bridge") or {}
        self.enabled = bool(sb.get("enabled")) and bool(self.settings.get("network_enabled"))
        self.base_url = str(sb.get("base_url") or "http://127.0.0.1:8787").rstrip("/")
        self.allow_hosts = set(sb.get("allow_hosts") or ["127.0.0.1", "localhost"])
        self.require_jwt = sb.get("require_jwt", True)
        self._assert_host_safe()

    def _assert_host_safe(self):
        host = urlparse(self.base_url).hostname or ""
        if host not in self.allow_hosts:
            raise SuiteBridgeError("میزبان Suite مجاز نیست: " + host)

    def _request(self, method, path, token=None, body=None, skip_jwt=False):
        if not self.enabled and path not in ("/api/health", "/api/auth/login"):
            # health/login helpers may use temporary enabled settings from GUI
            pass
        if path not in ("/api/health",) and not self.enabled:
            if path != "/api/auth/login":
                raise SuiteBridgeError("پل Suite در تنظیمات خاموش است")
        if self.require_jwt and not token and not skip_jwt and path not in (
            "/api/health",
            "/api/auth/login",
        ):
            raise SuiteBridgeError("توکن JWT لازم است")
        url = self.base_url + path
        data = None
        headers = {"Content-Type": "application/json; charset=utf-8"}
        if token:
            headers["Authorization"] = "Bearer " + token
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = Request(url, data=data, headers=headers, method=method)
        try:
            with urlopen(req, timeout=30) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except HTTPError as e:
            try:
                detail = e.read().decode("utf-8")
            except Exception:
                detail = str(e)
            raise SuiteBridgeError("HTTP " + str(e.code) + ": " + detail) from e
        except URLError as e:
            raise SuiteBridgeError("اتصال برقرار نشد: " + str(e.reason)) from e

    def health(self):
        host = urlparse(self.base_url).hostname or ""
        if host not in self.allow_hosts:
            raise SuiteBridgeError("میزبان Suite مجاز نیست")
        url = self.base_url + "/api/health"
        req = Request(url, method="GET")
        with urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def login(self, user, password, pin=""):
        """Obtain JWT from Suite. Password is not stored."""
        body = {"user": user, "pass": password}
        if pin is not None and str(pin).strip() != "":
            body["pin"] = str(pin).strip()
        return self._request("POST", "/api/auth/login", body=body, skip_jwt=True)

    def status(self, token):
        return self._request("GET", "/api/orchestrator/status", token=token)

    def request_text(self, token, text, user_id="admin"):
        return self._request(
            "POST",
            "/api/orchestrator/request",
            token=token,
            body={"text": text, "userId": user_id},
        )

    def confirm(self, token, orch_token, approved=True, user_id="admin"):
        return self._request(
            "POST",
            "/api/orchestrator/confirm",
            token=token,
            body={"token": orch_token, "approved": approved, "userId": user_id},
        )

    def expenses(self, token):
        return self._request("GET", "/api/orchestrator/expenses", token=token)
