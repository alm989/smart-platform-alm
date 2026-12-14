#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Agency Control Center FINAL — Windows GUI (Persian RTL)"""
from __future__ import annotations

import json
import sys
import threading
import tkinter as tk
from tkinter import ttk, messagebox, simpledialog, scrolledtext
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from agency_core.runtime import build_runtime
from agency_core.handoff import write_handoff
from agency_core.suite_bridge import SuiteBridge, SuiteBridgeError

DATA = ROOT / "data"
SETTINGS = DATA / "settings.json"
DB = DATA / "agency.sqlite3"
HANDOFF = ROOT / "handoff"
RESULTS = ROOT / "results"
ROLES_PATH = ROOT / "roles" / "finance_ops_roles.json"

# UI colors
BG = "#0f172a"
CARD = "#1e293b"
FG = "#f1f5f9"
ACCENT = "#38bdf8"
OK = "#4ade80"
WARN = "#fbbf24"


def load_roles():
    if not ROLES_PATH.exists():
        return {}
    data = json.loads(ROLES_PATH.read_text(encoding="utf-8"))
    return {r["id"]: r for r in data.get("roles", [])}


class AgencyGUI(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("مرکز کنترل ایجنت‌ها — FINAL 3.0")
        self.geometry("980x640")
        self.minsize(820, 520)
        self.configure(bg=BG)
        try:
            self.option_add("*font", "Tahoma 10")
        except Exception:
            pass

        DATA.mkdir(parents=True, exist_ok=True)
        HANDOFF.mkdir(parents=True, exist_ok=True)
        RESULTS.mkdir(parents=True, exist_ok=True)

        if not SETTINGS.exists():
            messagebox.showerror("خطا", "فایل data/settings.json پیدا نشد.")
            self.destroy()
            return

        self.runtime = build_runtime(str(SETTINGS), str(DB))
        self.roles = load_roles()
        self.session_jwt = None
        self.selected_task_id = None

        self._build_style()
        self._build_layout()
        self.refresh_tasks()
        if self.runtime.recovered_task_ids:
            self.log(
                "بازیابی: نیاز به تأیید مجدد → "
                + ", ".join(self.runtime.recovered_task_ids)
            )

    def _build_style(self):
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except Exception:
            pass
        style.configure(".", background=BG, foreground=FG, fieldbackground=CARD)
        style.configure("TFrame", background=BG)
        style.configure("Card.TFrame", background=CARD)
        style.configure("TLabel", background=BG, foreground=FG, font=("Tahoma", 10))
        style.configure("Title.TLabel", background=BG, foreground=ACCENT, font=("Tahoma", 14, "bold"))
        style.configure("TButton", font=("Tahoma", 10), padding=6)
        style.configure("Treeview", background=CARD, foreground=FG, fieldbackground=CARD, rowheight=26)
        style.configure("Treeview.Heading", font=("Tahoma", 10, "bold"))
        style.map("Treeview", background=[("selected", "#334155")])

    def _build_layout(self):
        top = ttk.Frame(self)
        top.pack(fill="x", padx=12, pady=(12, 6))

        ttk.Label(top, text="مرکز کنترل ایجنت‌ها", style="Title.TLabel").pack(side="right")
        ver = self.runtime.settings.get("version", "")
        ttk.Label(top, text="نسخه " + str(ver)).pack(side="left")

        body = ttk.Frame(self)
        body.pack(fill="both", expand=True, padx=12, pady=6)

        # Right panel — actions (RTL feel: actions on the right)
        right = ttk.Frame(body)
        right.pack(side="right", fill="y", padx=(8, 0))

        buttons = [
            ("ثبت وظیفه جدید", self.cmd_create),
            ("تأیید وظیفه انتخاب‌شده", self.cmd_approve),
            ("ساخت دستورکار (Handoff)", self.cmd_handoff),
            ("اجرای Mock صف", self.cmd_execute),
            ("نمایش Audit", self.cmd_audit),
            ("بروزرسانی لیست", self.refresh_tasks),
            ("Suite — سلامت", self.cmd_suite_health),
            ("Suite — وضعیت (JWT)", self.cmd_suite_status),
            ("Suite — درخواست متنی", self.cmd_suite_request),
        ]
        for text, cmd in buttons:
            b = ttk.Button(right, text=text, command=cmd, width=28)
            b.pack(pady=4, anchor="e")

        # Left — task list + log
        left = ttk.Frame(body)
        left.pack(side="left", fill="both", expand=True)

        cols = ("id", "status", "level", "role", "title")
        self.tree = ttk.Treeview(left, columns=cols, show="headings", height=14)
        headings = {
            "id": "شناسه",
            "status": "وضعیت",
            "level": "سطح",
            "role": "نقش",
            "title": "عنوان",
        }
        widths = {"id": 130, "status": 120, "level": 50, "role": 90, "title": 280}
        for c in cols:
            self.tree.heading(c, text=headings[c], anchor="e")
            self.tree.column(c, width=widths[c], anchor="e")
        self.tree.pack(fill="both", expand=True)
        self.tree.bind("<<TreeviewSelect>>", self._on_select)

        ttk.Label(left, text="گزارش رویدادها").pack(anchor="e", pady=(8, 2))
        self.log_box = scrolledtext.ScrolledText(
            left,
            height=10,
            wrap="word",
            bg=CARD,
            fg=FG,
            insertbackground=FG,
            font=("Tahoma", 10),
        )
        self.log_box.pack(fill="both", expand=True)
        try:
            self.log_box.tag_configure("rtl", justify="right")
        except Exception:
            pass

        foot = ttk.Frame(self)
        foot.pack(fill="x", padx=12, pady=(0, 10))
        ttk.Label(
            foot,
            text="Suite = موتور اجرا | این پنجره = صف و تأیید انسانی",
        ).pack(side="right")

    def log(self, msg: str):
        self.log_box.insert("end", msg + "\n", "rtl")
        self.log_box.see("end")

    def _on_select(self, _evt=None):
        sel = self.tree.selection()
        if not sel:
            self.selected_task_id = None
            return
        vals = self.tree.item(sel[0], "values")
        self.selected_task_id = vals[0] if vals else None

    def refresh_tasks(self):
        for i in self.tree.get_children():
            self.tree.delete(i)
        for t in self.runtime.engine.list_tasks():
            self.tree.insert(
                "",
                "end",
                values=(
                    t.get("id") or "",
                    t.get("status") or "",
                    t.get("required_level") or "",
                    t.get("role_id") or "-",
                    t.get("title") or "",
                ),
            )
        self.log("لیست وظایف بروزرسانی شد.")

    def cmd_create(self):
        win = tk.Toplevel(self)
        win.title("ثبت وظیفه")
        win.configure(bg=BG)
        win.geometry("420x280")
        win.transient(self)
        win.grab_set()

        def row(label, widget):
            f = ttk.Frame(win)
            f.pack(fill="x", padx=12, pady=6)
            ttk.Label(f, text=label, width=14).pack(side="right")
            widget.pack(side="right", fill="x", expand=True, padx=(0, 8))

        title_var = tk.StringVar()
        role_var = tk.StringVar(value="")
        level_var = tk.StringVar(value="L0")

        e_title = ttk.Entry(win, textvariable=title_var, justify="right")
        row("عنوان:", e_title)

        roles_list = [""] + sorted(self.roles.keys())
        e_role = ttk.Combobox(win, textvariable=role_var, values=roles_list, justify="right")
        row("نقش:", e_role)

        e_level = ttk.Combobox(
            win, textvariable=level_var, values=["L0", "L1"], state="readonly", justify="right"
        )
        row("سطح مجوز:", e_level)

        def save():
            title = title_var.get().strip()
            if not title:
                messagebox.showwarning("توجه", "عنوان الزامی است.", parent=win)
                return
            role = role_var.get().strip() or None
            level = level_var.get().strip() or "L0"
            try:
                tid = self.runtime.create_task(title, required_level=level, role_id=role)
                self.log("وظیفه ثبت شد: " + tid)
                win.destroy()
                self.refresh_tasks()
            except Exception as ex:
                messagebox.showerror("خطا", str(ex), parent=win)

        ttk.Button(win, text="ثبت", command=save).pack(pady=12)

    def cmd_approve(self):
        tid = self.selected_task_id
        if not tid:
            messagebox.showinfo("توجه", "ابتدا یک وظیفه از لیست انتخاب کنید.")
            return
        who = simpledialog.askstring("تأیید انسانی", "برچسب بازبین:", parent=self)
        if not who or not who.strip():
            return
        try:
            self.runtime.approve_task(tid, who.strip())
            self.log("تأیید شد → صف اجرا: " + tid)
            self.refresh_tasks()
        except Exception as ex:
            messagebox.showerror("خطا", str(ex))

    def cmd_handoff(self):
        tid = self.selected_task_id
        if not tid:
            messagebox.showinfo("توجه", "وظیفه‌ای انتخاب نشده است.")
            return
        t = self.runtime.get_task(tid)
        if not t:
            messagebox.showerror("خطا", "وظیفه پیدا نشد.")
            return
        path = write_handoff(t, HANDOFF, self.roles)
        self.log("دستورکار ساخته شد: " + str(path))
        messagebox.showinfo("Handoff", "فایل ذخیره شد:\n" + str(path))

    def cmd_execute(self):
        def work():
            try:
                out = self.runtime.run_pending_tasks()
                n = len(out.get("completed") or [])
                err = out.get("errors") or []
                self.after(0, lambda: self._after_execute(n, err))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("خطا", str(ex)))

        threading.Thread(target=work, daemon=True).start()
        self.log("اجرای صف Mock شروع شد…")

    def _after_execute(self, n, err):
        self.log("تکمیل‌شده: " + str(n) + " | خطاها: " + str(err))
        self.refresh_tasks()

    def cmd_audit(self):
        tid = self.selected_task_id
        events = self.runtime.engine.audit_events(tid)
        self.log("— audit —")
        for ev in events[-30:]:
            self.log(
                str(ev.get("id"))
                + " | "
                + str(ev.get("event"))
                + " | "
                + str(ev.get("details"))
            )

    def _suite_settings_enabled(self):
        sb_settings = dict(self.runtime.settings)
        sb_settings["network_enabled"] = True
        sb = dict(sb_settings.get("suite_bridge") or {})
        sb["enabled"] = True
        sb_settings["suite_bridge"] = sb
        return sb_settings

    def cmd_suite_health(self):
        def work():
            try:
                bridge = SuiteBridge(self._suite_settings_enabled())
                h = bridge.health()
                self.after(0, lambda: self.log("Suite health: " + json.dumps(h, ensure_ascii=False)[:500]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_status(self):
        if not self.session_jwt:
            tok = simpledialog.askstring("JWT", "توکن Bearer را وارد کنید:", parent=self)
            if not tok:
                return
            self.session_jwt = tok.strip()

        def work():
            try:
                bridge = SuiteBridge(self._suite_settings_enabled())
                st = bridge.status(self.session_jwt)
                text = json.dumps(st, ensure_ascii=False, indent=2)[:2000]
                self.after(0, lambda: self.log("Suite status:\n" + text))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_request(self):
        settings = self.runtime.settings
        if not (
            settings.get("suite_bridge", {}).get("enabled")
            and settings.get("network_enabled")
        ):
            messagebox.showwarning(
                "پل خاموش",
                "در data/settings.json این مقادیر را true کنید:\n"
                "network_enabled\n"
                "suite_bridge.enabled",
            )
            return
        if not self.session_jwt:
            tok = simpledialog.askstring("JWT", "توکن Bearer:", parent=self)
            if not tok:
                return
            self.session_jwt = tok.strip()
        text = simpledialog.askstring("درخواست", "متن فارسی درخواست:", parent=self)
        if not text:
            return

        def work():
            try:
                bridge = SuiteBridge(settings)
                res = bridge.request_text(self.session_jwt, text)
                RESULTS.mkdir(exist_ok=True)
                (RESULTS / "last-suite-response.json").write_text(
                    json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8"
                )
                self.after(
                    0,
                    lambda: self.log(
                        "پاسخ Suite:\n" + json.dumps(res, ensure_ascii=False, indent=2)[:2500]
                    ),
                )
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()


def main():
    app = AgencyGUI()
    app.mainloop()


if __name__ == "__main__":
    main()
