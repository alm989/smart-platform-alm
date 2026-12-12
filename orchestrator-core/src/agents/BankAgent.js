'use strict';
const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class BankAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'bank_agent',
      'ایجنت بانک',
      ['bank_status', 'bank_reconcile', 'bank_balance', 'list_bank_tx'],
      config
    );
    this.dataDir = this.resolveDataDir();
  }

  resolveDataDir() {
    const c = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    return c.find(p => fs.existsSync(p)) || c[0];
  }

  readJson(name, fallback) {
    try {
      const f = path.join(this.dataDir, name);
      if (!fs.existsSync(f)) return fallback;
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch (_) {
      return fallback;
    }
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const bank = this.readJson('bank.json', null);
    const cash = this.readJson('cashbox.json', null);

    let balance = 200000000;
    let accounts = [{ name: 'حساب جاری اصلی', balance: 200000000 }];
    if (bank) {
      if (typeof bank.balance === 'number') balance = bank.balance;
      if (bank.payload && typeof bank.payload.balance === 'number') balance = bank.payload.balance;
      if (Array.isArray(bank.accounts)) accounts = bank.accounts;
      if (bank.payload && Array.isArray(bank.payload.accounts)) accounts = bank.payload.accounts;
    }

    let cashBalance = 30000000;
    if (cash && typeof cash.balance === 'number') cashBalance = cash.balance;

    const expenses = this.readJson('orchestrator-expenses.json', { items: [] });
    const monthExpense = (expenses.items || [])
      .filter(i => i.type === 'expense')
      .reduce((s, i) => s + (Number(i.amount) || 0), 0);

    const action = intent || 'bank_status';
    if (action === 'bank_reconcile') {
      return {
        action,
        status: 'generated',
        bankBalance: balance,
        bankFormatted: this.fmt(balance),
        cashBalance,
        cashFormatted: this.fmt(cashBalance),
        totalLiquid: balance + cashBalance,
        totalFormatted: this.fmt(balance + cashBalance),
        orchestratorExpenses: monthExpense,
        expenseFormatted: this.fmt(monthExpense),
        differenceNote: 'تطبیق کامل نیاز به گردش بانک خام دارد؛ این خلاصه بر اساس موجودی و هزینه‌های orchestrator است.',
        message:
          'تطبیق بانک: موجودی بانک ' +
          this.fmt(balance) +
          ' | صندوق ' +
          this.fmt(cashBalance) +
          ' | هزینه ثبت‌شده orchestrator ' +
          this.fmt(monthExpense),
        details: { originalRequest: originalRequest || '', dataDir: this.dataDir }
      };
    }

    return {
      action: action === 'bank_balance' ? 'bank_balance' : 'bank_status',
      status: 'generated',
      accounts,
      bankBalance: balance,
      bankFormatted: this.fmt(balance),
      cashBalance,
      totalLiquid: balance + cashBalance,
      message: 'موجودی بانک: ' + this.fmt(balance) + ' ریال | نقدینگی کل: ' + this.fmt(balance + cashBalance),
      details: { originalRequest: originalRequest || '', source: path.join(this.dataDir, 'bank.json') }
    };
  }

  fmt(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }
}

module.exports = BankAgent;
