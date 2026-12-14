# -*- coding: utf-8 -*-
"""سرویس دانش عمیق ماژول‌ها برای GUI و CLI"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
K = ROOT / "knowledge"


def _load(name):
    p = K / name
    if not p.exists():
        return {}
    return json.loads(p.read_text(encoding="utf-8"))


def full_module_profile(module_id: str):
    """پروفایل کامل یک ماژول از کاتالوگ + گراف + playbook + intent."""
    catalog = _load("modules-full-catalog.json")
    graph = _load("module-graph.json")
    playbooks = (_load("playbooks.json") or {}).get("playbooks") or {}
    intents = (_load("intent-map.json") or {}).get("intents") or []
    suite_path = ROOT / "modules" / "suite_modules.json"
    suite = {}
    if suite_path.exists():
        for m in (json.loads(suite_path.read_text(encoding="utf-8")).get("modules") or []):
            if m.get("id") == module_id:
                suite = m
                break
    base = {}
    for m in catalog.get("modules") or []:
        if m.get("id") == module_id:
            base = dict(m)
            break
    if suite:
        base.update({k: suite[k] for k in suite if k not in ("id",) or True})
        base["id"] = module_id
    edges = [e for e in (graph.get("edges") or []) if e.get("from") == module_id or e.get("to") == module_id]
    related_intents = [i for i in intents if i.get("module") == module_id]
    pb = playbooks.get(module_id)
    return {
        "module": base or suite or {"id": module_id},
        "edges": edges,
        "intents": related_intents,
        "playbook": pb,
        "depth": {
            "has_agent": bool((base or suite).get("agent_id")),
            "has_data_file": bool((base or suite).get("data_file")),
            "template_count": len((suite or {}).get("templates") or (base or {}).get("templates") or []),
            "link_count": len(edges),
        },
    }


def list_all_profiles():
    suite_path = ROOT / "modules" / "suite_modules.json"
    ids = []
    if suite_path.exists():
        ids = [m.get("id") for m in json.loads(suite_path.read_text(encoding="utf-8")).get("modules") or [] if m.get("id")]
    return [full_module_profile(i) for i in ids]


def match_intent(text: str):
    text_l = (text or "").lower()
    intents = (_load("intent-map.json") or {}).get("intents") or []
    hits = []
    for it in intents:
        for p in it.get("patterns") or []:
            if str(p).lower() in text_l:
                hits.append(it)
                break
    return hits
