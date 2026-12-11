const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class CustomerAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'customer_agent',
      'ایجنت مشتریان',
      ['customer_status', 'customer_debt', 'top_customers', 'overdue_invoices'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'data', 'modules')
    ];

    this.dataDir =
      candidates.find(p => fs.existsSync(path.join(p, 'sales.json'))) ||
      candidates.find(p => fs.existsSync(path.join(p, 'accounting.json'))) ||
      candidates.find(p => fs.existsSync(p)) ||
      candidates[0];

    this.salesFile = path.join(this.dataDir, 'sales.json');
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const data = this.loadSales();

    const customers = data.customers.slice().sort((a, b) => b.debt - a.debt);
    const overdue = customers.filter(c => c.status !== 'current');
    const totalDebt = customers.reduce((s, c) => s + c.debt, 0);

    return {
      action: intent || 'customer_status',
      status: data.fromModule ? 'generated' : 'empty',
      confidence: data.fromModule ? 0.92 : 0.4,
      totalDebt,
      totalDebtFormatted: this.formatNumber(totalDebt),
      overdueCount: overdue.length,
      customers,
      overdue,
      invoices: data.invoices.slice(0, 10),
      message: data.fromModule
        ? ('جمع مطالبات: ' + this.formatNumber(totalDebt) + ' ریال | ' + overdue.length + ' مشتری معوق')
        : 'ماژول فروش خالی است. هنوز مشتری/فاکتور ثبت نشده.',
      details: {
        sourceFile: this.salesFile,
        note: data.fromModule
          ? 'داده از sales.json (cust + inv) خوانده شد.'
          : 'stores.cust/inv خالی است.',
        originalRequest: originalRequest || ''
      }
    };
  }

  loadSales() {
    try {
      if (!fs.existsSync(this.salesFile)) {
        return { fromModule: false, customers: [], invoices: [] };
      }

      const raw = JSON.parse(fs.readFileSync(this.salesFile, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};
      const custRows = (stores.cust || []).filter(x => x && !x.deleted);
      const invRows = (stores.inv || []).filter(x => x && !x.deleted);

      const customerMap = {};
      for (const c of custRows) {
        const code = String(c['کد'] || c.code || c.id || '').trim();
        if (!code) continue;
        customerMap[code] = {
          code,
          name: c['نام'] || c.name || code,
          city: c['شهر'] || '',
          mobile: c['موبایل'] || '',
          status: 'current',
          debt: 0,
          overdueDays: 0,
          invoices: []
        };
      }

      const invoices = [];
      for (const inv of invRows) {
        const customerCode = String(inv['مشتری'] || inv.customer || '').trim();
        const amount = this.parseAmount(inv['مبلغ'] || inv.amount || 0);
        const statusRaw = String(inv['وضعیت'] || inv.status || '').trim();
        const paid = /پرداخت|تسویه|نقد|paid/i.test(statusRaw) && !/معوق|نسیه/i.test(statusRaw);
        const isOverdue = /معوق|overdue|دیرکرد/i.test(statusRaw) || (!paid && /نسیه/i.test(String(inv['پرداخت'] || '')));

        const item = {
          number: inv['شماره'] || inv.number || inv.id,
          date: inv['تاریخ'] || inv.date || '',
          customer: customerCode,
          amount,
          amountFormatted: this.formatNumber(amount),
          status: statusRaw || (isOverdue ? 'معوق' : 'نامشخص'),
          payment: inv['پرداخت'] || '',
          description: inv['شرح'] || ''
        };
        invoices.push(item);

        if (!customerMap[customerCode]) {
          customerMap[customerCode] = {
            code: customerCode,
            name: customerCode,
            city: '',
            mobile: '',
            status: 'current',
            debt: 0,
            overdueDays: 0,
            invoices: []
          };
        }

        if (!paid) {
          customerMap[customerCode].debt += amount;
          customerMap[customerCode].invoices.push(item.number);
          if (isOverdue) {
            customerMap[customerCode].status = customerMap[customerCode].debt >= 100000000 ? 'critical' : 'overdue';
            customerMap[customerCode].overdueDays = Math.max(customerMap[customerCode].overdueDays, 1);
          }
        }
      }

      const customers = Object.values(customerMap);
      return {
        fromModule: customers.length > 0 || invoices.length > 0,
        customers,
        invoices
      };
    } catch (e) {
      return { fromModule: false, customers: [], invoices: [], error: e.message };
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

module.exports = CustomerAgent;
