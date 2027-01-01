const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class ReportAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'report_agent',
      '╪º█î╪¼┘å╪¬ ┌»╪▓╪º╪▒╪┤ ┘à╪º┘ä█î',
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

  // REPORT_AGENT_ENGINE_SUMMARY_V2
  loadAccountingModule() {
    try {
      const file = path.join(this.dataDir, 'accounting.json');
      if (!fs.existsSync(file)) return null;
      let raw = fs.readFileSync(file, 'utf8');
      if (raw && raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1);
      return JSON.parse(raw);
    } catch (_) { return null; }
  }

  _num(v) {
    if (typeof v === 'number') return v;
    const s = String(v != null ? v : '')
      .replace(/[█░-█╣]/g, d => '█░█▒█▓█│█┤█╡█╢█╖█╕█╣'.indexOf(d))
      .replace(/,/g, '')
      .replace(/[^\d.-]/g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  summarizeAccounting() {
    const mod = this.loadAccountingModule();
    const stores = (mod && mod.payload && mod.payload.stores) || (mod && mod.stores) || {};
    const codes = stores.code || stores.account || [];
    const allV = (stores.voucher || []).filter(v => v && !v.deleted);
    const isTemp = v => (v['┘ê╪╢╪╣█î╪¬'] === '┘à┘ê┘é╪¬' || v.status === 'temp' || v.status === 'draft');
    const isPosted = v => (v['┘ê╪╢╪╣█î╪¬'] === '┘é╪╖╪╣█î' || v.status === 'posted');
    const temp = allV.filter(isTemp);
    const posted = allV.filter(isPosted);
    const sumDebit = arr => arr.reduce((s, v) => s + this._num(v['╪¿╪»┘ç┌⌐╪º╪▒'] != null ? v['╪¿╪»┘ç┌⌐╪º╪▒'] : v.debit), 0);
    const sumCredit = arr => arr.reduce((s, v) => s + this._num(v['╪¿╪│╪¬╪º┘å┌⌐╪º╪▒'] != null ? v['╪¿╪│╪¬╪º┘å┌⌐╪º╪▒'] : v.credit), 0);
    const tempDebit = sumDebit(temp);
    const tempCredit = sumCredit(temp);
    const postedDebit = sumDebit(posted);
    const postedCredit = sumCredit(posted);
    const totalDebit = sumDebit(allV);
    const totalCredit = sumCredit(allV);
        // REPORT_AGENT_EXPENSE_ALIGN_V1
    let expenseFromVouchers = 0;
    allV.forEach((v) => {
      const desc = String(v['╪┤╪▒╪¡'] || v.description || '');
      const src0 = String(v.source || '');
      const rows = v['╪▒╪»█î┘üΓÇî┘ç╪º'] || v.lines || [];
      let isExp = /┘ç╪▓█î┘å┘ç|expense/i.test(desc) || /expense|accounting-agent/i.test(src0);
      let rowDebit = 0;
      if (Array.isArray(rows)) {
        for (const r of rows) {
          const code = String((r && (r.code || r['┌⌐╪»'] || '')) || '');
          const d = this._num(r && (r.debit != null ? r.debit : r['╪¿╪»┘ç┌⌐╪º╪▒']));
          if (/^61/.test(code)) { isExp = true; rowDebit += d; }
        }
      }
      if (isExp) {
        expenseFromVouchers += rowDebit > 0 ? rowDebit : this._num(v['╪¿╪»┘ç┌⌐╪º╪▒'] != null ? v['╪¿╪»┘ç┌⌐╪º╪▒'] : v.debit);
      }
    });

    return {
      accountCount: Array.isArray(codes) ? codes.length : 0,
      voucherCount: allV.length,
      tempCount: temp.length,
      postedCount: posted.length,
      tempDebit, tempCredit, postedDebit, postedCredit, totalDebit, totalCredit,
      tempDebitFormatted: this.formatNumber(tempDebit),
      tempCreditFormatted: this.formatNumber(tempCredit),
      postedDebitFormatted: this.formatNumber(postedDebit),
      totalDebitFormatted: this.formatNumber(totalDebit),
      totalCreditFormatted: this.formatNumber(totalCredit),
      expenseFromVouchers: expenseFromVouchers,
      expenseFromVouchersFormatted: this.formatNumber(expenseFromVouchers)
    };
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};

    const expenses = this.loadExpenses();
    const sales = this.loadSales();
    const purchase = this.loadPurchase();
    const bank = this.loadBank();
    const cash = this.loadCash();

    const totalIncome = sales.total;
    const liquidity = bank.balance + cash.balance;
    const acct = this.summarizeAccounting();
    // REPORT_AGENT_EXPENSE_ALIGN_V1
    const totalExpense = (Number(expenses.total) > 0) ? Number(expenses.total) : Number(acct.expenseFromVouchers || 0);
    const net = totalIncome - totalExpense;

    return {
      action: intent || 'report_financial',
      status: 'generated',
      period: '╪»┘ê╪▒┘ç ╪¼╪º╪▒█î',
      summary: {
        totalIncome,
        totalExpense,
        net,
        purchaseTotal: purchase.total,
        bankBalance: bank.balance,
        cashBalance: cash.balance,
        liquidity,
        expenseCount: expenses.count,
        accountCount: acct.accountCount,
        accountingExpenseFromVouchers: acct.expenseFromVouchers,
        accountingExpenseFromVouchersFormatted: acct.expenseFromVouchersFormatted,
        voucherCount: acct.voucherCount,
        tempCount: acct.tempCount,
        postedCount: acct.postedCount,
        accountingTempDebit: acct.tempDebit,
        accountingTempCredit: acct.tempCredit,
        accountingPostedDebit: acct.postedDebit,
        accountingTotalDebit: acct.totalDebit,
        accountingTotalCredit: acct.totalCredit,
        accountingTempDebitFormatted: acct.tempDebitFormatted,
        accountingTotalDebitFormatted: acct.totalDebitFormatted,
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
        '┌»╪▓╪º╪▒╪┤ ┘à╪º┘ä█î ╪ó┘à╪º╪»┘ç ╪┤╪». ╪»╪▒╪ó┘à╪» (┘ü╪▒┘ê╪┤): ' +
        this.formatNumber(totalIncome) +
        ' | ┘ç╪▓█î┘å┘ç: ' +
        this.formatNumber(totalExpense) +
        ' | ╪│┘ê╪» ╪¬┘é╪▒█î╪¿█î: ' +
        this.formatNumber(net) +
        ' | ┘å┘é╪»█î┘å┌»█î: ' +
        this.formatNumber(liquidity) +
        ' | ╪¡╪│╪º╪¿╪»╪º╪▒█î: ' + acct.accountCount + ' ╪¡╪│╪º╪¿╪î ' + acct.voucherCount + ' ╪│┘å╪» (' + acct.tempCount + ' ┘à┘ê┘é╪¬ / ' + acct.postedCount + ' ┘é╪╖╪╣█î) | ╪¿╪»┘ç┌⌐╪º╪▒ ┘à┘ê┘é╪¬: ' + acct.tempDebitFormatted + ' | ╪¿╪»┘ç┌⌐╪º╪▒ ┌⌐┘ä: ' + acct.totalDebitFormatted + ' | ╪¿╪│╪¬╪º┘å┌⌐╪º╪▒ ┌⌐┘ä: ' + acct.totalCreditFormatted,
      details: {
        sources: {
          expenses: path.join(this.dataDir, 'orchestrator-expenses.json'),
          sales: path.join(this.dataDir, 'sales.json'),
          purchase: path.join(this.dataDir, 'purchase.json'),
          bank: path.join(this.dataDir, 'bank.json'),
          cashbox: path.join(this.dataDir, 'cashbox.json')
        },
        note: '╪»╪▒╪ó┘à╪» ╪º╪▓ ┘ü╪º┌⌐╪¬┘ê╪▒┘ç╪º█î sales╪î ┘ç╪▓█î┘å┘ç ╪º╪▓ orchestrator-expenses╪î ┘å┘é╪»█î┘å┌»█î ╪º╪▓ ╪¿╪º┘å┌⌐+╪╡┘å╪»┘ê┘é.',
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
        number: r['╪┤┘à╪º╪▒┘ç'] || r.id,
        amount: this.parseAmount(r['┘à╪¿┘ä╪║']),
        customer: r['┘à╪┤╪¬╪▒█î'] || '',
        status: r['┘ê╪╢╪╣█î╪¬'] || ''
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
      const total = rows.reduce((s, r) => s + this.parseAmount(r['┘à╪¿┘ä╪║']), 0);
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
        if (b && !b.deleted) opening += this.parseAmount(b['┘à╪º┘å╪»┘ç ╪º┘ê┘ä█î┘ç']);
      }
      let recv = 0;
      let pay = 0;
      for (const r of stores.recv || []) if (r && !r.deleted) recv += this.parseAmount(r['┘à╪¿┘ä╪║']);
      for (const p of stores.pay || []) if (p && !p.deleted) pay += this.parseAmount(p['┘à╪¿┘ä╪║']);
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
        if (f && !f.deleted) opening += this.parseAmount(f['┘à╪º┘å╪»┘ç ╪º┘ê┘ä█î┘ç']);
      }
      let cin = 0;
      let cout = 0;
      for (const r of stores.cin || []) if (r && !r.deleted) cin += this.parseAmount(r['┘à╪¿┘ä╪║']);
      for (const o of stores.cout || []) if (o && !o.deleted) cout += this.parseAmount(o['┘à╪¿┘ä╪║']);
      return { balance: opening + cin - cout };
    } catch (_) {
      return { balance: 0 };
    }
  }

  parseAmount(v) {
    if (typeof v === 'number') return v;
    const s = String(v || '')
      .replace(/[█░-█╣]/g, d => '█░█▒█▓█│█┤█╡█╢█╖█╕█╣'.indexOf(d))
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

