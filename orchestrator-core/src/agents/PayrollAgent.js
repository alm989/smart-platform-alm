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

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'data', 'modules')
    ];

    this.dataDir =
      candidates.find(p => fs.existsSync(path.join(p, 'payroll.json'))) ||
      candidates.find(p => fs.existsSync(path.join(p, 'accounting.json'))) ||
      candidates.find(p => fs.existsSync(p)) ||
      candidates[0];

    this.payrollFile = path.join(this.dataDir, 'payroll.json');
    this.employeesFile = path.join(this.dataDir, 'employees.json');
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const isExecute = intent === 'payroll_execute';
    const summary = this.buildSummaryFromModule();

    return {
      action: isExecute ? 'payroll_execute' : 'payroll_preview',
      status: isExecute ? 'executed_preview' : 'preview',
      period: summary.period,
      employeeCount: summary.employeeCount,
      totalGross: summary.totalGross,
      totalDeductions: summary.totalDeductions,
      totalNet: summary.totalNet,
      totalGrossFormatted: this.formatNumber(summary.totalGross),
      totalDeductionsFormatted: this.formatNumber(summary.totalDeductions),
      totalNetFormatted: this.formatNumber(summary.totalNet),
      items: summary.items.slice(0, 10),
      message: isExecute
        ? 'پیش‌نمایش اجرای حقوق آماده شد. خالص قابل پرداخت: ' + this.formatNumber(summary.totalNet) + ' ریال'
        : 'پیش‌نمایش حقوق از ماژول payroll خوانده شد. تعداد رکورد: ' + summary.employeeCount,
      details: {
        sourceFile: this.payrollFile,
        employeesFile: this.employeesFile,
        note: summary.fromModule
          ? 'داده‌ها از payroll.json و employees.json خوانده شد.'
          : 'داده ماژول خالی/ناقص بود؛ از مقادیر پیش‌فرض امن استفاده شد.',
        originalRequest: originalRequest || ''
      }
    };
  }

  loadEmployeeMap() {
    const map = {};
    try {
      if (!fs.existsSync(this.employeesFile)) return map;
      const raw = JSON.parse(fs.readFileSync(this.employeesFile, 'utf8'));
      const emps = (((raw || {}).payload || {}).stores || {}).emp || [];
      for (const e of emps) {
        if (e.deleted) continue;
        const code = String(e['کد پرسنلی'] || e.code || '');
        if (!code) continue;
        const name = [e['نام'] || '', e['نام خانوادگی'] || ''].join(' ').trim();
        map[code] = {
          name: name || code,
          job: e['سمت'] || '',
          dept: e['واحد'] || '',
          status: e['وضعیت'] || '',
          baseSalary: this.parseAmount(e['حقوق پایه'] || 0)
        };
      }
    } catch (_) {}
    return map;
  }

  buildSummaryFromModule() {
    const empty = {
      fromModule: false,
      period: 'نامشخص',
      employeeCount: 0,
      totalGross: 0,
      totalDeductions: 0,
      totalNet: 0,
      items: []
    };

    try {
      if (!fs.existsSync(this.payrollFile)) return empty;
      const raw = JSON.parse(fs.readFileSync(this.payrollFile, 'utf8'));
      const payruns = (((raw || {}).payload || {}).stores || {}).payrun || [];
      const active = payruns.filter(r => !r.deleted);
      if (!active.length) return empty;

      const empMap = this.loadEmployeeMap();
      let totalGross = 0;
      let totalDeductions = 0;
      let totalNet = 0;
      const personnelSet = new Set();
      const items = [];

      for (const row of active) {
        const base = this.parseAmount(row['حقوق پایه'] || row.base || 0);
        const benefit = this.parseAmount(row['مزایا'] || row.benefit || 0);
        const insurance = this.parseAmount(row['بیمه'] || row.insurance || 0);
        const tax = this.parseAmount(row['مالیات'] || row.tax || 0);
        const otherDed = this.parseAmount(row['کسور'] || row.deduction || 0);
        const overtime = this.parseAmount(row['اضافه‌کار'] || row.overtime || 0);
        let net = this.parseAmount(row['خالص'] || row.net || 0);

        const gross = base + benefit + overtime;
        const ded = insurance + tax + otherDed;
        if (!net) net = gross - ded;

        totalGross += gross;
        totalDeductions += ded;
        totalNet += net;

        const person = String(row['پرسنل'] || row.personnel || row.person || '');
        if (person) personnelSet.add(person);
        const emp = empMap[person] || {};

        items.push({
          id: row.id,
          personnel: person,
          name: emp.name || person,
          job: emp.job || '',
          dept: emp.dept || '',
          year: row['سال'] || '',
          month: row['ماه شمسی'] || '',
          gross,
          deductions: ded,
          net,
          netFormatted: this.formatNumber(net)
        });
      }

      const first = active[0];
      const period = 'سال ' + (first['سال'] || '-') + ' / ماه ' + (first['ماه شمسی'] || '-');

      return {
        fromModule: true,
        period,
        employeeCount: personnelSet.size || active.length,
        totalGross,
        totalDeductions,
        totalNet,
        items
      };
    } catch (e) {
      return Object.assign({}, empty, { error: e.message });
    }
  }

  parseAmount(v) {
    if (typeof v === 'number') return v;
    const s = String(v || '')
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/,/g, '')
      .replace(/[^\d.-]/g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  formatNumber(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }
}

module.exports = PayrollAgent;
