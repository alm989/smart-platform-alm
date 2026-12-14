#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""مرکز کنترل ایجنت‌ها FINAL 3.2 — رابط ویندوز فارسی، راست‌چین، خوانا"""
from __future__ import annotations

import json
import sys
import threading
import tkinter as tk
from tkinter import ttk, messagebox, simpledialog, scrolledtext, filedialog, font as tkfont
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

# کنتراست بالا — پس‌زمینه روشن، متن تیره (خوانایی بهتر در ویندوز)
BG = "#f4f6f8"
CARD = "#ffffff"
PANEL = "#eef2f7"
FG = "#0f172a"
FG_MUTED = "#334155"
ACCENT = "#0b5cab"
BORDER = "#cbd5e1"
OK_BG = "#dcfce7"
WARN_BG = "#fef3c7"
ERR_BG = "#fee2e2"
BTN_BG = "#0b5cab"
BTN_FG = "#ffffff"

STATUS_FA = {
    "PENDING_APPROVAL": "در انتظار تأیید",
    "QUEUED": "در صف اجرا",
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
        self.title("مرکز کنترل ایجنت‌ها — نسخه ۳٫۲")
        self.geometry("1180x760")
        self.minsize(960, 620)
        self.configure(bg=BG)

        ui = {}
        if SETTINGS.exists():
            try:
                ui = (json.loads(SETTINGS.read_text(encoding="utf-8")).get("ui") or {})
            except Exception:
                ui = {}
        self.font_family = ui.get("font_family") or "Tahoma"
        self.font_size = int(ui.get("font_size") or 11)
        self.font_ui = (self.font_family, self.font_size)
        self.font_title = (self.font_family, self.font_size + 4, "bold")
        self.font_btn = (self.font_family, self.font_size, "bold")
        self.font_small = (self.font_family, max(9, self.font_size - 1))

        try:
            self.option_add("*Font", self.font_family + " %d" % self.font_size)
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
        self.bridge_temp = tk.BooleanVar(value=False)

        self._build_style()
        self._build_menu()
        self._build_layout()
        self.refresh_tasks(silent=True)
        self._update_stats()
        if self.runtime.recovered_task_ids:
            self.log(
                "بازیابی: این وظایف دوباره به تأیید نیاز دارند: "
                + "، ".join(self.runtime.recovered_task_ids)
            )

    def _build_style(self):
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except Exception:
            pass
        style.configure(".", background=BG, foreground=FG, fieldbackground=CARD, font=self.font_ui)
        style.configure("TFrame", background=BG)
        style.configure("Card.TFrame", background=CARD)
        style.configure("Panel.TFrame", background=PANEL)
        style.configure("TLabel", background=BG, foreground=FG, font=self.font_ui)
        style.configure("Title.TLabel", background=BG, foreground=ACCENT, font=self.font_title)
        style.configure("Muted.TLabel", background=BG, foreground=FG_MUTED, font=self.font_small)
        style.configure("Panel.TLabel", background=PANEL, foreground=FG, font=self.font_ui)
        style.configure("Stat.TLabel", background=CARD, foreground=FG, font=self.font_ui, padding=8)
        style.configure("TButton", font=self.font_btn, padding=(10, 8))
        style.configure(
            "Accent.TButton",
            font=self.font_btn,
            padding=(10, 8),
            background=BTN_BG,
            foreground=BTN_FG,
        )
        style.map(
            "Accent.TButton",
            background=[("active", "#094a8f"), ("pressed", "#083b73")],
            foreground=[("disabled", "#94a3b8")],
        )
        style.configure("TNotebook", background=BG, borderwidth=0)
        style.configure("TNotebook.Tab", font=self.font_btn, padding=[14, 8], background=PANEL)
        style.map("TNotebook.Tab", background=[("selected", CARD)])
        style.configure(
            "Treeview",
            background=CARD,
            foreground=FG,
            fieldbackground=CARD,
            rowheight=30,
            font=self.font_ui,
            borderwidth=1,
        )
        style.configure(
            "Treeview.Heading",
            font=self.font_btn,
            background=PANEL,
            foreground=FG,
            relief="flat",
        )
        style.map("Treeview", background=[("selected", "#dbeafe")], foreground=[("selected", FG)])
        style.configure("TEntry", fieldbackground=CARD, foreground=FG)
        style.configure("TCombobox", fieldbackground=CARD, foreground=FG)
        style.configure("TLabelframe", background=BG, foreground=FG)
        style.configure("TLabelframe.Label", background=BG, foreground=ACCENT, font=self.font_btn)

    def _build_menu(self):
        """نوار منوی فارسی (ویندوز منو را بالا می‌چیند؛ آیتم‌ها همگی فارسی‌اند)."""
        menubar = tk.Menu(self, tearoff=0, font=self.font_ui, bg=CARD, fg=FG)
        m_file = tk.Menu(menubar, tearoff=0, font=self.font_ui, bg=CARD, fg=FG)
        m_file.add_command(label="بروزرسانی لیست وظایف", command=lambda: self.refresh_tasks(False))
        m_file.add_command(label="خروجی گزارش ممیزی…", command=self.cmd_export_audit)
        m_file.add_separator()
        m_file.add_command(label="خروج", command=self.destroy)
        menubar.add_cascade(label="پرونده", menu=m_file)

        m_task = tk.Menu(menubar, tearoff=0, font=self.font_ui, bg=CARD, fg=FG)
        m_task.add_command(label="ثبت وظیفه جدید", command=self.cmd_create)
        m_task.add_command(label="تأیید وظیفه انتخاب‌شده", command=self.cmd_approve)
        m_task.add_command(label="ساخت دستورکار", command=self.cmd_handoff)
        m_task.add_command(label="اجرای شبیه‌سازی صف", command=self.cmd_execute)
        m_task.add_command(label="جزئیات وظیفه", command=self.cmd_details)
        menubar.add_cascade(label="وظایف", menu=m_task)

        m_suite = tk.Menu(menubar, tearoff=0, font=self.font_ui, bg=CARD, fg=FG)
        m_suite.add_command(label="سلامت سرور Suite", command=self.cmd_suite_health)
        m_suite.add_command(label="وضعیت ایجنت‌ها", command=self.cmd_suite_status)
        m_suite.add_command(label="ارسال عنوان وظیفه به Suite", command=self.cmd_send_task_to_suite)
        menubar.add_cascade(label="سامانه Suite", menu=m_suite)

        m_help = tk.Menu(menubar, tearoff=0, font=self.font_ui, bg=CARD, fg=FG)
        m_help.add_command(label="درباره نرم‌افزار", command=self.cmd_about)
        menubar.add_cascade(label="راهنما", menu=m_help)

        self.config(menu=menubar)

    def _build_layout(self):
        # هدر
        top = ttk.Frame(self)
        top.pack(fill="x", padx=14, pady=(12, 6))
        ttk.Label(top, text="مرکز کنترل ایجنت‌ها", style="Title.TLabel").pack(side="right")
        self.lbl_session = ttk.Label(top, text="وضعیت ورود Suite: خارج از نشست", style="Muted.TLabel")
        self.lbl_session.pack(side="left")
        ver = self.runtime.settings.get("version", "")
        ttk.Label(top, text="نسخه " + str(ver), style="Muted.TLabel").pack(side="left", padx=16)

        # آمار
        stats_fr = ttk.Frame(self, style="Card.TFrame")
        stats_fr.pack(fill="x", padx=14, pady=4)
        self.lbl_stats = ttk.Label(stats_fr, text="", style="Stat.TLabel")
        self.lbl_stats.pack(fill="x")

        nb = ttk.Notebook(self)
        nb.pack(fill="both", expand=True, padx=14, pady=8)
        self.tab_tasks = ttk.Frame(nb)
        self.tab_suite = ttk.Frame(nb)
        self.tab_roles = ttk.Frame(nb)
        nb.add(self.tab_tasks, text="  صف وظایف  ")
        nb.add(self.tab_suite, text="  اتصال به Suite  ")
        nb.add(self.tab_roles, text="  نقش‌ها و الگوها  ")

        self._build_tasks_tab()
        self._build_suite_tab()
        self._build_roles_tab()

        foot = ttk.Frame(self)
        foot.pack(fill="x", padx=14, pady=(0, 10))
        ttk.Label(
            foot,
            text="منوی عملیات سمت راست است  |  Suite فقط روی localhost  |  رمز ذخیره نمی‌شود",
            style="Muted.TLabel",
        ).pack(side="right")

    def _make_action_button(self, parent, text, command, accent=False):
        style = "Accent.TButton" if accent else "TButton"
        b = ttk.Button(parent, text=text, command=command, style=style, width=28)
        b.pack(pady=4, anchor="e", fill="x")
        return b

    def _build_tasks_tab(self):
        body = ttk.Frame(self.tab_tasks)
        body.pack(fill="both", expand=True, padx=4, pady=4)

        # ——— پنل عملیات سمت راست ———
        right = ttk.Frame(body, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)

        ttk.Label(right, text="منوی عملیات", style="Panel.TLabel", font=self.font_title).pack(
            anchor="e", pady=(4, 10)
        )

        self._make_action_button(right, "ثبت وظیفه جدید", self.cmd_create, accent=True)
        self._make_action_button(right, "تأیید وظیفه انتخاب‌شده", self.cmd_approve)
        self._make_action_button(right, "ساخت دستورکار (Handoff)", self.cmd_handoff)
        self._make_action_button(right, "اجرای شبیه‌سازی صف", self.cmd_execute)
        self._make_action_button(right, "ارسال عنوان به Suite", self.cmd_send_task_to_suite)
        self._make_action_button(right, "نمایش جزئیات", self.cmd_details)
        self._make_action_button(right, "نمایش ممیزی وظیفه", self.cmd_audit)
        self._make_action_button(right, "خروجی فایل ممیزی…", self.cmd_export_audit)
        self._make_action_button(right, "بروزرسانی فهرست", lambda: self.refresh_tasks(False))

        ttk.Separator(right, orient="horizontal").pack(fill="x", pady=10)
        ttk.Label(right, text="فیلتر وضعیت", style="Panel.TLabel").pack(anchor="e")
        filt = ttk.Combobox(
            right,
            textvariable=self.filter_status,
            values=["همه", "در انتظار تأیید", "در صف اجرا", "تکمیل‌شده", "ناموفق"],
            state="readonly",
            width=26,
            justify="right",
            font=self.font_ui,
        )
        filt.pack(anchor="e", pady=4)
        filt.bind("<<ComboboxSelected>>", lambda e: self.refresh_tasks(silent=True))

        # ——— جدول و گزارش سمت چپ ———
        left = ttk.Frame(body)
        left.pack(side="left", fill="both", expand=True)

        cols = ("id", "status_fa", "level", "role_fa", "title")
        self.tree = ttk.Treeview(left, columns=cols, show="headings", height=13)
        heads = {
            "id": "شناسه",
            "status_fa": "وضعیت",
            "level": "سطح",
            "role_fa": "نقش",
            "title": "عنوان وظیفه",
        }
        widths = {"id": 120, "status_fa": 120, "level": 55, "role_fa": 110, "title": 340}
        for c in cols:
            self.tree.heading(c, text=heads[c], anchor="center")
            self.tree.column(c, width=widths[c], anchor="e")
        vsb = ttk.Scrollbar(left, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=vsb.set)
        self.tree.pack(side="right", fill="both", expand=True)
        vsb.pack(side="left", fill="y")
        self.tree.bind("<<TreeviewSelect>>", self._on_select)
        self.tree.bind("<Double-1>", lambda e: self.cmd_details())

        ttk.Label(left, text="گزارش رویدادها (فارسی)").pack(anchor="e", pady=(10, 2))
        self.log_box = scrolledtext.ScrolledText(
            left,
            height=9,
            wrap="word",
            bg=CARD,
            fg=FG,
            insertbackground=FG,
            font=self.font_ui,
            relief="solid",
            borderwidth=1,
        )
        self.log_box.pack(fill="both", expand=True)
        try:
            self.log_box.tag_configure("rtl", justify="right")
            self.log_box.tag_configure("ok", foreground="#166534")
            self.log_box.tag_configure("err", foreground="#b91c1c")
        except Exception:
            pass

    def _build_suite_tab(self):
        outer = ttk.Frame(self.tab_suite)
        outer.pack(fill="both", expand=True, padx=6, pady=6)

        # منوی Suite سمت راست
        right = ttk.Frame(outer, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی Suite", style="Panel.TLabel", font=self.font_title).pack(
            anchor="e", pady=(4, 10)
        )
        self._make_action_button(right, "ورود و دریافت توکن", self.cmd_suite_login, accent=True)
        self._make_action_button(right, "بررسی سلامت سرور", self.cmd_suite_health)
        self._make_action_button(right, "وضعیت ایجنت‌ها", self.cmd_suite_status)
        self._make_action_button(right, "فهرست هزینه‌های ثبت‌شده", self.cmd_suite_expenses)
        self._make_action_button(right, "ارسال درخواست متنی", self.cmd_suite_request_box)
        self._make_action_button(right, "تأیید عملیات حساس", self.cmd_suite_confirm_yes)
        self._make_action_button(right, "رد عملیات حساس", self.cmd_suite_confirm_no)
        self._make_action_button(right, "ذخیره وضعیت پل در فایل", self.cmd_save_bridge_flag)

        left = ttk.Frame(outer)
        left.pack(side="left", fill="both", expand=True)

        ttk.Label(
            left,
            text="اتصال فقط به رایانه محلی (127.0.0.1) — رمز و پین روی دیسک نوشته نمی‌شوند",
            style="Muted.TLabel",
        ).pack(anchor="e", pady=(0, 8))

        form = ttk.LabelFrame(left, text=" مشخصات ورود ")
        form.pack(fill="x", pady=6)

        def form_row(lbl, widget):
            fr = ttk.Frame(form)
            fr.pack(fill="x", padx=10, pady=5)
            ttk.Label(fr, text=lbl, width=12).pack(side="right")
            widget.pack(side="right", padx=6)

        self.ent_user = ttk.Entry(form, width=22, justify="right", font=self.font_ui)
        self.ent_user.insert(0, "admin")
        self.ent_pass = ttk.Entry(form, width=22, show="●", justify="right", font=self.font_ui)
        self.ent_pin = ttk.Entry(form, width=12, show="●", justify="right", font=self.font_ui)
        form_row("نام کاربری", self.ent_user)
        form_row("رمز عبور", self.ent_pass)
        form_row("پین", self.ent_pin)

        ttk.Checkbutton(
            left,
            text="فعال‌سازی موقت پل Suite در حافظه برنامه",
            variable=self.bridge_temp,
        ).pack(anchor="e", pady=8)

        ttk.Label(left, text="متن درخواست فارسی برای ارکستراتور").pack(anchor="e")
        self.suite_text = scrolledtext.ScrolledText(
            left,
            height=8,
            wrap="word",
            bg=CARD,
            fg=FG,
            insertbackground=FG,
            font=(self.font_family, self.font_size + 1),
            relief="solid",
            borderwidth=1,
        )
        self.suite_text.pack(fill="both", expand=True, pady=4)
        try:
            self.suite_text.tag_configure("rtl", justify="right")
        except Exception:
            pass

    def _build_roles_tab(self):
        outer = ttk.Frame(self.tab_roles)
        outer.pack(fill="both", expand=True, padx=6, pady=6)

        right = ttk.Frame(outer, style="Panel.TFrame")
        right.pack(side="right", fill="y", padx=(10, 0), ipadx=8, ipady=8)
        ttk.Label(right, text="منوی نقش‌ها", style="Panel.TLabel", font=self.font_title).pack(
            anchor="e", pady=(4, 10)
        )
        self._make_action_button(right, "اعمال الگوی نقش در Suite", self.cmd_apply_role_template, accent=True)
        self._make_action_button(right, "ساخت وظیفه از نقش", self.cmd_task_from_role)

        left = ttk.Frame(outer)
        left.pack(side="left", fill="both", expand=True)
        ttk.Label(
            left,
            text="دوبار کلیک روی نقش = کپی الگو به کادر Suite  |  نقش‌ها با ایجنت‌های سامانه مالی هم‌ترازند",
            style="Muted.TLabel",
        ).pack(anchor="e", pady=(0, 6))

        cols = ("title", "id", "agent", "level")
        self.roles_tree = ttk.Treeview(left, columns=cols, show="headings", height=16)
        for c, h, w in [
            ("title", "عنوان فارسی", 150),
            ("id", "کد", 100),
            ("agent", "ایجنت Suite", 200),
            ("level", "سطح پیشنهادی", 100),
        ]:
            self.roles_tree.heading(c, text=h, anchor="center")
            self.roles_tree.column(c, width=w, anchor="e")
        self.roles_tree.pack(fill="both", expand=True)
        for rid, r in sorted(self.roles.items(), key=lambda x: x[1].get("title", "")):
            self.roles_tree.insert(
                "",
                "end",
                values=(
                    r.get("title") or rid,
                    rid,
                    r.get("suite_agent") or "",
                    r.get("level") or "",
                ),
            )
        self.roles_tree.bind("<Double-1>", lambda e: self.cmd_apply_role_template())

    def log(self, msg: str, kind="rtl"):
        stamp = datetime.now().strftime("%H:%M:%S")
        self.log_box.insert("end", "[%s] %s\n" % (stamp, msg), ("rtl", kind))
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
            return "—"
        r = self.roles.get(role_id) or {}
        return r.get("title") or role_id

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
            self.log("فهرست وظایف به‌روز شد.", "ok")

    def _update_stats(self):
        tasks = self.runtime.engine.list_tasks()
        counts = {}
        for t in tasks:
            counts[t.get("status")] = counts.get(t.get("status"), 0) + 1
        text = (
            "تعداد کل: %d    |    در انتظار تأیید: %d    |    در صف: %d    |    تکمیل‌شده: %d    |    ناموفق: %d"
            % (
                len(tasks),
                counts.get("PENDING_APPROVAL", 0),
                counts.get("QUEUED", 0),
                counts.get("COMPLETED", 0),
                counts.get("FAILED", 0),
            )
        )
        self.lbl_stats.configure(text=text)

    def cmd_about(self):
        messagebox.showinfo(
            "درباره",
            "مرکز کنترل ایجنت‌ها — نسخه ۳٫۲\n"
            "صف و تأیید انسانی + پل اختیاری به Suite\n"
            "بدون اجرای شل و بدون ذخیره رمز",
        )

    def cmd_create(self):
        win = tk.Toplevel(self)
        win.title("ثبت وظیفه جدید")
        win.configure(bg=BG)
        win.geometry("520x340")
        win.transient(self)
        win.grab_set()

        def row(label, widget):
            fr = ttk.Frame(win)
            fr.pack(fill="x", padx=14, pady=8)
            ttk.Label(fr, text=label, width=14).pack(side="right")
            widget.pack(side="right", fill="x", expand=True, padx=(0, 8))

        title_var = tk.StringVar()
        role_var = tk.StringVar()
        level_var = tk.StringVar(value="L0")
        e_title = ttk.Entry(win, textvariable=title_var, justify="right", font=self.font_ui)
        row("عنوان وظیفه", e_title)
        role_labels = [""] + [
            "%s (%s)" % (self.roles[k].get("title") or k, k) for k in sorted(self.roles.keys())
        ]
        e_role = ttk.Combobox(win, textvariable=role_var, values=role_labels, justify="right", font=self.font_ui)
        row("نقش", e_role)
        e_level = ttk.Combobox(
            win, textvariable=level_var, values=["L0", "L1"], state="readonly", justify="right", font=self.font_ui
        )
        row("سطح مجوز", e_level)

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
                level_var.set("L1" if lvl == "L2" else (lvl if lvl in ("L0", "L1") else "L0"))

        e_role.bind("<<ComboboxSelected>>", on_role)

        def save():
            title = title_var.get().strip()
            if not title:
                messagebox.showwarning("توجه", "عنوان الزامی است.", parent=win)
                return
            try:
                tid = self.runtime.create_task(
                    title, required_level=level_var.get() or "L0", role_id=parse_role()
                )
                self.log("وظیفه ثبت شد: " + tid, "ok")
                win.destroy()
                self.refresh_tasks(silent=True)
            except Exception as ex:
                messagebox.showerror("خطا", str(ex), parent=win)

        ttk.Button(win, text="ثبت وظیفه", style="Accent.TButton", command=save).pack(pady=16)

    def cmd_approve(self):
        tid = self.selected_task_id
        if not tid:
            messagebox.showinfo("توجه", "ابتدا یک ردیف از جدول را انتخاب کنید.")
            return
        default = (self.runtime.settings.get("ui") or {}).get("default_reviewer") or "مدیر"
        who = simpledialog.askstring("تأیید انسانی", "نام یا برچسب بازبین:", initialvalue=default, parent=self)
        if not who or not who.strip():
            return
        try:
            self.runtime.approve_task(tid, who.strip())
            self.log("تأیید شد و به صف اجرا رفت: " + tid, "ok")
            self.refresh_tasks(silent=True)
        except Exception as ex:
            messagebox.showerror("خطا", str(ex))

    def cmd_handoff(self):
        tid = self.selected_task_id
        if not tid:
            messagebox.showinfo("توجه", "وظیفه‌ای انتخاب نشده است.")
            return
        t = self.runtime.get_task(tid)
        path = write_handoff(t, HANDOFF, self.roles)
        self.log("دستورکار ذخیره شد: " + str(path), "ok")
        messagebox.showinfo("دستورکار", "فایل ایجاد شد:\n" + str(path))

    def cmd_execute(self):
        def work():
            try:
                out = self.runtime.run_pending_tasks()
                n = len(out.get("completed") or [])
                err = out.get("errors") or []
                self.after(
                    0,
                    lambda: (
                        self.log("شبیه‌سازی تمام شد — موفق: %d — خطا: %s" % (n, err), "ok" if not err else "err"),
                        self.refresh_tasks(silent=True),
                    ),
                )
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("خطا", str(ex)))

        threading.Thread(target=work, daemon=True).start()
        self.log("اجرای شبیه‌سازی صف شروع شد…")

    def cmd_details(self):
        tid = self.selected_task_id
        if not tid:
            return
        t = self.runtime.get_task(tid)
        if not t:
            return
        win = tk.Toplevel(self)
        win.title("جزئیات وظیفه")
        win.geometry("560x420")
        win.configure(bg=BG)
        txt = scrolledtext.ScrolledText(win, wrap="word", bg=CARD, fg=FG, font=self.font_ui)
        txt.pack(fill="both", expand=True, padx=10, pady=10)
        pretty = dict(t)
        pretty["status_fa"] = STATUS_FA.get(t.get("status"), t.get("status"))
        pretty["role_fa"] = self._role_title(t.get("role_id"))
        txt.insert("end", json.dumps(pretty, ensure_ascii=False, indent=2))
        txt.configure(state="disabled")

    def cmd_audit(self):
        tid = self.selected_task_id
        events = self.runtime.engine.audit_events(tid)
        self.log("— رویدادهای ممیزی —")
        for ev in events[-40:]:
            self.log("%s | %s | %s" % (ev.get("id"), ev.get("event"), ev.get("details")))

    def cmd_export_audit(self):
        events = self.runtime.engine.audit_events(self.selected_task_id)
        path = filedialog.asksaveasfilename(
            defaultextension=".json",
            filetypes=[("JSON", "*.json")],
            initialfile="ممیزی-خروجی.json",
        )
        if not path:
            return
        Path(path).write_text(json.dumps(events, ensure_ascii=False, indent=2), encoding="utf-8")
        self.log("فایل ممیزی ذخیره شد: " + path, "ok")

    def _bridge(self, force=False):
        settings = dict(self.runtime.settings)
        if force or self.bridge_temp.get():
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
                res = self._bridge(force=True).login(user, password, pin)
                token = res.get("token") or res.get("accessToken") or ""
                if not token:
                    raise SuiteBridgeError("پاسخ ورود فاقد توکن بود.")

                def ok():
                    self.session_jwt = token
                    self.session_user = user
                    self.lbl_session.configure(text="وضعیت ورود Suite: وارد شده («%s»)" % user)
                    self.ent_pass.delete(0, "end")
                    self.ent_pin.delete(0, "end")
                    self.log("ورود به Suite موفق بود. توکن فقط در حافظه است.", "ok")

                self.after(0, ok)
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("ورود", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_health(self):
        def work():
            try:
                h = self._bridge(force=True).health()
                self.after(0, lambda: self.log("سلامت Suite: " + json.dumps(h, ensure_ascii=False)[:700], "ok"))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def cmd_suite_status(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ابتدا از منوی راست «ورود و دریافت توکن» را بزنید.")
            return

        def work():
            try:
                st = self._bridge(force=True).status(self.session_jwt)
                self.after(0, lambda: self.log("وضعیت ایجنت‌ها:\n" + json.dumps(st, ensure_ascii=False, indent=2)[:2800]))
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
                self.after(0, lambda: self.log("هزینه‌ها:\n" + json.dumps(data, ensure_ascii=False, indent=2)[:2800]))
            except Exception as ex:
                self.after(0, lambda: messagebox.showerror("Suite", str(ex)))

        threading.Thread(target=work, daemon=True).start()

    def _handle_suite_result(self, res):
        self.log("پاسخ Suite:\n" + json.dumps(res, ensure_ascii=False, indent=2)[:2800])
        RESULTS.mkdir(exist_ok=True)
        (RESULTS / "last-suite-response.json").write_text(
            json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        if isinstance(res, dict) and res.get("type") == "confirmation_required":
            self.pending_confirm_token = res.get("token")
            self.log("این عملیات در Suite نیاز به تأیید دارد — از دکمه‌های تأیید/رد استفاده کنید.", "err")
            messagebox.showinfo("نیاز به تأیید", res.get("message") or "تأیید انسانی لازم است.")

    def cmd_suite_request_box(self):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ابتدا وارد شوید.")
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
            messagebox.showinfo("توجه", "وظیفه‌ای انتخاب نشده است.")
            return
        t = self.runtime.get_task(tid)
        if not t:
            return
        self.suite_text.delete("1.0", "end")
        self.suite_text.insert("end", t.get("title") or "")
        messagebox.showinfo("Suite", "عنوان به کادر درخواست منتقل شد. زبانه «اتصال به Suite» را باز کنید.")

    def cmd_suite_confirm_yes(self):
        self._suite_confirm(True)

    def cmd_suite_confirm_no(self):
        self._suite_confirm(False)

    def _suite_confirm(self, approved):
        if not self.session_jwt:
            messagebox.showinfo("توجه", "ورود لازم است.")
            return
        tok = self.pending_confirm_token or simpledialog.askstring(
            "توکن تأیید", "توکن عملیات Suite:", parent=self
        )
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
        on = bool(self.bridge_temp.get())
        data["network_enabled"] = on
        sb = data.get("suite_bridge") or {}
        sb["enabled"] = on
        data["suite_bridge"] = sb
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        self.runtime.settings = data
        self.log("تنظیمات پل در فایل ذخیره شد: " + ("فعال" if on else "غیرفعال"), "ok")

    def _selected_role_id(self):
        sel = self.roles_tree.selection()
        if not sel:
            return None
        vals = self.roles_tree.item(sel[0], "values")
        # title, id, agent, level
        return vals[1] if len(vals) > 1 else None

    def cmd_apply_role_template(self):
        rid = self._selected_role_id()
        if not rid:
            messagebox.showinfo("توجه", "یک نقش را انتخاب کنید.")
            return
        r = self.roles.get(rid) or {}
        templates = r.get("templates") or []
        sample = templates[0] if templates else ("درخواست مربوط به «%s»" % (r.get("title") or rid))
        self.suite_text.delete("1.0", "end")
        self.suite_text.insert("end", sample)
        self.log("الگوی نقش «%s» در کادر Suite قرار گرفت." % (r.get("title") or rid), "ok")

    def cmd_task_from_role(self):
        rid = self._selected_role_id()
        if not rid:
            messagebox.showinfo("توجه", "یک نقش را انتخاب کنید.")
            return
        r = self.roles.get(rid) or {}
        templates = r.get("templates") or []
        title = templates[0] if templates else (r.get("title") or rid)
        level = r.get("level") or "L0"
        if level == "L2":
            level = "L1"
        try:
            tid = self.runtime.create_task(title, required_level=level if level in ("L0", "L1") else "L0", role_id=rid)
            self.log("وظیفه از نقش ساخته شد: " + tid, "ok")
            self.refresh_tasks(silent=True)
        except Exception as ex:
            messagebox.showerror("خطا", str(ex))


def main():
    app = AgencyGUI()
    app.mainloop()


if __name__ == "__main__":
    main()
