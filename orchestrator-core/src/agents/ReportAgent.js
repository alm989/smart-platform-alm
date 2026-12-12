const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class ReportAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'report_agent',
      'ایجنت گزارش مالی',
      ['financial_report', 'report_financial', 'summary_report'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'data', 'modules')
    ];

    this.dataDir =
      candidates.find(p => fs.existsSync(path.join(p, 'accounting.json'))) ||
      candidates.find(p => fs.existsSync(path.join(p, 'sales.json'))) ||
      candidates.find(p => fs.existsSync(p)) ||
      candidates[0];
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};

    const expenses = this.loadExpenses();
    const sales = this.loadSales();
    const purchase = this.loadPurchase();
    const bank = this.loadBank();
    const cash = this.loadCash();

    const totalExpense = expenses.total;
    const totalIncome = sales.total;
    const net = totalIncome - totalExpense;
    const liquidity = bank.balance + cash.balance;

    return {
      action: intent || 'report_financial',
      status: 'generated',
      period: 'دوره جاری',
      summary: {
        totalIncome,
        totalExpense,
        net,
        purchaseTotal: purchase.total,
        bankBalance: bank.balance,
        cashBalance: cash.balance,
        liquidity,
        expenseCount: expenses.count,
        invoiceCount: sales.count,
        incomeFormatted: this.formatNumber(totalIncome),
        expenseFormatted: this.formatNumber(totalExpense),
        netFormatted: this.formatNumber(net),
        purchaseFormatted: this.formatNumber(purchase.total),
        liquidityFormatted: this.formatNumber(liquidity)
      },
      recentExpenses: expenses.items.slice(0, 5),
      recentInvoices: sales.items.slice(0, 5),
      message:
        'گزارش مالی آماده شد. درآمد (فروش): ' +
        this.formatNumber(totalIncome) +
        ' | هزینه: ' +
        this.formatNumber(totalExpense) +
        ' | سود تقریبی: ' +
        this.formatNumber(net) +
        ' | نقدینگی: ' +
        this.formatNumber(liquidity),
      details: {
        sources: {
          expenses: path.join(this.dataDir, 'orchestrator-expenses.json'),
          sales: path.join(this.dataDir, 'sales.json'),
          purchase: path.join(this.dataDir, 'purchase.json'),
          bank: path.join(this.dataDir, 'bank.json'),
          cashbox: path.join(this.dataDir, 'cashbox.json')
        },
        note: 'درآمد از فاکتورهای sales، هزینه از orchestrator-expenses، نقدینگی از بانک+صندوق.',
        originalRequest: originalRequest || ''
      }
    };
  }

  loadExpenses() {
    try {
      const file = path.join(this.dataDir, 'orchestrator-expenses.json');
      if (!fs.existsSync(file)) return { total: 0, count: 0, items: [] };
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const items = (raw.items || []).map(x => ({
        id: x.id,
        amount: Number(x.amount) || 0,
        description: x.description || '',
        date: x.date || x.createdAt || ''
      }));
      const total = items.reduce((s, i) => s + i.amount, 0);
      return { total, count: items.length, items: items.sort((a, b) => String(b.date).localeCompare(String(a.date))) };
    } catch (_) {
      return { total: 0, count: 0, items: [] };
    }
  }

  loadSales() {
    try {
      const file = path.join(this.dataDir, 'sales.json');
      if (!fs.existsSync(file)) return { total: 0, count: 0, items: [] };
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const inv = ((((raw || {}).payload || {}).stores || {}).inv || []).filter(x => x && !x.deleted);
      const items = inv.map(r => ({
        number: r['شماره'] || r.id,
        amount: this.parseAmount(r['مبلغ']),
        customer: r['مشتری'] || '',
        status: r['وضعیت'] || ''
      }));
      const total = items.reduce((s, i) => s + i.amount, 0);
      return { total, count: items.length, items };
    } catch (_) {
      return { total: 0, count: 0, items: [] };
    }
  }

  loadPurchase() {
    try {
      const file = path.join(this.dataDir, 'purchase.json');
      if (!fs.existsSync(file)) return { total: 0 };
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};
      const rows = (stores.prec && stores.prec.length ? stores.prec : stores.po || []).filter(x => x && !x.deleted);
      const total = rows.reduce((s, r) => s + this.parseAmount(r['مبلغ']), 0);
      return { total };
    } catch (_) {
      return { total: 0 };
    }
  }

  loadBank() {
    try {
      const file = path.join(this.dataDir, 'bank.json');
      if (!fs.existsSync(file)) return { balance: 0 };
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};
      let opening = 0;
      for (const b of stores.banks || []) {
        if (b && !b.deleted) opening += this.parseAmount(b['مانده اولیه']);
      }
      let recv = 0;
      let pay = 0;
      for (const r of stores.recv || []) if (r && !r.deleted) recv += this.parseAmount(r['مبلغ']);
      for (const p of stores.pay || []) if (p && !p.deleted) pay += this.parseAmount(p['مبلغ']);
      return { balance: opening + recv - pay };
    } catch (_) {
      return { balance: 0 };
    }
  }

  loadCash() {
    try {
      const file = path.join(this.dataDir, 'cashbox.json');
      if (!fs.existsSync(file)) return { balance: 0 };
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};
      let opening = 0;
      for (const f of stores.funds || []) {
        if (f && !f.deleted) opening += this.parseAmount(f['مانده اولیه']);
      }
      let cin = 0;
      let cout = 0;
      for (const r of stores.cin || []) if (r && !r.deleted) cin += this.parseAmount(r['مبلغ']);
      for (const o of stores.cout || []) if (o && !o.deleted) cout += this.parseAmount(o['مبلغ']);
      return { balance: opening + cin - cout };
    } catch (_) {
      return { balance: 0 };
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

module.exports = ReportAgent;
