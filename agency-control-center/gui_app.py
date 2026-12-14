#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Agency Control Center FINAL 3.1 — Persian RTL Windows GUI (advanced)"""
from __future__ import annotations

import json
import sys
import threading
import tkinter as tk
from tkinter import ttk, messagebox, simpledialog, scrolledtext, filedialog
from pathlib import Path
from datetime import datetime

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

BG = "#0f172a"
CARD = "#1e293b"
FG = "#f1f5f9"
ACCENT = "#38bdf8"
MUTED = "#94a3b8"

STATUS_FA = {
    "PENDING_APPROVAL": "در انتظار تأیید",
    "QUEUED": "در صف",
    "RUNNING": "در حال اجرا",
    "COMPLETED": "تکمیل‌شده",
    "FAILED": "ناموفق",
}


def load_roles():
    if not ROLES_PATH.exists():
        return {}
    data = json.loads(ROLES_PATH.read_text(encoding="utf-8"))
    return {r["id"]: r for r in data.get("roles", [])}


class AgencyGUI(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("مرکز کنترل ایجنت‌ها — FINAL 3.1")
        self.geometry("1100x720")
        self.minsize(900, 580)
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
        self.session_user = None
        self.selected_task_id = None
        self.filter_status = tk.StringVar(value="همه")
        self.pending_confirm_token = None
        self._auto_job = None

        self._build_style()
        self._build_layout()
        self.refresh_tasks(silent=True)
        self._update_stats()
        if self.runtime.recovered_task_ids:
            self.log(
                "بازیابی امنیتی: نیاز به تأیید مجدد → "
                + ", ".join(self.runtime.recovered_task_ids)
            )
        ui = (self.runtime.settings.get("ui") or {})
        sec = int(ui.get("auto_refresh_seconds") or 0)
        if sec > 0:
            self._schedule_auto(sec)

    def _build_style(self):
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except Exception:
            pass
        style.configure(".", background=BG, foreground=FG, fieldbackground=CARD)
        style.configure("TFrame", background=BG)
        style.configure("TLabel", background=BG, foreground=FG, font=("Tahoma", 10))
        style.configure("Title.TLabel", background=BG, foreground=ACCENT, font=("Tahoma", 14, "bold"))
        style.configure("Muted.TLabel", background=BG, foreground=MUTED, font=("Tahoma", 9))
        style.configure("Stat.TLabel", background=CARD, foreground=FG, font=("Tahoma", 10))
        style.configure("TButton", font=("Tahoma", 10), padding=6)
        style.configure("TNotebook", background=BG)
        style.configure("TNotebook.Tab", font=("Tahoma", 10), padding=[12, 6])
        style.configure("Treeview", background=CARD, foreground=FG, fieldbackground=CARD, rowheight=28)
        style.configure("Treeview.Heading", font=("Tahoma", 10, "bold"))
        style.map("Treeview", background=[("selected", "#334155")])

    def _build_layout(self):
        top = ttk.Frame(self)
        top.pack(fill="x", padx=12, pady=(10, 4))
        ttk.Label(top, text="مرکز کنترل ایجنت‌ها", style="Title.TLabel").pack(side="right")
        self.lbl_session = ttk.Label(top, text="نشست Suite: خارج", style="Muted.TLabel")
        self.lbl_session.pack(side="left")
        ver = self.runtime.settings.get("version", "")
        ttk.Label(top, text="نسخه " + str(ver), style="Muted.TLabel").pack(side="left", padx=12)

        # stats bar
        stats = ttk.Frame(self)
        stats.pack(fill="x", padx=12, pady=4)
        self.lbl_stats = ttk.Label(stats, text="", style="Stat.TLabel")
        self.lbl_stats.pack(fill="x", ipady=6)

        nb = ttk.Notebook(self)
        nb.pack(fill="both", expand=True, padx=12, pady=6)

        self.tab_tasks = ttk.Frame(nb)
        self.tab_suite = ttk.Frame(nb)
        self.tab_roles = ttk.Frame(nb)
        nb.add(self.tab_tasks, text="  وظایف و صف  ")
        nb.add(self.tab_suite, text="  اتصال Suite  ")
        nb.add(self.tab_roles, text="  نقش‌ها و الگوها  ")

        self._build_tasks_tab()
        self._build_suite_tab()
        self._build_roles_tab()

        foot = ttk.Frame(self)
        foot.pack(fill="x", padx=12, pady=(0, 8))
        ttk.Label(
            foot,
            text="این پنجره = هماهنگی و تأیید | Suite روی پورت ۸۷۸۷ = اجرای مالی",
            style="Muted.TLabel",
        ).pack(side="right")

    def _build_tasks_tab(self):
        body = ttk.Frame(self.tab_tasks)
        body.pack(fill="both", expand=True)

        right = ttk.Frame(body)
        right.pack(side="right", fill="y", padx=(8, 0))

        actions = [
            ("ثبت وظیفه", self.cmd_create),
            ("تأیید انتخاب‌شده", self.cmd_approve),
            ("دستورکار Handoff", self.cmd_handoff),
            ("اجرای Mock صف", self.cmd_execute),
            ("ارسال عنوان به Suite", self.cmd_send_task_to_suite),
            ("جزئیات وظیفه", self.cmd_details),
            ("خروجی Audit…", self.cmd_export_audit),
            ("بروزرسانی", lambda: self.refresh_tasks(silent=False)),
        ]
        for text, cmd in actions:
            ttk.Button(right, text=text, command=cmd, width=26).pack(pady=3, anchor="e")

        ttk.Label(right, text="فیلتر وضعیت").pack(anchor="e", pady=(12, 2))
        filt = ttk.Combobox(
            right,
            textvariable=self.filter_status,
            values=["همه", "در انتظار تأیید", "در صف", "تکمیل‌شده", "ناموفق"],
            state="readonly",
            width=24,
            justify="right",
        )
        filt.pack(anchor="e")
        filt.bind("<<ComboboxSelected>>", lambda e: self.refresh_tasks(silent=True))

        left = ttk.Frame(body)
        left.pack(side="left", fill="both", expand=True)

        cols = ("id", "status_fa", "level", "role_fa", "title")
        self.tree = ttk.Treeview(left, columns=cols, show="headings", height=12)
        heads = {
            "id": "شناسه",
            "status_fa": "وضعیت",
            "level": "سطح",
            "role_fa": "نقش",
            "title": "عنوان",
        }
        widths = {"id": 120, "status_fa": 110, "level": 50, "role_fa": 100, "title": 320}
        for c in cols:
            self.tree.heading(c, text=heads[c], anchor="e")
            self.tree.column(c, width=widths[c], anchor="e")
        self.tree.pack(fill="both", expand=True)
        self.tree.bind("<<TreeviewSelect>>", self._on_select)
        self.tree.bind("<Double-1>", lambda e: self.cmd_details())

        ttk.Label(left, text="گزارش رویدادها").pack(anchor="e", pady=(8, 2))
        self.log_box = scrolledtext.ScrolledText(
            left, height=9, wrap="word", bg=CARD, fg=FG, insertbackground=FG, font=("Tahoma", 10)
        )
        self.log_box.pack(fill="both", expand=True)
        try:
            self.log_box.tag_configure("rtl", justify="right")
        except Exception:
            pass

    def _build_suite_tab(self):
        f = ttk.Frame(self.tab_suite)
        f.pack(fill="both", expand=True, padx=8, pady=8)

        ttk.Label(
            f,
            text="اتصال امن فقط به localhost — رمز روی دیسک ذخیره نمی‌شود",
            style="Muted.TLabel",
        ).pack(anchor="e", pady=(0, 8))

        row = ttk.Frame(f)
        row.pack(fill="x", pady=4)
        self.ent_user = ttk.Entry(row, width=18, justify="right")
        self.ent_user.insert(0, "admin")
        self.ent_pass = ttk.Entry(row, width=18, show="*", justify="right")
        self.ent_pin = ttk.Entry(row, width=10, show="*", justify="right")
        ttk.Label(row, text="کاربر").pack(side="right", padx=4)
        self.ent_user.pack(side="right", padx=4)
        ttk.Label(row, text="رمز").pack(side="right", padx=4)
        self.ent_pass.pack(side="right", padx=4)
        ttk.Label(row, text="پین").pack(side="right", padx=4)
        self.ent_pin.pack(side="right", padx=4)

        btns = ttk.Frame(f)
        btns.pack(fill="x", pady=8)
        for text, cmd in [
            ("ورود و دریافت JWT", self.cmd_suite_login),
            ("سلامت سرور", self.cmd_suite_health),
            ("وضعیت ایجنت‌ها", self.cmd_suite_status),
            ("لیست هزینه‌های Orchestrator", self.cmd_suite_expenses),
        ]:
            ttk.Button(btns, text=text, command=cmd).pack(side="right", padx=4)

        ttk.Label(f, text="متن درخواست به Orchestrator").pack(anchor="e")
        self.suite_text = scrolledtext.ScrolledText(
            f, height=5, wrap="word", bg=CARD, fg=FG, insertbackground=FG, font=("Tahoma", 11)
        )
        self.suite_text.pack(fill="x", pady=4)
        try:
            self.suite_text.tag_configure("rtl", justify="right")
        except Exception:
            pass

        row2 = ttk.Frame(f)
        row2.pack(fill="x", pady=4)
        ttk.Button(row2, text="ارسال درخواست", command=self.cmd_suite_request_box).pack(
            side="right", padx=4
        )
        ttk.Button(row2, text="تأیید عملیات حساس Suite", command=self.cmd_suite_confirm_yes).pack(
            side="right", padx=4
        )
        ttk.Button(row2, text="رد عملیات", command=self.cmd_suite_confirm_no).pack(
            side="right", padx=4
        )

        self.chk_bridge = tk.BooleanVar(value=False)
        ttk.Checkbutton(
            f,
            text="فعال‌سازی موقت پل در حافظه (بدون نوشتن settings مگر ذخیره)",
            variable=self.chk_bridge,
        ).pack(anchor="e", pady=6)

        ttk.Button(f, text="ذخیره وضعیت پل در settings.json", command=self.cmd_save_bridge_flag).pack(
            anchor="e"
        )

    def _build_roles_tab(self):
        f = ttk.Frame(self.tab_roles)
        f.pack(fill="both", expand=True, padx=8, pady=8)
        ttk.Label(
            f,
            text="نقش‌ها به ایجنت‌های Suite نگاشت شده‌اند. دوبارکلیک = پر کردن الگوی متن.",
            style="Muted.TLabel",
        ).pack(anchor="e")

        cols = ("id", "title", "agent", "level")
        self.roles_tree = ttk.Treeview(f, columns=cols, show="headings", height=14)
        for c, h, w in [
            ("id", "کد", 100),
            ("title", "عنوان فارسی", 140),
            ("agent", "ایجنت Suite", 180),
            ("level", "سطح", 50),
        ]:
            self.roles_tree.heading(c, text=h, anchor="e")
            self.roles_tree.column(c, width=w, anchor="e")
        self.roles_tree.pack(fill="both", expand=True, pady=6)
        for rid, r in sorted(self.roles.items(), key=lambda x: x[1].get("title", "")):
            self.roles_tree.insert(
                "",
                "end",
                values=(
                    rid,
                    r.get("title") or rid,
                    r.get("suite_agent") or "",
                    r.get("level") or "",
                ),
            )
        self.roles_tree.bind("<Double-1>", self._on_role_dbl)

    def log(self, msg: str):
        stamp = datetime.now().strftime("%H:%M:%S")
        self.log_box.insert("end", "[" + stamp + "] " + msg + "\n", "rtl")
        self.log_box.see("end")

    def _on_select(self, _evt=None):
        sel = self.tree.selection()
        if not sel:
            self.selected_task_id = None
            return
        vals = self.tree.item(sel[0], "values")
        self.selected_task_id = vals[0] if vals else None

    def _role_title(self, role_id):
        if not role_id:
            return "-"
        r = self.roles.get(role_id) or {}
        return r.get("title") or role_id

    def _status_key_from_fa(self, fa):
        for k, v in STATUS_FA.items():
            if v == fa:
                return k
        return None

    def refresh_tasks(self, silent=False):
        for i in self.tree.get_children():
            self.tree.delete(i)
        want = self.filter_status.get()
        for t in self.runtime.engine.list_tasks():
            st = t.get("status") or ""
            st_fa = STATUS_FA.get(st, st)
            if want != "همه" and st_fa != want:
                continue
            self.tree.insert(
                "",
                "end",
                values=(
                    t.get("id") or "",
                    st_fa,
                    t.get("required_level") or "",
                    self._role_title(t.get("role_id")),
                    t.get("title") or "",
                ),
            )
        self._update_stats()
        if not silent:
            self.log("لیست وظایف بروزرسانی شد.")

    def _update_stats(self):
        tasks = self.runtime.engine.list_tasks()
        counts = {}
        for t in tasks:
            counts[t.get("status")] = counts.get(t.get("status"), 0) + 1
        parts = [
            "کل: " + str(len(tasks)),
            "در انتظار: " + str(counts.get("PENDING_APPROVAL", 0)),
            "صف: " + str(counts.get("QUEUED", 0)),
            "تکمیل: " + str(counts.get("COMPLETED", 0)),
            "ناموفق: " + str(counts.get("FAILED", 0)),
        ]
        self.lbl_stats.configure(text="  |  ".join(parts))

    def _schedule_auto(self, sec):
        def tick():
            self.refresh_tasks(silent=True)
            self._auto_job = self.after(sec * 1000, tick)

        self._auto_job = self.after(sec * 1000, tick)

    def cmd_create(self):
        win = tk.Toplevel(self)
        win.title("ثبت وظیفه")
        win.configure(bg=BG)
        win.geometry("480x320")
        win.transient(self)
        win.grab_set()

        def row(label, widget):
            fr = ttk.Frame(win)
            fr.pack(fill="x", padx=12, pady=6)
            ttk.Label(fr, text=label, width=14).pack(side="right")
            widget.pack(side="right", fill="x", expand=True, padx=(0, 8))

        title_var = tk.StringVar()
        role_var = tk.StringVar()
        level_var = tk.StringVar(value="L0")

        e_title = ttk.Entry(win, textvariable=title_var, justify="right")
        row("عنوان:", e_title)

        role_labels = [""] + [
            (self.roles[k].get("title") or k) + " (" + k + ")"
            for k in sorted(self.roles.keys())
        ]
        e_role = ttk.Combobox(win, textvariable=role_var, values=role_labels, justify="right")
        row("نقش:", e_role)

        e_level = ttk.Combobox(
            win, textvariable=level_var, values=["L0", "L1"], state="readonly", justify="right"
        )
        row("سطح مجوز:", e_level)

        def parse_role():
            raw = role_var.get().strip()
            if not raw:
                return None
            if "(" in raw and raw.endswith(")"):
                return raw[raw.rfind("(") + 1 : -1]
            return raw

        def on_role(_e=None):
            rid = parse_role()
            if rid and rid in self.roles:
                lvl = self.roles[rid].get("level") or "L0"
                if lvl in ("L0", "L1"):
                    level_var.set(lvl)
                elif lvl == "L2":
                    level_var.set("L1")  # ceiling runtime
                    self.log("سقف اجرا L1 است؛ نقش L2 با سطح L1 ثبت می‌شود.")

        e_role.bind("<<ComboboxSelected>>", on_role)

        def save():
            title = title_var.get().strip()
            if not title:
                messagebox.showwarning("توجه", "عنوان الزامی است.", parent=win)
                return
            role = parse_role()
            level = level_var.get().strip() or "L0"
            try:
                tid = self.runtime.create_task(title, required_level=level, role_id=role)
                self.log("وظیفه ثبت شد: " + tid)
                win.destroy()
                self.refresh_tasks(silent=True)
            except Exception as ex:
                messagebox.showerror("خطا", str(ex), parent=win)

        ttk.Button(win, text="ثبت", command=save).pack(pady=14)

    def cmd_approve(self):
        tid = self.selected_task_id
        if not tid:
            messagebox.showinfo("توجه", "ابتدا یک وظیفه را انتخاب کنید.")
            return
        default = (self.runtime.settings.get("ui") or {}).get("default_reviewer") or "مدیر"
        who = simpledialog.askstring("تأیید انسانی", "برچسب بازبین:", initialvalue=default, parent=self)
        if not who or not who.strip():
            return
        try:
            self.runtime.approve_task(tid, who.strip())
            self.log("تأیید شد → در صف: " + tid)
            self.refresh_tasks(silent=True)
        except Exception as ex:
            messagebox.showerror("خطا", str(ex))

    def cmd_handoff(self):
        tid = self.selected_task_id
        if not tid:
            messagebox.showinfo("توجه", "وظیفه‌ای انتخاب نشده.")
            return
        t = self.runtime.get_task(tid)
        path = write_handoff(t, HANDOFF, self.roles)
        self.log("Handoff: " + str(path))
        messagebox.showinfo("دستورکار", "ذخیره شد:\n" + str(path))

    def cmd_execute(self):
        def work():
            try:
                out = self.runtime.run_pending_tasks()
                n = len(out.get("completed") or [])
                err = out.get("errors") or []
                self.after(0, lambda: (self.log("Mock تکمیل: " + str(n) + " | خطا: " + str(err)), self.refresh_tasks(silent=True)))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("خطا", str(ex)))

        threading.Thread(target=work, daemon=True).start()
        self.log("اجرای Mock صف…")

    def cmd_details(self):
        tid = self.selected_task_id
        if not tid:
            return
        t = self.runtime.get_task(tid)
        if not t:
            return
        win = tk.Toplevel(self)
        win.title("جزئیات " + tid)
        win.geometry("520x400")
        win.configure(bg=BG)
        txt = scrolledtext.ScrolledText(win, wrap="word", bg=CARD, fg=FG, font=("Tahoma", 10))
        txt.pack(fill="both", expand=True, padx=8, pady=8)
        txt.insert("end", json.dumps(t, ensure_ascii=False, indent=2))
        txt.configure(state="disabled")

    def cmd_export_audit(self):
        events = self.runtime.engine.audit_events(self.selected_task_id)
        path = filedialog.asksaveasfilename(
            defaultextension=".json",
            filetypes=[("JSON", "*.json")],
            initialfile="audit-export.json",
        )
        if not path:
            return
        Path(path).write_text(json.dumps(events, ensure_ascii=False, indent=2), encoding="utf-8")
        self.log("Audit ذخیره شد: " + path)

    def _bridge(self, force=False):
        settings = dict(self.runtime.settings)
        if force or self.chk_bridge.get():
            settings["network_enabled"] = True
            sb = dict(settings.get("suite_bridge") or {})
            sb["enabled"] = True
            settings["suite_bridge"] = sb
        return SuiteBridge(settings)

    def cmd_suite_login(self):
        user = self.ent_user.get().strip()
        password = self.ent_pass.get()
        pin = self.ent_pin.get()

        def work():
            try:
                bridge = self._bridge(force=True)
                res = bridge.login(user, password, pin)
                token = res.get("token") or res.get("accessToken") or ""
                if not token:
                    raise SuiteBridgeError("پاسخ ورود توکن نداشت: " + str(res)[:300])

                def ok():
                    self.session_jwt = token
                    self.session_user = user
                    self.lbl_session.configure(text="نشست Suite: " + user)
                    self.ent_pass.delete(0, "end")
                    self.ent_pin.delete(0, "end")
                    self.log("ورود Suite موفق — JWT فقط در حافظه نشست")

                self.after(0, ok)
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("ورود", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_health(self):
        def work():
            try:
                h = self._bridge(force=True).health()
                self.after(0, lambda: self.log("سلامت Suite: " + json.dumps(h, ensure_ascii=False)[:600]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_status(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ابتدا ورود Suite را انجام دهید.")
            return

        def work():
            try:
                st = self._bridge(force=True).status(self.session_jwt)
                self.after(0, lambda: self.log("وضعیت:\n" + json.dumps(st, ensure_ascii=False, indent=2)[:2500]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_expenses(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ابتدا وارد Suite شوید.")
            return

        def work():
            try:
                data = self._bridge(force=True).expenses(self.session_jwt)
                self.after(0, lambda: self.log("هزینه‌ها:\n" + json.dumps(data, ensure_ascii=False, indent=2)[:2500]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def _handle_suite_result(self, res):
        self.log("پاسخ Suite:\n" + json.dumps(res, ensure_ascii=False, indent=2)[:2500])
        RESULTS.mkdir(exist_ok=True)
        (RESULTS / "last-suite-response.json").write_text(
            json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        if isinstance(res, dict) and res.get("type") == "confirmation_required":
            self.pending_confirm_token = res.get("token")
            self.log("نیاز به تأیید Suite — از دکمه‌های تأیید/رد استفاده کنید. token ذخیره موقت شد.")
            messagebox.showinfo(
                "تأیید لازم",
                res.get("message") or "این عملیات نیاز به تأیید دارد.",
            )

    def cmd_suite_request_box(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ابتدا ورود کنید.")
            return
        text = self.suite_text.get("1.0", "end").strip()
        if not text:
            messagebox.showwarning("توجه", "متن درخواست خالی است.")
            return

        def work():
            try:
                res = self._bridge(force=True).request_text(self.session_jwt, text)
                self.after(0, lambda: self._handle_suite_result(res))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_send_task_to_suite(self):
        tid = self.selected_task_id
        if not tid:
            messagebox.showinfo("توجه", "وظیفه‌ای انتخاب نشده.")
            return
        t = self.runtime.get_task(tid)
        if not t:
            return
        self.suite_text.delete("1.0", "end")
        self.suite_text.insert("end", t.get("title") or "")
        messagebox.showinfo("Suite", "عنوان وظیفه در کادر درخواست قرار گرفت. به زبانه Suite بروید و ارسال کنید.")

    def cmd_suite_confirm_yes(self):
        self._suite_confirm(True)

    def cmd_suite_confirm_no(self):
        self._suite_confirm(False)

    def _suite_confirm(self, approved):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ورود لازم است.")
            return
        tok = self.pending_confirm_token
        if not tok:
            tok = simpledialog.askstring("توکن تأیید", "token عملیات Suite:", parent=self)
        if not tok:
            return

        def work():
            try:
                res = self._bridge(force=True).confirm(self.session_jwt, tok, approved=approved)
                def done():
                    self.pending_confirm_token = None
                    self._handle_suite_result(res)

                self.after(0, done)
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("تأیید", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_save_bridge_flag(self):
        path = SETTINGS
        data = json.loads(path.read_text(encoding="utf-8"))
        data["network_enabled"] = bool(self.chk_bridge.get())
        sb = data.get("suite_bridge") or {}
        sb["enabled"] = bool(self.chk_bridge.get())
        data["suite_bridge"] = sb
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        self.runtime.settings = data
        self.log("settings.json بروزرسانی شد (پل=" + str(self.chk_bridge.get()) + ")")

    def _on_role_dbl(self, _evt=None):
        sel = self.roles_tree.selection()
        if not sel:
            return
        rid = self.roles_tree.item(sel[0], "values")[0]
        r = self.roles.get(rid) or {}
        templates = r.get("templates") or []
        sample = templates[0] if templates else ("درخواست مربوط به " + (r.get("title") or rid))
        self.suite_text.delete("1.0", "end")
        self.suite_text.insert("end", sample)
        self.log("الگوی نقش «" + (r.get("title") or rid) + "» در کادر Suite قرار گرفت.")


def main():
    app = AgencyGUI()
    app.mainloop()


if __name__ == "__main__":
    main()
