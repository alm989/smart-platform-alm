"""
Optional localhost-only bridge to smart-platform-alm Suite.
Disabled unless settings.suite_bridge.enabled and network_enabled are true.
Never stores passwords; JWT must be supplied by the operator for the session.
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
            raise SuiteBridgeError("Suite host not allowed: " + host)

    def _request(self, method, path, token=None, body=None):
        if not self.enabled:
            raise SuiteBridgeError("Suite bridge is disabled in settings")
        if self.require_jwt and not token:
            raise SuiteBridgeError("JWT token required")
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
            raise SuiteBridgeError("Connection failed: " + str(e.reason)) from e

    def health(self):
        # health is public on Suite
        url = self.base_url + "/api/health"
        host = urlparse(self.base_url).hostname or ""
        if host not in self.allow_hosts:
            raise SuiteBridgeError("Suite host not allowed")
        req = Request(url, method="GET")
        with urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8"))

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
