'use strict';
/**
 * PayrollAgent v2 — پیش‌نمایش آزاد؛ اجرا فقط پس از تأیید orchestrator (intent=payroll_execute)
 * واریز بانکی واقعی انجام نمی‌شود.
 */
const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class PayrollAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'payroll_agent',
      'ایجنت حقوق و دستمزد',
      ['payroll', 'payroll_preview', 'payroll_execute', 'salary_report'],
      config
    );
    this.dataDir = this.resolveDataDir();
    this.file = path.join(this.dataDir, 'orchestrator-payroll.json');
  }

  resolveDataDir() {
    const c = [
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(process.cwd(), 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    return c.find((p) => fs.existsSync(p)) || c[0];
  }

  loadEmployees() {
    const names = ['employees.json', 'personnel.json', 'payroll.json'];
    for (const n of names) {
      const f = path.join(this.dataDir, n);
      try {
        if (!fs.existsSync(f)) continue;
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        const stores = (d.payload && d.payload.stores) || {};
        const list =
          d.items ||
          d.employees ||
          stores.emp ||
          stores.employee ||
          stores.personnel ||
          (d.payload && d.payload.employees) ||
          [];
        if (Array.isArray(list) && list.length) {
          return list
            .filter((e) => e && !e.deleted)
            .map((e, i) => ({
              id: e.id || 'emp_' + (i + 1),
              name: e.name || e.fullName || e['نام'] || 'کارمند ' + (i + 1),
              baseSalary: Number(e.baseSalary || e.salary || e['حقوق'] || 15000000)
            }));
        }
      } catch (_) {}
    }
    return [
      { id: 'emp_1', name: 'کارمند نمونه ۱', baseSalary: 18000000 },
      { id: 'emp_2', name: 'کارمند نمونه ۲', baseSalary: 22000000 }
    ];
  }

  buildPreview() {
    const employees = this.loadEmployees().map((e) => {
      const insurance = Math.round(e.baseSalary * 0.07);
      const tax = Math.round(e.baseSalary * 0.1);
      const net = e.baseSalary - insurance - tax;
      return { ...e, insurance, tax, net, netFormatted: this.fmt(net) };
    });
    const totalNet = employees.reduce((s, e) => s + e.net, 0);
    return { employees, totalNet, totalFormatted: this.fmt(totalNet), period: 'ماه جاری' };
  }

  async process(message) {
    const { intent, originalRequest, userId, confirmed } = message.payload || {};
    const preview = this.buildPreview();

    // اجرا فقط با intent صریح payroll_execute (که DecisionEngine برایش confirm اجباری دارد)
    if (intent === 'payroll_execute') {
      // لایه دوم ایمنی: اگر پرچم confirmed=false بود رد کن (orchestrator پس از approve می‌فرستد)
      if (confirmed === false) {
        return {
          action: 'payroll_execute',
          status: 'blocked',
          message: 'اجرای حقوق بدون تأیید انسانی مجاز نیست.',
          details: { originalRequest: originalRequest || '' }
        };
      }
      const run = {
        id: 'pay_' + Date.now().toString(36),
        at: new Date().toISOString(),
        by: userId || 'admin',
        status: 'executed_local_after_confirm',
        preview,
        note: 'واریز بانکی واقعی انجام نمی‌شود؛ فقط ثبت محلی پس از تأیید orchestrator.'
      };
      this.appendRun(run);
      return {
        action: 'payroll_execute',
        status: 'executed_local',
        run,
        message: 'حقوق محلی پس از تأیید ثبت شد. جمع خالص: ' + preview.totalFormatted + ' ریال',
        details: {
          file: this.file,
          security: 'requiresConfirmation=true در DecisionEngine',
          originalRequest: originalRequest || ''
        }
      };
    }

    // هر intent دیگر = فقط پیش‌نمایش (حتی اگر متن حاوی «پرداخت» باشد ولی intent اشتباه باشد)
    return {
      action: intent === 'payroll_execute' ? 'payroll_preview' : intent || 'payroll_preview',
      status: 'preview',
      ...preview,
      message:
        'پیش‌نمایش حقوق (بدون اجرا): جمع خالص ' +
        preview.totalFormatted +
        ' ریال برای ' +
        preview.employees.length +
        ' نفر. برای اجرا باید تأیید صریح بدهید.',
      details: {
        originalRequest: originalRequest || '',
        dataDir: this.dataDir,
        note: 'اجرا فقط با intent=payroll_execute پس از confirm'
      }
    };
  }

  appendRun(run) {
    try {
      if (!fs.existsSync(this.dataDir)) fs.mkdirSync(this.dataDir, { recursive: true });
      let data = { version: 1, runs: [] };
      if (fs.existsSync(this.file)) data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      data.runs = data.runs || [];
      data.runs.unshift(run);
      data.updatedAt = new Date().toISOString();
      data.version = (data.version || 0) + 1;
      fs.writeFileSync(this.file, JSON.stringify(data, null, 2), 'utf8');
    } catch (_) {}
  }

  fmt(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }
}

module.exports = PayrollAgent;
