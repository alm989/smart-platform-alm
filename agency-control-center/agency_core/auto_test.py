# -*- coding: utf-8 -*-
"""
آزمون‌های خودکار محلی — بدون شبکه اجباری، بدون نوشتن داده مالی واقعی Suite.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[2]  # repo root
ACC = Path(__file__).resolve().parents[1]


def _run(cmd, cwd=None, timeout=60):
    try:
        p = subprocess.run(
            cmd,
            cwd=str(cwd or ROOT),
            capture_output=True,
            text=True,
            timeout=timeout,
            shell=False,
        )
        return {
            "ok": p.returncode == 0,
            "code": p.returncode,
            "stdout": (p.stdout or "")[-2000:],
            "stderr": (p.stderr or "")[-2000:],
        }
    except Exception as e:
        return {"ok": False, "code": -1, "stdout": "", "stderr": str(e)}


def run_all_safe_tests():
    results = []
    ts = datetime.now(timezone.utc).isoformat()

    # 1) Node syntax server
    server_js = ROOT / "server" / "server.js"
    if server_js.exists():
        results.append(
            {
                "id": "server_syntax",
                "title": "syntax سرور",
                **_run([sys.executable.replace("python.exe", "node") if False else "node", "--check", str(server_js)]),
            }
        )
        # use node explicitly
        results[-1] = {"id": "server_syntax", "title": "syntax سرور", **_run(["node", "--check", str(server_js)])}

    # 2) orchestrator-core load
    orch_idx = ROOT / "orchestrator-core" / "index.js"
    if orch_idx.exists():
        results.append(
            {
                "id": "orch_load",
                "title": "بارگذاری orchestrator-core",
                **_run(
                    [
                        "node",
                        "-e",
                        "const {createSmartPlatformOrchestrator}=require('./orchestrator-core');"
                        "const o=createSmartPlatformOrchestrator();"
                        "const s=o.getStatus();"
                        "if(!s.agents||!s.agents.length) process.exit(2);"
                        "console.log('agents', s.agents.length);",
                    ]
                ),
            }
        )

    # 3) intent detect smoke (expense)
    if orch_idx.exists():
        results.append(
            {
                "id": "intent_expense",
                "title": "تشخیص intent هزینه",
                **_run(
                    [
                        "node",
                        "-e",
                        "const DE=require('./orchestrator-core/src/orchestrator/DecisionEngine');"
                        "const AR=require('./orchestrator-core/src/orchestrator/AgentRegistry');"
                        "const e=new DE(new AR());"
                        "const d=e.decide('یک هزینه ۲ میلیون تومانی ثبت کن');"
                        "if(!d.success||d.intent!=='register_expense') process.exit(2);"
                        "if(!d.requiresConfirmation) process.exit(3);"
                        "console.log('ok', d.intent, d.requiresConfirmation);",
                    ]
                ),
            }
        )

    # 4) payroll_execute must require confirmation
    if orch_idx.exists():
        results.append(
            {
                "id": "payroll_confirm_gate",
                "title": "تأیید اجباری حقوق",
                **_run(
                    [
                        "node",
                        "-e",
                        "const DE=require('./orchestrator-core/src/orchestrator/DecisionEngine');"
                        "const AR=require('./orchestrator-core/src/orchestrator/AgentRegistry');"
                        "const e=new DE(new AR());"
                        "const d=e.decide('پرداخت حقوق این ماه را اجرا کن');"
                        "if(d.intent!=='payroll_execute'||!d.requiresConfirmation) process.exit(2);"
                        "console.log('ok gate');",
                    ]
                ),
            }
        )

    # 5) ACC knowledge files
    for name in (
        "modules/suite_modules.json",
        "knowledge/modules-full-catalog.json",
        "knowledge/intent-map.json",
        "data/settings.json",
    ):
        p = ACC / name
        ok = p.is_file()
        results.append(
            {
                "id": "file_" + name.replace("/", "_"),
                "title": "وجود " + name,
                "ok": ok,
                "code": 0 if ok else 1,
                "stdout": str(p) if ok else "",
                "stderr": "missing" if not ok else "",
            }
        )

    # 6) settings safe defaults
    settings_path = ACC / "data" / "settings.json"
    if settings_path.exists():
        try:
            s = json.loads(settings_path.read_text(encoding="utf-8"))
            safe = (
                s.get("safe_mode", True) is True
                and s.get("shell_execution_enabled") is not True
                and s.get("automatic_project_writes") is not True
                and s.get("human_approval_required", True) is True
            )
            results.append(
                {
                    "id": "settings_safe",
                    "title": "پیش‌فرض‌های امن ACC",
                    "ok": safe,
                    "code": 0 if safe else 1,
                    "stdout": json.dumps(
                        {
                            "safe_mode": s.get("safe_mode"),
                            "network_enabled": s.get("network_enabled"),
                            "shell_execution_enabled": s.get("shell_execution_enabled"),
                            "human_approval_required": s.get("human_approval_required"),
                        },
                        ensure_ascii=False,
                    ),
                    "stderr": "" if safe else "تنظیمات ناامن",
                }
            )
        except Exception as e:
            results.append(
                {"id": "settings_safe", "title": "پیش‌فرض‌های امن ACC", "ok": False, "code": 1, "stdout": "", "stderr": str(e)}
            )

    passed = sum(1 for r in results if r.get("ok"))
    failed = sum(1 for r in results if not r.get("ok"))
    report = {
        "at": ts,
        "passed": passed,
        "failed": failed,
        "total": len(results),
        "ok": failed == 0,
        "results": results,
    }

    out_dir = ACC / "data" / "test-reports"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / ("report-" + datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S") + ".json")
    out_file.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    report["report_path"] = str(out_file)
    return report


if __name__ == "__main__":
    r = run_all_safe_tests()
    print(json.dumps({"ok": r["ok"], "passed": r["passed"], "failed": r["failed"], "path": r.get("report_path")}, ensure_ascii=False))
    raise SystemExit(0 if r["ok"] else 1)
