#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""مرکز کنترل ایجنت‌ها FINAL 3.3 — فارسی، راست‌چین، ماژول‌های Suite"""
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
from agency_core.module_catalog import list_modules_with_status, load_roles_catalog

DATA = ROOT / "data"
SETTINGS = DATA / "settings.json"
DB = DATA / "agency.sqlite3"
HANDOFF = ROOT / "handoff"
RESULTS = ROOT / "results"

BG = "#f4f6f8"
CARD = "#ffffff"
PANEL = "#eef2f7"
FG = "#0f172a"
FG_MUTED = "#334155"
ACCENT = "#0b5cab"
BTN_BG = "#0b5cab"
BTN_FG = "#ffffff"

STATUS_FA = {
    "PENDING_APPROVAL": "در انتظار تأیید",
    "QUEUED": "در صف اجرا",
    "RUNNING": "در حال اجرا",
    "COMPLETED": "تکمیل‌شده",
    "FAILED": "ناموفق",
}


class AgencyGUI(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("مرکز کنترل ایجنت‌ها — نسخه ۳٫۳ (ماژول‌ها)")
        self.geometry("1220x780")
        self.minsize(980, 640)
        self.configure(bg=BG)

        ui = {}
        if SETTINGS.exists():
            try:
                ui = json.loads(SETTINGS.read_text(encoding="utf-8")).get("ui") or {}
            except Exception:
                ui = {}
        self.font_family = ui.get("font_family") or "Tahoma"
        self.font_size = int(ui.get("font_size") or 11)
        self.font_ui = (self.font_family, self.font_size)
        self.font_title = (self.font_family, self.font_size + 4, "bold")
        self.font_btn = (self.font_family, self.font_size, "bold")
        self.font_small = (self.font_family, max(9, self.font_size - 1))

        DATA.mkdir(parents=True, exist_ok=True)
        HANDOFF.mkdir(parents=True, exist_ok=True)
        RESULTS.mkdir(parents=True, exist_ok=True)

        if not SETTINGS.exists():
            messagebox.showerror("خطا", "فایل data/settings.json پیدا نشد.")
            self.destroy()
            return

        self.runtime = build_runtime(str(SETTINGS), str(DB))
        self.roles = load_roles_catalog()
        self.modules = list_modules_with_status()
        self.session_jwt = None
        self.selected_task_id = None
        self.filter_status = tk.StringVar(value="همه")
        self.pending_confirm_token = None
        self.bridge_temp = tk.BooleanVar(value=False)

        self._style()
        self._menu()
        self._layout()
        self.refresh_tasks(silent=True)
        self.refresh_modules()
        if self.runtime.recovered_task_ids:
            self.log("بازیابی: تأیید مجدد لازم است → " + "، ".join(self.runtime.recovered_task_ids))

    def _style(self):
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except Exception:
            pass
        style.configure(".", background=BG, foreground=FG, fieldbackground=CARD, font=self.font_ui)
        style.configure("TFrame", background=BG)
        style.configure("Panel.TFrame", background=PANEL)
        style.configure("TLabel", background=BG, foreground=FG, font=self.font_ui)
        style.configure("Title.TLabel", background=BG, foreground=ACCENT, font=self.font_title)
        style.configure("Muted.TLabel", background=BG, foreground=FG_MUTED, font=self.font_small)
        style.configure("Panel.TLabel", background=PANEL, foreground=FG, font=self.font_ui)
        style.configure("Stat.TLabel", background=CARD, foreground=FG, font=self.font_ui, padding=8)
        style.configure("TButton", font=self.font_btn, padding=(10, 8))
        style.configure("Accent.TButton", font=self.font_btn, padding=(10, 8), background=BTN_BG, foreground=BTN_FG)
        style.map("Accent.TButton", background=[("active", "#094a8f")])
        style.configure("TNotebook.Tab", font=self.font_btn, padding=[12, 8])
        style.configure("Treeview", background=CARD, foreground=FG, fieldbackground=CARD, rowheight=30, font=self.font_ui)
        style.configure("Treeview.Heading", font=self.font_btn, background=PANEL, foreground=FG)
        style.map("Treeview", background=[("selected", "#dbeafe")], foreground=[("selected", FG)])

    def _menu(self):
        menubar = tk.Menu(self, tearoff=0, font=self.font_ui, bg=CARD, fg=FG)
        m1 = tk.Menu(menubar, tearoff=0, font=self.font_ui)
        m1.add_command(label="بروزرسانی وظایف", command=lambda: self.refresh_tasks(False))
        m1.add_command(label="بروزرسانی ماژول‌ها", command=self.refresh_modules)
        m1.add_command(label="خروجی ممیزی…", command=self.cmd_export_audit)
        m1.add_separator()
        m1.add_command(label="خروج", command=self.destroy)
        menubar.add_cascade(label="پرونده", menu=m1)
        m2 = tk.Menu(menubar, tearoff=0, font=self.font_ui)
        m2.add_command(label="ثبت وظیفه", command=self.cmd_create)
        m2.add_command(label="تأیید", command=self.cmd_approve)
        m2.add_command(label="دستورکار", command=self.cmd_handoff)
        m2.add_command(label="شبیه‌سازی صف", command=self.cmd_execute)
        menubar.add_cascade(label="وظایف", menu=m2)
        m3 = tk.Menu(menubar, tearoff=0, font=self.font_ui)
        m3.add_command(label="سلامت Suite", command=self.cmd_suite_health)
        m3.add_command(label="داشبورد ارکستراتور", command=self.cmd_suite_dashboard)
        m3.add_command(label="ممیزی Suite", command=self.cmd_suite_audit_api)
        menubar.add_cascade(label="سامانه Suite", menu=m3)
        self.config(menu=menubar)

    def _btn(self, parent, text, cmd, accent=False):
        b = ttk.Button(parent, text=text, command=cmd, style="Accent.TButton" if accent else "TButton", width=28)
        b.pack(pady=4, anchor="e", fill="x")
        return b

    def _layout(self):
        top = ttk.Frame(self)
        top.pack(fill="x", padx=14, pady=(12, 4))
        ttk.Label(top, text="مرکز کنترل ایجنت‌ها", style="Title.TLabel").pack(side="right")
        self.lbl_session = ttk.Label(top, text="ورود Suite: خارج", style="Muted.TLabel")
        self.lbl_session.pack(side="left")
        ttk.Label(top, text="نسخه " + str(self.runtime.settings.get("version", "")), style="Muted.TLabel").pack(
            side="left", padx=12
        )

        sf = ttk.Frame(self)
        sf.pack(fill="x", padx=14, pady=4)
        self.lbl_stats = ttk.Label(sf, text="", style="Stat.TLabel")
        self.lbl_stats.pack(fill="x")

        nb = ttk.Notebook(self)
        nb.pack(fill="both", expand=True, padx=14, pady=6)
        self.tab_tasks = ttk.Frame(nb)
        self.tab_mods = ttk.Frame(nb)
        self.tab_suite = ttk.Frame(nb)
        self.tab_roles = ttk.Frame(nb)
        nb.add(self.tab_tasks, text="  صف وظایف  ")
        nb.add(self.tab_mods, text="  ماژول‌های Suite  ")
        nb.add(self.tab_suite, text="  اتصال Suite  ")
        nb.add(self.tab_roles, text="  نقش‌ها  ")

        self._tab_tasks()
        self._tab_modules()
        self._tab_suite()
        self._tab_roles()

        foot = ttk.Frame(self)
        foot.pack(fill="x", padx=14, pady=(0, 10))
        ttk.Label(
            foot,
            text="منوی عملیات سمت راست  |  داده واقعی: server\\data\\modules  |  رمز ذخیره نمی‌شود",
            style="Muted.TLabel",
        ).pack(side="right")

    def _tab_tasks(self):
        body = ttk.Frame(self.tab_tasks)
        body.pack(fill="both", expand=True, padx=4, pady=4)
        right = ttk.Frame(body, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی عملیات", style="Panel.TLabel", font=self.font_title).pack(anchor="e", pady=(4, 10))
        self._btn(right, "ثبت وظیفه جدید", self.cmd_create, True)
        self._btn(right, "تأیید وظیفه انتخاب‌شده", self.cmd_approve)
        self._btn(right, "ساخت دستورکار", self.cmd_handoff)
        self._btn(right, "اجرای شبیه‌سازی صف", self.cmd_execute)
        self._btn(right, "ارسال عنوان به Suite", self.cmd_send_task_to_suite)
        self._btn(right, "جزئیات وظیفه", self.cmd_details)
        self._btn(right, "ممیزی وظیفه", self.cmd_audit)
        self._btn(right, "خروجی فایل ممیزی…", self.cmd_export_audit)
        self._btn(right, "بروزرسانی فهرست", lambda: self.refresh_tasks(False))
        ttk.Label(right, text="فیلتر وضعیت", style="Panel.TLabel").pack(anchor="e", pady=(12, 2))
        ttk.Combobox(
            right,
            textvariable=self.filter_status,
            values=["همه", "در انتظار تأیید", "در صف اجرا", "تکمیل‌شده", "ناموفق"],
            state="readonly",
            width=26,
            justify="right",
        ).pack(anchor="e")
        self.filter_status.trace_add("write", lambda *_: self.refresh_tasks(silent=True))

        left = ttk.Frame(body)
        left.pack(side="left", fill="both", expand=True)
        cols = ("id", "status_fa", "level", "role_fa", "title")
        self.tree = ttk.Treeview(left, columns=cols, show="headings", height=12)
        for c, h, w in [
            ("id", "شناسه", 120),
            ("status_fa", "وضعیت", 120),
            ("level", "سطح", 55),
            ("role_fa", "نقش", 110),
            ("title", "عنوان", 340),
        ]:
            self.tree.heading(c, text=h, anchor="center")
            self.tree.column(c, width=w, anchor="e")
        self.tree.pack(fill="both", expand=True)
        self.tree.bind("<<TreeviewSelect>>", self._on_select)
        self.tree.bind("<Double-1>", lambda e: self.cmd_details())

        ttk.Label(left, text="گزارش رویدادها").pack(anchor="e", pady=(8, 2))
        self.log_box = scrolledtext.ScrolledText(
            left, height=9, wrap="word", bg=CARD, fg=FG, insertbackground=FG, font=self.font_ui, relief="solid", borderwidth=1
        )
        self.log_box.pack(fill="both", expand=True)
        self.log_box.tag_configure("rtl", justify="right")
        self.log_box.tag_configure("ok", foreground="#166534")
        self.log_box.tag_configure("err", foreground="#b91c1c")

    def _tab_modules(self):
        body = ttk.Frame(self.tab_mods)
        body.pack(fill="both", expand=True, padx=4, pady=4)
        right = ttk.Frame(body, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی ماژول", style="Panel.TLabel", font=self.font_title).pack(anchor="e", pady=(4, 10))
        self._btn(right, "بروزرسانی وضعیت فایل‌ها", self.refresh_modules, True)
        self._btn(right, "الگوی ماژول → Suite", self.cmd_module_template)
        self._btn(right, "ساخت وظیفه از ماژول", self.cmd_task_from_module)
        self._btn(right, "نمایش جزئیات ماژول", self.cmd_module_details)

        left = ttk.Frame(body)
        left.pack(side="left", fill="both", expand=True)
        ttk.Label(
            left,
            text="هم‌تراز با server\\data\\modules و ایجنت‌های orchestrator-core — فقط خواندن فایل داده",
            style="Muted.TLabel",
        ).pack(anchor="e")
        cols = ("title", "group", "agent", "data_file", "exists", "level")
        self.mod_tree = ttk.Treeview(left, columns=cols, show="headings", height=18)
        for c, h, w in [
            ("title", "ماژول", 130),
            ("group", "گروه", 90),
            ("agent", "ایجنت", 160),
            ("data_file", "فایل داده", 180),
            ("exists", "روی دیسک", 80),
            ("level", "سطح", 50),
        ]:
            self.mod_tree.heading(c, text=h, anchor="center")
            self.mod_tree.column(c, width=w, anchor="e")
        self.mod_tree.pack(fill="both", expand=True, pady=6)
        self.mod_tree.bind("<Double-1>", lambda e: self.cmd_module_template())

    def _tab_suite(self):
        outer = ttk.Frame(self.tab_suite)
        outer.pack(fill="both", expand=True, padx=6, pady=6)
        right = ttk.Frame(outer, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی Suite", style="Panel.TLabel", font=self.font_title).pack(anchor="e", pady=(4, 10))
        self._btn(right, "ورود و دریافت توکن", self.cmd_suite_login, True)
        self._btn(right, "سلامت سرور", self.cmd_suite_health)
        self._btn(right, "وضعیت ایجنت‌ها", self.cmd_suite_status)
        self._btn(right, "داشبورد ارکستراتور", self.cmd_suite_dashboard)
        self._btn(right, "ممیزی Suite API", self.cmd_suite_audit_api)
        self._btn(right, "فهرست هزینه‌ها", self.cmd_suite_expenses)
        self._btn(right, "ارسال درخواست متنی", self.cmd_suite_request_box)
        self._btn(right, "تأیید عملیات حساس", self.cmd_suite_confirm_yes)
        self._btn(right, "رد عملیات حساس", self.cmd_suite_confirm_no)
        self._btn(right, "ذخیره وضعیت پل", self.cmd_save_bridge_flag)

        left = ttk.Frame(outer)
        left.pack(side="left", fill="both", expand=True)
        form = ttk.LabelFrame(left, text=" ورود ")
        form.pack(fill="x", pady=6)

        def row(lbl, w):
            fr = ttk.Frame(form)
            fr.pack(fill="x", padx=10, pady=5)
            ttk.Label(fr, text=lbl, width=12).pack(side="right")
            w.pack(side="right", padx=6)

        self.ent_user = ttk.Entry(form, width=22, justify="right", font=self.font_ui)
        self.ent_user.insert(0, "admin")
        self.ent_pass = ttk.Entry(form, width=22, show="●", justify="right", font=self.font_ui)
        self.ent_pin = ttk.Entry(form, width=12, show="●", justify="right", font=self.font_ui)
        row("نام کاربری", self.ent_user)
        row("رمز عبور", self.ent_pass)
        row("پین", self.ent_pin)
        ttk.Checkbutton(left, text="فعال‌سازی موقت پل در حافظه", variable=self.bridge_temp).pack(anchor="e", pady=6)
        ttk.Label(left, text="متن درخواست فارسی").pack(anchor="e")
        self.suite_text = scrolledtext.ScrolledText(
            left, height=10, wrap="word", bg=CARD, fg=FG, insertbackground=FG, font=self.font_ui, relief="solid", borderwidth=1
        )
        self.suite_text.pack(fill="both", expand=True)

    def _tab_roles(self):
        outer = ttk.Frame(self.tab_roles)
        outer.pack(fill="both", expand=True, padx=6, pady=6)
        right = ttk.Frame(outer, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی نقش", style="Panel.TLabel", font=self.font_title).pack(anchor="e", pady=(4, 10))
        self._btn(right, "الگوی نقش → Suite", self.cmd_apply_role_template, True)
        self._btn(right, "ساخت وظیفه از نقش", self.cmd_task_from_role)

        left = ttk.Frame(outer)
        left.pack(side="left", fill="both", expand=True)
        cols = ("title", "id", "agent", "module", "level")
        self.roles_tree = ttk.Treeview(left, columns=cols, show="headings", height=16)
        for c, h, w in [
            ("title", "عنوان", 140),
            ("id", "کد", 100),
            ("agent", "ایجنت", 170),
            ("module", "ماژول", 100),
            ("level", "سطح", 50),
        ]:
            self.roles_tree.heading(c, text=h, anchor="center")
            self.roles_tree.column(c, width=w, anchor="e")
        self.roles_tree.pack(fill="both", expand=True)
        for rid, r in sorted(self.roles.items(), key=lambda x: x[1].get("title", "")):
            self.roles_tree.insert(
                "",
                "end",
                values=(r.get("title") or rid, rid, r.get("suite_agent") or "", r.get("module") or "", r.get("level") or ""),
            )
        self.roles_tree.bind("<Double-1>", lambda e: self.cmd_apply_role_template())

    def log(self, msg, kind="rtl"):
        self.log_box.insert("end", "[%s] %s\n" % (datetime.now().strftime("%H:%M:%S"), msg), ("rtl", kind))
        self.log_box.see("end")

    def _on_select(self, _e=None):
        sel = self.tree.selection()
        self.selected_task_id = self.tree.item(sel[0], "values")[0] if sel else None

    def _role_title(self, rid):
        if not rid:
            return "—"
        return (self.roles.get(rid) or {}).get("title") or rid

    def refresh_tasks(self, silent=False):
        for i in self.tree.get_children():
            self.tree.delete(i)
        want = self.filter_status.get()
        for t in self.runtime.engine.list_tasks():
            st_fa = STATUS_FA.get(t.get("status"), t.get("status"))
            if want != "همه" and st_fa != want:
                continue
            self.tree.insert(
                "",
                "end",
                values=(t.get("id"), st_fa, t.get("required_level"), self._role_title(t.get("role_id")), t.get("title") or ""),
            )
        tasks = self.runtime.engine.list_tasks()
        c = {}
        for t in tasks:
            c[t.get("status")] = c.get(t.get("status"), 0) + 1
        self.lbl_stats.configure(
            text="کل: %d | انتظار: %d | صف: %d | تکمیل: %d | ناموفق: %d | ماژول‌های کاتالوگ: %d"
            % (
                len(tasks),
                c.get("PENDING_APPROVAL", 0),
                c.get("QUEUED", 0),
                c.get("COMPLETED", 0),
                c.get("FAILED", 0),
                len(self.modules),
            )
        )
        if not silent:
            self.log("فهرست وظایف به‌روز شد.", "ok")

    def refresh_modules(self):
        self.modules = list_modules_with_status()
        for i in self.mod_tree.get_children():
            self.mod_tree.delete(i)
        for m in self.modules:
            fs = m.get("file_status") or {}
            ex = fs.get("exists")
            if ex is True:
                exs = "موجود"
            elif ex is False:
                exs = "نیست"
            else:
                exs = "—"
            self.mod_tree.insert(
                "",
                "end",
                values=(
                    m.get("title"),
                    m.get("group"),
                    m.get("agent_id"),
                    m.get("data_file") or "—",
                    exs,
                    m.get("level"),
                ),
                tags=(m.get("id"),),
            )
        self.log("وضعیت %d ماژول بررسی شد." % len(self.modules), "ok")

    def _selected_module(self):
        sel = self.mod_tree.selection()
        if not sel:
            return None
        tags = self.mod_tree.item(sel[0], "tags")
        mid = tags[0] if tags else None
        for m in self.modules:
            if m.get("id") == mid:
                return m
        # fallback by title
        title = self.mod_tree.item(sel[0], "values")[0]
        for m in self.modules:
            if m.get("title") == title:
                return m
        return None

    def cmd_module_template(self):
        m = self._selected_module()
        if not m:
            messagebox.showinfo("توجه", "یک ماژول را انتخاب کنید.")
            return
        tpls = m.get("templates") or []
        sample = tpls[0] if tpls else ("درخواست مربوط به ماژول «%s»" % m.get("title"))
        self.suite_text.delete("1.0", "end")
        self.suite_text.insert("end", sample)
        self.log("الگوی ماژول «%s» → کادر Suite (ایجنت: %s)" % (m.get("title"), m.get("agent_id")), "ok")

    def cmd_task_from_module(self):
        m = self._selected_module()
        if not m:
            messagebox.showinfo("توجه", "ماژول را انتخاب کنید.")
            return
        tpls = m.get("templates") or []
        title = tpls[0] if tpls else m.get("title")
        level = m.get("level") or "L0"
        if level == "L2":
            level = "L1"
        # map module id to role id when possible
        role = None
        for rid, r in self.roles.items():
            if r.get("module") == m.get("id") or r.get("suite_agent") == m.get("agent_id"):
                role = rid
                break
        try:
            tid = self.runtime.create_task(title, required_level=level if level in ("L0", "L1") else "L0", role_id=role)
            self.log("وظیفه از ماژول ساخته شد: " + tid, "ok")
            self.refresh_tasks(silent=True)
        except Exception as ex:
            messagebox.showerror("خطا", str(ex))

    def cmd_module_details(self):
        m = self._selected_module()
        if not m:
            return
        win = tk.Toplevel(self)
        win.title("جزئیات ماژول")
        win.geometry("520x400")
        win.configure(bg=BG)
        txt = scrolledtext.ScrolledText(win, wrap="word", bg=CARD, fg=FG, font=self.font_ui)
        txt.pack(fill="both", expand=True, padx=10, pady=10)
        txt.insert("end", json.dumps(m, ensure_ascii=False, indent=2))
        txt.configure(state="disabled")

    def cmd_create(self):
        win = tk.Toplevel(self)
        win.title("ثبت وظیفه")
        win.configure(bg=BG)
        win.geometry("520x320")
        win.transient(self)
        win.grab_set()
        title_var, role_var, level_var = tk.StringVar(), tk.StringVar(), tk.StringVar(value="L0")

        def row(lbl, w):
            fr = ttk.Frame(win)
            fr.pack(fill="x", padx=14, pady=8)
            ttk.Label(fr, text=lbl, width=14).pack(side="right")
            w.pack(side="right", fill="x", expand=True, padx=(0, 8))

        row("عنوان", ttk.Entry(win, textvariable=title_var, justify="right", font=self.font_ui))
        labels = [""] + ["%s (%s)" % (self.roles[k].get("title") or k, k) for k in sorted(self.roles.keys())]
        cb = ttk.Combobox(win, textvariable=role_var, values=labels, justify="right", font=self.font_ui)
        row("نقش", cb)
        row("سطح", ttk.Combobox(win, textvariable=level_var, values=["L0", "L1"], state="readonly", justify="right"))

        def parse_role():
            raw = role_var.get().strip()
            if not raw:
                return None
            if "(" in raw and raw.endswith(")"):
                return raw[raw.rfind("(") + 1 : -1]
            return raw

        def save():
            if not title_var.get().strip():
                messagebox.showwarning("توجه", "عنوان الزامی است.", parent=win)
                return
            try:
                tid = self.runtime.create_task(title_var.get().strip(), required_level=level_var.get() or "L0", role_id=parse_role())
                self.log("ثبت شد: " + tid, "ok")
                win.destroy()
                self.refresh_tasks(silent=True)
            except Exception as ex:
                messagebox.showerror("خطا", str(ex), parent=win)

        ttk.Button(win, text="ثبت", style="Accent.TButton", command=save).pack(pady=14)

    def cmd_approve(self):
        if not self.selected_task_id:
            messagebox.showinfo("توجه", "یک وظیفه را انتخاب کنید.")
            return
        who = simpledialog.askstring("تأیید", "بازبین:", initialvalue="مدیر", parent=self)
        if not who:
            return
        try:
            self.runtime.approve_task(self.selected_task_id, who.strip())
            self.log("تأیید شد: " + self.selected_task_id, "ok")
            self.refresh_tasks(silent=True)
        except Exception as ex:
            messagebox.showerror("خطا", str(ex))

    def cmd_handoff(self):
        if not self.selected_task_id:
            return
        path = write_handoff(self.runtime.get_task(self.selected_task_id), HANDOFF, self.roles)
        messagebox.showinfo("دستورکار", str(path))
        self.log("Handoff: " + str(path), "ok")

    def cmd_execute(self):
        def work():
            try:
                out = self.runtime.run_pending_tasks()
                self.after(
                    0,
                    lambda: (
                        self.log("شبیه‌سازی: %s" % out.get("completed") and len(out["completed"]), "ok"),
                        self.refresh_tasks(silent=True),
                    ),
                )
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("خطا", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_details(self):
        if not self.selected_task_id:
            return
        t = self.runtime.get_task(self.selected_task_id)
        win = tk.Toplevel(self)
        win.title("جزئیات")
        win.geometry("520x400")
        txt = scrolledtext.ScrolledText(win, wrap="word", bg=CARD, fg=FG, font=self.font_ui)
        txt.pack(fill="both", expand=True, padx=8, pady=8)
        txt.insert("end", json.dumps(t, ensure_ascii=False, indent=2))
        txt.configure(state="disabled")

    def cmd_audit(self):
        for ev in self.runtime.engine.audit_events(self.selected_task_id)[-40:]:
            self.log("%s | %s | %s" % (ev.get("id"), ev.get("event"), ev.get("details")))

    def cmd_export_audit(self):
        path = filedialog.asksaveasfilename(defaultextension=".json", initialfile="ممیزی.json")
        if not path:
            return
        Path(path).write_text(
            json.dumps(self.runtime.engine.audit_events(self.selected_task_id), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self.log("ذخیره ممیزی: " + path, "ok")

    def _bridge(self, force=False):
        settings = dict(self.runtime.settings)
        if force or self.bridge_temp.get():
            settings["network_enabled"] = True
            sb = dict(settings.get("suite_bridge") or {})
            sb["enabled"] = True
            settings["suite_bridge"] = sb
        return SuiteBridge(settings)

    def cmd_suite_login(self):
        def work():
            try:
                res = self._bridge(force=True).login(self.ent_user.get().strip(), self.ent_pass.get(), self.ent_pin.get())
                token = res.get("token") or res.get("accessToken") or ""
                if not token:
                    raise SuiteBridgeError("توکن دریافت نشد")

                def ok():
                    self.session_jwt = token
                    self.lbl_session.configure(text="ورود Suite: «%s»" % self.ent_user.get().strip())
                    self.ent_pass.delete(0, "end")
                    self.ent_pin.delete(0, "end")
                    self.log("ورود موفق", "ok")

                self.after(0, ok)
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("ورود", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_health(self):
        def work():
            try:
                h = self._bridge(force=True).health()
                self.after(0, lambda: self.log("سلامت: " + json.dumps(h, ensure_ascii=False)[:600], "ok"))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_status(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ابتدا وارد شوید.")
            return

        def work():
            try:
                st = self._bridge(force=True).status(self.session_jwt)
                self.after(0, lambda: self.log("وضعیت:\n" + json.dumps(st, ensure_ascii=False, indent=2)[:2800]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_dashboard(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ابتدا وارد شوید.")
            return

        def work():
            try:
                d = self._bridge(force=True).dashboard(self.session_jwt)
                self.after(0, lambda: self.log("داشبورد:\n" + json.dumps(d, ensure_ascii=False, indent=2)[:2800]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_audit_api(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ابتدا وارد شوید.")
            return

        def work():
            try:
                d = self._bridge(force=True).audit(self.session_jwt)
                self.after(0, lambda: self.log("ممیزی Suite:\n" + json.dumps(d, ensure_ascii=False, indent=2)[:2800]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_expenses(self):
        if not self.session_jwt:
            return

        def work():
            try:
                d = self._bridge(force=True).expenses(self.session_jwt)
                self.after(0, lambda: self.log("هزینه‌ها:\n" + json.dumps(d, ensure_ascii=False, indent=2)[:2800]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def _handle_suite_result(self, res):
        self.log("پاسخ:\n" + json.dumps(res, ensure_ascii=False, indent=2)[:2800])
        RESULTS.mkdir(exist_ok=True)
        (RESULTS / "last-suite-response.json").write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
        if isinstance(res, dict) and res.get("type") == "confirmation_required":
            self.pending_confirm_token = res.get("token")
            messagebox.showinfo("تأیید لازم", res.get("message") or "تأیید کنید")

    def cmd_suite_request_box(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "وارد شوید.")
            return
        text = self.suite_text.get("1.0", "end").strip()
        if not text:
            return

        def work():
            try:
                res = self._bridge(force=True).request_text(self.session_jwt, text)
                self.after(0, lambda: self._handle_suite_result(res))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_send_task_to_suite(self):
        if not self.selected_task_id:
            return
        t = self.runtime.get_task(self.selected_task_id)
        self.suite_text.delete("1.0", "end")
        self.suite_text.insert("end", (t or {}).get("title") or "")
        messagebox.showinfo("Suite", "عنوان به کادر درخواست منتقل شد.")

    def cmd_suite_confirm_yes(self):
        self._confirm(True)

    def cmd_suite_confirm_no(self):
        self._confirm(False)

    def _confirm(self, approved):
        if not self.session_jwt:
            return
        tok = self.pending_confirm_token or simpledialog.askstring("توکن", "token:", parent=self)
        if not tok:
            return

        def work():
            try:
                res = self._bridge(force=True).confirm(self.session_jwt, tok, approved=approved)
                self.after(0, lambda: (setattr(self, "pending_confirm_token", None), self._handle_suite_result(res)))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("تأیید", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_save_bridge_flag(self):
        data = json.loads(SETTINGS.read_text(encoding="utf-8"))
        on = bool(self.bridge_temp.get())
        data["network_enabled"] = on
        sb = data.get("suite_bridge") or {}
        sb["enabled"] = on
        data["suite_bridge"] = sb
        SETTINGS.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        self.runtime.settings = data
        self.log("پل در فایل: " + ("فعال" if on else "خاموش"), "ok")

    def _role_sel(self):
        sel = self.roles_tree.selection()
        if not sel:
            return None
        return self.roles_tree.item(sel[0], "values")[1]

    def cmd_apply_role_template(self):
        rid = self._role_sel()
        if not rid:
            return
        r = self.roles.get(rid) or {}
        tpls = r.get("templates") or []
        self.suite_text.delete("1.0", "end")
        self.suite_text.insert("end", tpls[0] if tpls else r.get("title") or rid)
        self.log("الگوی نقش «%s»" % (r.get("title") or rid), "ok")

    def cmd_task_from_role(self):
        rid = self._role_sel()
        if not rid:
            return
        r = self.roles.get(rid) or {}
        tpls = r.get("templates") or []
        level = r.get("level") or "L0"
        if level == "L2":
            level = "L1"
        tid = self.runtime.create_task(tpls[0] if tpls else r.get("title"), required_level=level if level in ("L0", "L1") else "L0", role_id=rid)
        self.log("وظیفه از نقش: " + tid, "ok")
        self.refresh_tasks(silent=True)


def main():
    AgencyGUI().mainloop()


if __name__ == "__main__":
    main()
