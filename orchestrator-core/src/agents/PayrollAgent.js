'use strict';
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
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    return c.find(p => fs.existsSync(p)) || c[0];
  }

  loadEmployees() {
    const f = path.join(this.dataDir, 'personnel.json');
    try {
      if (fs.existsSync(f)) {
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        const list = d.items || d.employees || (d.payload && d.payload.employees) || [];
        if (list.length) {
          return list.map((e, i) => ({
            id: e.id || 'emp_' + (i + 1),
            name: e.name || e.fullName || 'کارمند ' + (i + 1),
            baseSalary: Number(e.baseSalary || e.salary || 15000000)
          }));
        }
      }
    } catch (_) {}
    return [
      { id: 'emp_1', name: 'کارمند نمونه ۱', baseSalary: 18000000 },
      { id: 'emp_2', name: 'کارمند نمونه ۲', baseSalary: 22000000 }
    ];
  }

  buildPreview() {
    const employees = this.loadEmployees().map(e => {
      const insurance = Math.round(e.baseSalary * 0.07);
      const tax = Math.round(e.baseSalary * 0.1);
      const net = e.baseSalary - insurance - tax;
      return { ...e, insurance, tax, net, netFormatted: this.fmt(net) };
    });
    const totalNet = employees.reduce((s, e) => s + e.net, 0);
    return { employees, totalNet, totalFormatted: this.fmt(totalNet), period: 'ماه جاری' };
  }

  async process(message) {
    const { intent, originalRequest, userId } = message.payload || {};
    const preview = this.buildPreview();

    if (intent === 'payroll_execute') {
      const run = {
        id: 'pay_' + Date.now().toString(36),
        at: new Date().toISOString(),
        by: userId || 'admin',
        status: 'executed_local',
        preview,
        note: 'واریز بانکی واقعی انجام نمی‌شود؛ فقط ثبت محلی پس از تأیید orchestrator.'
      };
      this.appendRun(run);
      return {
        action: 'payroll_execute',
        status: 'executed_local',
        run,
        message: 'حقوق محلی ثبت شد. جمع خالص: ' + preview.totalFormatted + ' ریال',
        details: { file: this.file, originalRequest: originalRequest || '' }
      };
    }

    return {
      action: intent || 'payroll_preview',
      status: 'preview',
      ...preview,
      message: 'پیش‌نمایش حقوق: جمع خالص ' + preview.totalFormatted + ' ریال برای ' + preview.employees.length + ' نفر',
      details: { originalRequest: originalRequest || '', dataDir: this.dataDir }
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
      fs.writeFileSync(this.file, JSON.stringify(data, null, 2), 'utf8');
    } catch (_) {}
  }

  fmt(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }
}

module.exports = PayrollAgent;
