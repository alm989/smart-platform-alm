#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""مرکز کنترل ایجنت‌ها FINAL 3.4 — جریان کامل ماژول→Suite→وظیفه"""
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
from agency_core.module_catalog import list_modules_with_status, load_roles_catalog, catalog_summary
from agency_core.workflow import full_module_pipeline, create_task_from_module

DATA = ROOT / "data"
SETTINGS = DATA / "settings.json"
DB = DATA / "agency.sqlite3"
HANDOFF = ROOT / "handoff"
RESULTS = ROOT / "results"

BG, CARD, PANEL, FG, FG_MUTED, ACCENT = "#f4f6f8", "#ffffff", "#eef2f7", "#0f172a", "#334155", "#0b5cab"
BTN_BG, BTN_FG = "#0b5cab", "#ffffff"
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
        self.title("مرکز کنترل ایجنت‌ها — نسخه ۳٫۴ (جریان ۱–۴)")
        self.geometry("1240x800")
        self.minsize(1000, 660)
        self.configure(bg=BG)
        ui = {}
        if SETTINGS.exists():
            try:
                ui = json.loads(SETTINGS.read_text(encoding="utf-8")).get("ui") or {}
            except Exception:
                pass
        self.font_family = ui.get("font_family") or "Tahoma"
        self.font_size = int(ui.get("font_size") or 11)
        self.font_ui = (self.font_family, self.font_size)
        self.font_title = (self.font_family, self.font_size + 4, "bold")
        self.font_btn = (self.font_family, self.font_size, "bold")
        self.font_small = (self.font_family, max(9, self.font_size - 1))
        for p in (DATA, HANDOFF, RESULTS):
            p.mkdir(parents=True, exist_ok=True)
        if not SETTINGS.exists():
            messagebox.showerror("خطا", "settings.json نیست")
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
        self.after(400, self.cmd_suite_health_quiet)

    def _style(self):
        s = ttk.Style(self)
        try:
            s.theme_use("clam")
        except Exception:
            pass
        s.configure(".", background=BG, foreground=FG, fieldbackground=CARD, font=self.font_ui)
        s.configure("TFrame", background=BG)
        s.configure("Panel.TFrame", background=PANEL)
        s.configure("TLabel", background=BG, foreground=FG, font=self.font_ui)
        s.configure("Title.TLabel", background=BG, foreground=ACCENT, font=self.font_title)
        s.configure("Muted.TLabel", background=BG, foreground=FG_MUTED, font=self.font_small)
        s.configure("Panel.TLabel", background=PANEL, foreground=FG, font=self.font_ui)
        s.configure("Stat.TLabel", background=CARD, foreground=FG, font=self.font_ui, padding=8)
        s.configure("TButton", font=self.font_btn, padding=(10, 8))
        s.configure("Accent.TButton", font=self.font_btn, padding=(10, 8), background=BTN_BG, foreground=BTN_FG)
        s.map("Accent.TButton", background=[("active", "#094a8f")])
        s.configure("TNotebook.Tab", font=self.font_btn, padding=[12, 8])
        s.configure("Treeview", background=CARD, foreground=FG, fieldbackground=CARD, rowheight=30, font=self.font_ui)
        s.configure("Treeview.Heading", font=self.font_btn, background=PANEL, foreground=FG)
        s.map("Treeview", background=[("selected", "#dbeafe")], foreground=[("selected", FG)])

    def _menu(self):
        mb = tk.Menu(self, tearoff=0, font=self.font_ui, bg=CARD, fg=FG)
        m1 = tk.Menu(mb, tearoff=0, font=self.font_ui)
        m1.add_command(label="بروزرسانی وظایف", command=lambda: self.refresh_tasks(False))
        m1.add_command(label="بروزرسانی ماژول‌ها", command=self.refresh_modules)
        m1.add_command(label="خروجی ممیزی…", command=self.cmd_export_audit)
        m1.add_separator()
        m1.add_command(label="خروج", command=self.destroy)
        mb.add_cascade(label="پرونده", menu=m1)
        m2 = tk.Menu(mb, tearoff=0, font=self.font_ui)
        m2.add_command(label="ثبت وظیفه", command=self.cmd_create)
        m2.add_command(label="تأیید", command=self.cmd_approve)
        m2.add_command(label="جریان کامل ماژول ۱–۴", command=self.cmd_full_pipeline)
        mb.add_cascade(label="وظایف", menu=m2)
        m3 = tk.Menu(mb, tearoff=0, font=self.font_ui)
        m3.add_command(label="سلامت Suite", command=self.cmd_suite_health)
        m3.add_command(label="داشبورد", command=self.cmd_suite_dashboard)
        mb.add_cascade(label="سامانه Suite", menu=m3)
        self.config(menu=mb)

    def _btn(self, parent, text, cmd, accent=False):
        b = ttk.Button(parent, text=text, command=cmd, style="Accent.TButton" if accent else "TButton", width=30)
        b.pack(pady=4, anchor="e", fill="x")
        return b

    def _layout(self):
        top = ttk.Frame(self)
        top.pack(fill="x", padx=14, pady=(12, 4))
        ttk.Label(top, text="مرکز کنترل ایجنت‌ها", style="Title.TLabel").pack(side="right")
        self.lbl_session = ttk.Label(top, text="ورود Suite: خارج", style="Muted.TLabel")
        self.lbl_session.pack(side="left")
        ttk.Label(top, text="نسخه " + str(self.runtime.settings.get("version", "")), style="Muted.TLabel").pack(side="left", padx=12)
        sf = ttk.Frame(self)
        sf.pack(fill="x", padx=14, pady=4)
        self.lbl_stats = ttk.Label(sf, text="", style="Stat.TLabel")
        self.lbl_stats.pack(fill="x")
        nb = ttk.Notebook(self)
        nb.pack(fill="both", expand=True, padx=14, pady=6)
        self.tab_tasks, self.tab_mods, self.tab_suite, self.tab_roles = ttk.Frame(nb), ttk.Frame(nb), ttk.Frame(nb), ttk.Frame(nb)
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
        ttk.Label(foot, text="① ماژول‌ها  ② الگو  ③ Suite  ④ وظیفه/handoff  |  منو سمت راست", style="Muted.TLabel").pack(side="right")

    def _tab_tasks(self):
        body = ttk.Frame(self.tab_tasks)
        body.pack(fill="both", expand=True, padx=4, pady=4)
        right = ttk.Frame(body, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی عملیات", style="Panel.TLabel", font=self.font_title).pack(anchor="e", pady=(4, 10))
        for t, c, a in [
            ("ثبت وظیفه جدید", self.cmd_create, True),
            ("تأیید وظیفه انتخاب‌شده", self.cmd_approve, False),
            ("ساخت دستورکار", self.cmd_handoff, False),
            ("اجرای شبیه‌سازی صف", self.cmd_execute, False),
            ("ارسال عنوان به Suite", self.cmd_send_task_to_suite, False),
            ("جزئیات وظیفه", self.cmd_details, False),
            ("ممیزی وظیفه", self.cmd_audit, False),
            ("خروجی فایل ممیزی…", self.cmd_export_audit, False),
            ("بروزرسانی فهرست", lambda: self.refresh_tasks(False), False),
        ]:
            self._btn(right, t, c, a)
        ttk.Label(right, text="فیلتر وضعیت", style="Panel.TLabel").pack(anchor="e", pady=(12, 2))
        ttk.Combobox(right, textvariable=self.filter_status, values=["همه", "در انتظار تأیید", "در صف اجرا", "تکمیل‌شده", "ناموفق"], state="readonly", width=28, justify="right").pack(anchor="e")
        self.filter_status.trace_add("write", lambda *_: self.refresh_tasks(silent=True))
        left = ttk.Frame(body)
        left.pack(side="left", fill="both", expand=True)
        self.tree = ttk.Treeview(left, columns=("id", "status_fa", "level", "role_fa", "title"), show="headings", height=12)
        for c, h, w in [("id", "شناسه", 120), ("status_fa", "وضعیت", 120), ("level", "سطح", 55), ("role_fa", "نقش", 110), ("title", "عنوان", 340)]:
            self.tree.heading(c, text=h, anchor="center")
            self.tree.column(c, width=w, anchor="e")
        self.tree.pack(fill="both", expand=True)
        self.tree.bind("<<TreeviewSelect>>", self._on_select)
        self.tree.bind("<Double-1>", lambda e: self.cmd_details())
        ttk.Label(left, text="گزارش رویدادها").pack(anchor="e", pady=(8, 2))
        self.log_box = scrolledtext.ScrolledText(left, height=9, wrap="word", bg=CARD, fg=FG, insertbackground=FG, font=self.font_ui, relief="solid", borderwidth=1)
        self.log_box.pack(fill="both", expand=True)
        self.log_box.tag_configure("rtl", justify="right")
        self.log_box.tag_configure("ok", foreground="#166534")
        self.log_box.tag_configure("err", foreground="#b91c1c")

    def _tab_modules(self):
        body = ttk.Frame(self.tab_mods)
        body.pack(fill="both", expand=True, padx=4, pady=4)
        right = ttk.Frame(body, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی ماژول (۱–۴)", style="Panel.TLabel", font=self.font_title).pack(anchor="e", pady=(4, 8))
        self._btn(right, "① بروزرسانی وضعیت فایل‌ها", self.refresh_modules, True)
        self._btn(right, "② انتخاب الگو → Suite", self.cmd_module_template)
        self._btn(right, "② همه الگوهای ماژول…", self.cmd_pick_template)
        self._btn(right, "④ ساخت وظیفه از ماژول", self.cmd_task_from_module)
        self._btn(right, "①→④ جریان کامل", self.cmd_full_pipeline, True)
        self._btn(right, "جزئیات ماژول + meta", self.cmd_module_details)
        left = ttk.Frame(body)
        left.pack(side="left", fill="both", expand=True)
        ttk.Label(left, text="پیشنهاد ۱: اسکن server\\data\\modules  |  دوبارکلیک = الگو", style="Muted.TLabel").pack(anchor="e")
        self.mod_tree = ttk.Treeview(left, columns=("title", "group", "agent", "data_file", "exists", "level"), show="headings", height=18)
        for c, h, w in [("title", "ماژول", 130), ("group", "گروه", 90), ("agent", "ایجنت", 160), ("data_file", "فایل داده", 180), ("exists", "روی دیسک", 80), ("level", "سطح", 50)]:
            self.mod_tree.heading(c, text=h, anchor="center")
            self.mod_tree.column(c, width=w, anchor="e")
        self.mod_tree.pack(fill="both", expand=True, pady=6)
        self.mod_tree.bind("<Double-1>", lambda e: self.cmd_module_template())

    def _tab_suite(self):
        outer = ttk.Frame(self.tab_suite)
        outer.pack(fill="both", expand=True, padx=6, pady=6)
        right = ttk.Frame(outer, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی Suite (۳)", style="Panel.TLabel", font=self.font_title).pack(anchor="e", pady=(4, 8))
        for t, c, a in [
            ("ورود و دریافت توکن", self.cmd_suite_login, True),
            ("سلامت سرور", self.cmd_suite_health, False),
            ("وضعیت ایجنت‌ها", self.cmd_suite_status, False),
            ("داشبورد ارکستراتور", self.cmd_suite_dashboard, False),
            ("ممیزی Suite API", self.cmd_suite_audit_api, False),
            ("فهرست هزینه‌ها", self.cmd_suite_expenses, False),
            ("③ ارسال درخواست متنی", self.cmd_suite_request_box, True),
            ("تأیید عملیات حساس", self.cmd_suite_confirm_yes, False),
            ("رد عملیات حساس", self.cmd_suite_confirm_no, False),
            ("ذخیره وضعیت پل", self.cmd_save_bridge_flag, False),
        ]:
            self._btn(right, t, c, a)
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
        ttk.Label(left, text="متن درخواست فارسی (پس از الگوی ماژول)").pack(anchor="e")
        self.suite_text = scrolledtext.ScrolledText(left, height=10, wrap="word", bg=CARD, fg=FG, insertbackground=FG, font=self.font_ui, relief="solid", borderwidth=1)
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
        self.roles_tree = ttk.Treeview(left, columns=("title", "id", "agent", "module", "level"), show="headings", height=16)
        for c, h, w in [("title", "عنوان", 140), ("id", "کد", 100), ("agent", "ایجنت", 170), ("module", "ماژول", 100), ("level", "سطح", 50)]:
            self.roles_tree.heading(c, text=h, anchor="center")
            self.roles_tree.column(c, width=w, anchor="e")
        self.roles_tree.pack(fill="both", expand=True)
        for rid, r in sorted(self.roles.items(), key=lambda x: x[1].get("title", "")):
            self.roles_tree.insert("", "end", values=(r.get("title") or rid, rid, r.get("suite_agent") or "", r.get("module") or "", r.get("level") or ""))
        self.roles_tree.bind("<Double-1>", lambda e: self.cmd_apply_role_template())

    def log(self, msg, kind="rtl"):
        self.log_box.insert("end", "[%s] %s\n" % (datetime.now().strftime("%H:%M:%S"), msg), ("rtl", kind))
        self.log_box.see("end")

    def _on_select(self, _e=None):
        sel = self.tree.selection()
        self.selected_task_id = self.tree.item(sel[0], "values")[0] if sel else None

    def _role_title(self, rid):
        return (self.roles.get(rid) or {}).get("title") or rid if rid else "—"

    def refresh_tasks(self, silent=False):
        for i in self.tree.get_children():
            self.tree.delete(i)
        want = self.filter_status.get()
        for t in self.runtime.engine.list_tasks():
            st_fa = STATUS_FA.get(t.get("status"), t.get("status"))
            if want != "همه" and st_fa != want:
                continue
            self.tree.insert("", "end", values=(t.get("id"), st_fa, t.get("required_level"), self._role_title(t.get("role_id")), t.get("title") or ""))
        tasks = self.runtime.engine.list_tasks()
        c = {}
        for t in tasks:
            c[t.get("status")] = c.get(t.get("status"), 0) + 1
        sm = catalog_summary()
        self.lbl_stats.configure(
            text="وظایف: %d | انتظار: %d | صف: %d | تکمیل: %d | ماژول‌ها: %d (موجود %d / غایب %d) | مسیر داده: %s"
            % (len(tasks), c.get("PENDING_APPROVAL", 0), c.get("QUEUED", 0), c.get("COMPLETED", 0), sm["total"], sm["present"], sm["missing"], sm.get("data_dir") or "—")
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
            exs = "موجود" if ex is True else ("نیست" if ex is False else "—")
            self.mod_tree.insert("", "end", values=(m.get("title"), m.get("group"), m.get("agent_id"), m.get("data_file") or "—", exs, m.get("level")), tags=(m.get("id"),))
        sm = catalog_summary()
        self.log("① اسکن ماژول: کل=%d موجود=%d غایب=%d" % (sm["total"], sm["present"], sm["missing"]), "ok")
        self.refresh_tasks(silent=True)

    def _selected_module(self):
        sel = self.mod_tree.selection()
        if not sel:
            return None
        tags = self.mod_tree.item(sel[0], "tags")
        mid = tags[0] if tags else None
        for m in self.modules:
            if m.get("id") == mid:
                return m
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
        sample = tpls[0] if tpls else ("درخواست مربوط به «%s»" % m.get("title"))
        self.suite_text.delete("1.0", "end")
        self.suite_text.insert("end", sample)
        self.log("② الگو «%s» → Suite | ایجنت: %s" % (m.get("title"), m.get("agent_id")), "ok")

    def cmd_pick_template(self):
        m = self._selected_module()
        if not m:
            messagebox.showinfo("توجه", "ماژول را انتخاب کنید.")
            return
        tpls = m.get("templates") or []
        if not tpls:
            self.cmd_module_template()
            return
        win = tk.Toplevel(self)
        win.title("انتخاب الگو — " + str(m.get("title")))
        win.geometry("520x300")
        win.configure(bg=BG)
        lb = tk.Listbox(win, font=self.font_ui, justify="right")
        lb.pack(fill="both", expand=True, padx=10, pady=10)
        for t in tpls:
            lb.insert("end", t)
        lb.selection_set(0)

        def apply():
            idx = lb.curselection()
            text = tpls[idx[0]] if idx else tpls[0]
            self.suite_text.delete("1.0", "end")
            self.suite_text.insert("end", text)
            self.log("② الگوی انتخابی: " + text[:80], "ok")
            win.destroy()

        ttk.Button(win, text="اعمال در Suite", style="Accent.TButton", command=apply).pack(pady=8)

    def cmd_task_from_module(self):
        m = self._selected_module()
        if not m:
            messagebox.showinfo("توجه", "ماژول را انتخاب کنید.")
            return
        try:
            r = create_task_from_module(self.runtime, m, auto_approve=False)
            self.log("④ وظیفه ساخته شد: %s — %s" % (r["task_id"], r["title"]), "ok")
            self.refresh_tasks(silent=True)
        except Exception as ex:
            messagebox.showerror("خطا", str(ex))

    def cmd_full_pipeline(self):
        m = self._selected_module()
        if not m:
            messagebox.showinfo("توجه", "ابتدا یک ماژول را انتخاب کنید.")
            return
        auto = bool((self.runtime.settings.get("ui") or {}).get("auto_approve_on_pipeline"))
        if not auto:
            auto = messagebox.askyesno("تأیید در جریان", "آیا وظیفه بلافاصله تأیید شود و به صف برود؟\n(خیر = فقط ثبت با وضعیت در انتظار تأیید)")
        try:
            out = full_module_pipeline(self.runtime, m, HANDOFF, template_index=0, auto_approve=auto)
            title = out["step_task"]["title"]
            self.suite_text.delete("1.0", "end")
            self.suite_text.insert("end", title)
            self.log("جریان ۱–۴: ماژول=%s وظیفه=%s تأیید=%s handoff=%s" % (m.get("id"), out["step_task"]["task_id"], out["step_task"]["approved"], out["step_task"].get("handoff")), "ok")
            self.refresh_tasks(silent=True)
            messagebox.showinfo(
                "جریان کامل",
                "وظیفه: %s\nتأیید: %s\nHandoff: %s\n\nمتن برای Suite در کادر قرار گرفت.\nزبانه Suite → ورود → ارسال."
                % (out["step_task"]["task_id"], "بله" if out["step_task"]["approved"] else "خیر", out["step_task"].get("handoff") or "—"),
            )
        except Exception as ex:
            messagebox.showerror("خطا", str(ex))

    def cmd_module_details(self):
        m = self._selected_module()
        if not m:
            return
        win = tk.Toplevel(self)
        win.title("جزئیات ماژول")
        win.geometry("560x440")
        win.configure(bg=BG)
        txt = scrolledtext.ScrolledText(win, wrap="word", bg=CARD, fg=FG, font=self.font_ui)
        txt.pack(fill="both", expand=True, padx=10, pady=10)
        txt.insert("end", json.dumps(m, ensure_ascii=False, indent=2))
        txt.configure(state="disabled")

    def cmd_create(self):
        win = tk.Toplevel(self)
        win.title("ثبت وظیفه")
        win.configure(bg=BG)
        win.geometry("520x300")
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
        row("نقش", ttk.Combobox(win, textvariable=role_var, values=labels, justify="right", font=self.font_ui))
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
            tid = self.runtime.create_task(title_var.get().strip(), required_level=level_var.get() or "L0", role_id=parse_role())
            self.log("ثبت شد: " + tid, "ok")
            win.destroy()
            self.refresh_tasks(silent=True)

        ttk.Button(win, text="ثبت", style="Accent.TButton", command=save).pack(pady=14)

    def cmd_approve(self):
        if not self.selected_task_id:
            messagebox.showinfo("توجه", "وظیفه را انتخاب کنید.")
            return
        who = simpledialog.askstring("تأیید", "بازبین:", initialvalue="مدیر", parent=self)
        if not who:
            return
        self.runtime.approve_task(self.selected_task_id, who.strip())
        self.log("تأیید شد: " + self.selected_task_id, "ok")
        self.refresh_tasks(silent=True)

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
                n = len(out.get("completed") or [])
                self.after(0, lambda: (self.log("شبیه‌سازی: %d" % n, "ok"), self.refresh_tasks(silent=True)))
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
        Path(path).write_text(json.dumps(self.runtime.engine.audit_events(self.selected_task_id), ensure_ascii=False, indent=2), encoding="utf-8")
        self.log("ذخیره: " + path, "ok")

    def _bridge(self, force=False):
        settings = dict(self.runtime.settings)
        if force or self.bridge_temp.get():
            settings["network_enabled"] = True
            sb = dict(settings.get("suite_bridge") or {})
            sb["enabled"] = True
            settings["suite_bridge"] = sb
        return SuiteBridge(settings)

    def cmd_suite_health_quiet(self):
        def work():
            try:
                h = self._bridge(force=True).health()
                self.after(0, lambda: self.log("③ سلامت اولیه Suite: OK " + str(h)[:200], "ok"))
            except Exception as ex:
                self.after(0, lambda: self.log("③ Suite در دسترس نیست (اختیاری): " + str(ex), "err"))

        threading.Thread(target=work, daemon=True).start()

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
                    self.log("③ ورود موفق", "ok")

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
            messagebox.showinfo("توجه", "وارد شوید.")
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
            return

        def work():
            try:
                d = self._bridge(force=True).audit(self.session_jwt)
                self.after(0, lambda: self.log("ممیزی:\n" + json.dumps(d, ensure_ascii=False, indent=2)[:2800]))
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
            messagebox.showwarning("توجه", "متن خالی است — از الگوی ماژول استفاده کنید.")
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
        messagebox.showinfo("Suite", "عنوان منتقل شد.")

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
        self.log("پل: " + ("فعال" if on else "خاموش"), "ok")

    def _role_sel(self):
        sel = self.roles_tree.selection()
        return self.roles_tree.item(sel[0], "values")[1] if sel else None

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
