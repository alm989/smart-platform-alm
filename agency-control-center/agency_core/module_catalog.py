# -*- coding: utf-8 -*-
"""بارگذاری کاتالوگ ماژول‌های Suite برای GUI و handoff"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODULES_PATH = ROOT / "modules" / "suite_modules.json"
ROLES_PATH = ROOT / "roles" / "finance_ops_roles.json"

# مسیر داده واقعی پروژه Suite (در صورت وجود کنار ACC)
DEFAULT_SUITE_DATA = ROOT.parent / "server" / "data" / "modules"


def load_modules_catalog():
    if not MODULES_PATH.exists():
        return {"modules": []}
    return json.loads(MODULES_PATH.read_text(encoding="utf-8"))


def load_roles_catalog():
    if not ROLES_PATH.exists():
        return {}
    data = json.loads(ROLES_PATH.read_text(encoding="utf-8"))
    return {r["id"]: r for r in data.get("roles", [])}


def suite_data_dir():
    if DEFAULT_SUITE_DATA.is_dir():
        return DEFAULT_SUITE_DATA
    return None


def module_file_status(mod):
    """وجود فایل داده ماژول روی دیسک Suite را بررسی می‌کند (فقط خواندن)."""
    data_dir = suite_data_dir()
    name = (mod or {}).get("data_file") or ""
    if not data_dir or not name:
        return {"exists": None, "path": None, "size": None}
    path = data_dir / name
    if path.is_file():
        return {"exists": True, "path": str(path), "size": path.stat().st_size}
    return {"exists": False, "path": str(path), "size": 0}


def list_modules_with_status():
    cat = load_modules_catalog()
    out = []
    for m in cat.get("modules") or []:
        item = dict(m)
        item["file_status"] = module_file_status(m)
        out.append(item)
    return out
