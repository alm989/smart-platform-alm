# -*- coding: utf-8 -*-
"""کاتالوگ ماژول + بارگذاری مخزن دانش knowledge/"""
from __future__ import annotations

import json
from pathlib import Path
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
MODULES_PATH = ROOT / "modules" / "suite_modules.json"
ROLES_PATH = ROOT / "roles" / "finance_ops_roles.json"
KNOWLEDGE_CATALOG = ROOT / "knowledge" / "modules-full-catalog.json"
KNOWLEDGE_GRAPH = ROOT / "knowledge" / "module-graph.json"
DEFAULT_SUITE_DATA = ROOT.parent / "server" / "data" / "modules"


def load_modules_catalog():
    if not MODULES_PATH.exists():
        return {"version": 0, "modules": []}
    return json.loads(MODULES_PATH.read_text(encoding="utf-8"))


def load_knowledge_catalog():
    if not KNOWLEDGE_CATALOG.exists():
        return {"modules": []}
    return json.loads(KNOWLEDGE_CATALOG.read_text(encoding="utf-8"))


def load_module_graph():
    if not KNOWLEDGE_GRAPH.exists():
        return {"edges": [], "orchestrator_agents": []}
    return json.loads(KNOWLEDGE_GRAPH.read_text(encoding="utf-8"))


def load_roles_catalog():
    if not ROLES_PATH.exists():
        return {}
    data = json.loads(ROLES_PATH.read_text(encoding="utf-8"))
    return {r["id"]: r for r in data.get("roles", [])}


def suite_data_dir():
    if DEFAULT_SUITE_DATA.is_dir():
        return DEFAULT_SUITE_DATA
    return None


def _read_json_meta(path: Path):
    meta = {"version": None, "updatedAt": None, "keys": [], "error": None}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            meta["version"] = raw.get("version")
            meta["updatedAt"] = raw.get("updatedAt") or raw.get("updated_at")
            meta["keys"] = sorted(list(raw.keys()))[:20]
            payload = raw.get("payload")
            if isinstance(payload, dict):
                stores = payload.get("stores")
                if isinstance(stores, dict):
                    meta["store_keys"] = sorted(stores.keys())
                    meta["store_counts"] = {
                        k: (len(v) if isinstance(v, list) else None)
                        for k, v in list(stores.items())[:12]
                    }
            if isinstance(raw.get("items"), list):
                meta["items_count"] = len(raw["items"])
    except Exception as e:
        meta["error"] = str(e)
    return meta


def module_file_status(mod):
    data_dir = suite_data_dir()
    name = (mod or {}).get("data_file") or ""
    if not data_dir or not name:
        return {"exists": None, "path": None, "size": None, "mtime": None, "meta": None}
    path = data_dir / name
    if path.is_file():
        st = path.stat()
        return {
            "exists": True,
            "path": str(path),
            "size": st.st_size,
            "mtime": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
            "meta": _read_json_meta(path),
        }
    return {"exists": False, "path": str(path), "size": 0, "mtime": None, "meta": None}


def list_modules_with_status():
    cat = load_modules_catalog()
    out = []
    for m in cat.get("modules") or []:
        item = dict(m)
        item["file_status"] = module_file_status(m)
        out.append(item)
    return out


def find_module(module_id):
    for m in list_modules_with_status():
        if m.get("id") == module_id:
            return m
    return None


def role_for_module(mod, roles=None):
    roles = roles or load_roles_catalog()
    mid = (mod or {}).get("id")
    agent = (mod or {}).get("agent_id")
    for rid, r in roles.items():
        if r.get("module") == mid or r.get("suite_agent") == agent:
            return rid, r
    return None, None


def catalog_summary():
    mods = list_modules_with_status()
    present = sum(1 for m in mods if (m.get("file_status") or {}).get("exists") is True)
    missing = sum(1 for m in mods if (m.get("file_status") or {}).get("exists") is False)
    unknown = sum(1 for m in mods if (m.get("file_status") or {}).get("exists") is None)
    knowledge = load_knowledge_catalog()
    return {
        "total": len(mods),
        "present": present,
        "missing": missing,
        "unknown": unknown,
        "data_dir": str(suite_data_dir()) if suite_data_dir() else None,
        "knowledge_modules": len(knowledge.get("modules") or []),
        "graph_edges": len(load_module_graph().get("edges") or []),
    }


def related_modules(module_id):
    graph = load_module_graph()
    related = set()
    for e in graph.get("edges") or []:
        if e.get("from") == module_id:
            related.add(e.get("to"))
        if e.get("to") == module_id:
            related.add(e.get("from"))
    related.discard("*")
    related.discard(None)
    return sorted(related)
