"""
پل اختیاری فقط-localhost به Suite.
سخت‌سازی: host allowlist، timeout، بدون لاگ رمز، JWT فقط آرگومان حافظه.
"""
from __future__ import annotations

import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import urlparse

DEFAULT_TIMEOUT = 25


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
        self.timeout = int(sb.get("timeout_seconds") or DEFAULT_TIMEOUT)
        if self.timeout < 3:
            self.timeout = 3
        if self.timeout > 60:
            self.timeout = 60
        self._assert_host_safe()

    def _assert_host_safe(self):
        parsed = urlparse(self.base_url)
        if parsed.scheme not in ("http", "https"):
            raise SuiteBridgeError("فقط http/https مجاز است")
        host = parsed.hostname or ""
        if host not in self.allow_hosts:
            raise SuiteBridgeError("میزبان Suite مجاز نیست: " + host)
        # جلوگیری از SSRF به متا-دیتا ابری رایج
        blocked = {"169.254.169.254", "metadata.google.internal"}
        if host in blocked:
            raise SuiteBridgeError("میزبان مسدود است")

    def _request(self, method, path, token=None, body=None, skip_jwt=False):
        if path not in ("/api/health", "/api/auth/login") and not self.enabled:
            raise SuiteBridgeError("پل Suite در تنظیمات خاموش است")
        if (
            self.require_jwt
            and not token
            and not skip_jwt
            and path not in ("/api/health", "/api/auth/login")
        ):
            raise SuiteBridgeError("توکن JWT لازم است")
        url = self.base_url + path
        data = None
        headers = {
            "Content-Type": "application/json; charset=utf-8",
            "Accept": "application/json",
        }
        if token:
            headers["Authorization"] = "Bearer " + token
        if body is not None:
            # هرگز فیلدهای حساس را در exception پیام پخش نکن
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = Request(url, data=data, headers=headers, method=method)
        try:
            with urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except HTTPError as e:
            try:
                detail = e.read().decode("utf-8")[:500]
            except Exception:
                detail = str(e)
            raise SuiteBridgeError("HTTP " + str(e.code) + ": " + detail) from e
        except URLError as e:
            raise SuiteBridgeError("اتصال برقرار نشد: " + str(e.reason)) from e

    def health(self):
        self._assert_host_safe()
        req = Request(self.base_url + "/api/health", method="GET")
        with urlopen(req, timeout=min(10, self.timeout)) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def login(self, user, password, pin=""):
        body = {"user": str(user or ""), "pass": str(password or "")}
        if pin is not None and str(pin).strip() != "":
            body["pin"] = str(pin).strip()
        return self._request("POST", "/api/auth/login", body=body, skip_jwt=True)

    def status(self, token):
        return self._request("GET", "/api/orchestrator/status", token=token)

    def dashboard(self, token):
        return self._request("GET", "/api/orchestrator/dashboard", token=token)

    def audit(self, token):
        return self._request("GET", "/api/orchestrator/audit", token=token)

    def request_text(self, token, text, user_id="admin"):
        text = str(text or "").strip()
        if not text:
            raise SuiteBridgeError("متن درخواست خالی است")
        if len(text) > 4000:
            raise SuiteBridgeError("متن درخواست بیش از حد طولانی است")
        return self._request(
            "POST",
            "/api/orchestrator/request",
            token=token,
            body={"text": text, "userId": user_id},
        )

    def confirm(self, token, orch_token, approved=True, user_id="admin"):
        if not orch_token:
            raise SuiteBridgeError("توکن تأیید ارکستراتور لازم است")
        return self._request(
            "POST",
            "/api/orchestrator/confirm",
            token=token,
            body={"token": orch_token, "approved": bool(approved), "userId": user_id},
        )

    def expenses(self, token):
        return self._request("GET", "/api/orchestrator/expenses", token=token)
