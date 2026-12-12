const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class CashFlowAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'cashflow_agent',
      'ایجنت جریان نقدینگی',
      ['cashflow_report', 'cash_position', 'liquidity_check', 'forecast_cash'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'data', 'modules')
    ];

    this.dataDir =
      candidates.find(p => fs.existsSync(path.join(p, 'bank.json'))) ||
      candidates.find(p => fs.existsSync(path.join(p, 'cashbox.json'))) ||
      candidates.find(p => fs.existsSync(path.join(p, 'accounting.json'))) ||
      candidates.find(p => fs.existsSync(p)) ||
      candidates[0];

    this.bankFile = path.join(this.dataDir, 'bank.json');
    this.cashboxFile = path.join(this.dataDir, 'cashbox.json');
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const bank = this.loadBank();
    const cash = this.loadCashbox();

    const totalInflow = bank.recvSum + cash.inSum;
    const totalOutflow = bank.paySum + cash.outSum;
    const bankBalance = bank.recvSum - bank.paySum + bank.opening;
    const cashBalance = cash.inSum - cash.outSum + cash.opening;
    const closingBalance = bankBalance + cashBalance;

    const fromModule = bank.fromModule || cash.fromModule;

    return {
      action: intent || 'cashflow_report',
      status: fromModule ? 'generated' : 'empty',
      period: 'دوره جاری',
      summary: {
        bankInflow: bank.recvSum,
        bankOutflow: bank.paySum,
        bankBalance,
        cashInflow: cash.inSum,
        cashOutflow: cash.outSum,
        cashBalance,
        totalInflow,
        totalOutflow,
        closingBalance,
        bankInflowFormatted: this.formatNumber(bank.recvSum),
        bankOutflowFormatted: this.formatNumber(bank.paySum),
        bankBalanceFormatted: this.formatNumber(bankBalance),
        cashInflowFormatted: this.formatNumber(cash.inSum),
        cashOutflowFormatted: this.formatNumber(cash.outSum),
        cashBalanceFormatted: this.formatNumber(cashBalance),
        inflowFormatted: this.formatNumber(totalInflow),
        outflowFormatted: this.formatNumber(totalOutflow),
        closingFormatted: this.formatNumber(closingBalance)
      },
      bank: {
        recvCount: bank.recvCount,
        payCount: bank.payCount,
        recentRecv: bank.recentRecv
      },
      cashbox: {
        inCount: cash.inCount,
        outCount: cash.outCount,
        recentIn: cash.recentIn
      },
      message: fromModule
        ? ('جریان نقدینگی: موجودی کل ' + this.formatNumber(closingBalance) + ' ریال (بانک ' + this.formatNumber(bankBalance) + ' + صندوق ' + this.formatNumber(cashBalance) + ')')
        : 'داده بانک/صندوق برای گزارش نقدینگی پیدا نشد.',
      details: {
        bankFile: this.bankFile,
        cashboxFile: this.cashboxFile,
        note: 'ورودی/خروجی از stores.recv/pay و cin/cout خوانده شد.',
        originalRequest: originalRequest || ''
      }
    };
  }

  loadBank() {
    const empty = {
      fromModule: false,
      opening: 0,
      recvSum: 0,
      paySum: 0,
      recvCount: 0,
      payCount: 0,
      recentRecv: []
    };
    try {
      if (!fs.existsSync(this.bankFile)) return empty;
      const raw = JSON.parse(fs.readFileSync(this.bankFile, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};
      const banks = (stores.banks || []).filter(x => x && !x.deleted);
      const recv = (stores.recv || []).filter(x => x && !x.deleted);
      const pay = (stores.pay || []).filter(x => x && !x.deleted);

      let opening = 0;
      for (const b of banks) {
        opening += this.parseAmount(b['مانده اولیه'] || b.opening || 0);
      }

      let recvSum = 0;
      const recentRecv = [];
      for (const r of recv) {
        const amount = this.parseAmount(r['مبلغ'] || r.amount || 0);
        recvSum += amount;
        recentRecv.push({
          id: r.id,
          amount,
          amountFormatted: this.formatNumber(amount),
          date: r['تاریخ'] || r.date || '',
          bank: r['بانک'] || '',
          party: r['طرف حساب'] || '',
          status: r['وضعیت'] || ''
        });
      }

      let paySum = 0;
      for (const p of pay) {
        paySum += this.parseAmount(p['مبلغ'] || p.amount || 0);
      }

      return {
        fromModule: banks.length > 0 || recv.length > 0 || pay.length > 0,
        opening,
        recvSum,
        paySum,
        recvCount: recv.length,
        payCount: pay.length,
        recentRecv: recentRecv.slice(0, 5)
      };
    } catch (e) {
      return { ...empty, error: e.message };
    }
  }

  loadCashbox() {
    const empty = {
      fromModule: false,
      opening: 0,
      inSum: 0,
      outSum: 0,
      inCount: 0,
      outCount: 0,
      recentIn: []
    };
    try {
      if (!fs.existsSync(this.cashboxFile)) return empty;
      const raw = JSON.parse(fs.readFileSync(this.cashboxFile, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};
      const funds = (stores.funds || []).filter(x => x && !x.deleted);
      const cin = (stores.cin || []).filter(x => x && !x.deleted);
      const cout = (stores.cout || []).filter(x => x && !x.deleted);

      let opening = 0;
      for (const f of funds) {
        opening += this.parseAmount(f['مانده اولیه'] || f.opening || 0);
      }

      let inSum = 0;
      const recentIn = [];
      for (const r of cin) {
        const amount = this.parseAmount(r['مبلغ'] || r.amount || 0);
        inSum += amount;
        recentIn.push({
          id: r.id,
          amount,
          amountFormatted: this.formatNumber(amount),
          date: r['تاریخ'] || r.date || '',
          fund: r['صندوق'] || '',
          party: r['طرف حساب'] || '',
          tool: r['ابزار'] || ''
        });
      }

      let outSum = 0;
      for (const o of cout) {
        outSum += this.parseAmount(o['مبلغ'] || o.amount || 0);
      }

      return {
        fromModule: funds.length > 0 || cin.length > 0 || cout.length > 0,
        opening,
        inSum,
        outSum,
        inCount: cin.length,
        outCount: cout.length,
        recentIn: recentIn.slice(0, 5)
      };
    } catch (e) {
      return { ...empty, error: e.message };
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

module.exports = CashFlowAgent;
