'use strict';

const fs = require('fs');
const path = require('path');
const BaseAgent = require('./BaseAgent');
const { appendExpenseVoucher } = require('./AccountingJournalMixin');

/**
 * AccountingAgent - ثبت هزینه/درآمد + ذخیره orchestrator + voucher در accounting.json
 */
class AccountingAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'accounting_agent',
      'ایجنت حسابداری (AI)',
      ['register_expense', 'register_income', 'generate_invoice', 'journal_entry'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    this.dataDir = candidates.find((p) => fs.existsSync(p)) || candidates[0];
    this.expensesFile = path.join(this.dataDir, 'orchestrator-expenses.json');
    this.accountingFile = path.join(this.dataDir, 'accounting.json');

    console.log('[AccountingAgent] dataDir =', this.dataDir);
    console.log('[AccountingAgent] accountingFile exists =', fs.existsSync(this.accountingFile));
  }

  async process(message) {
    const payload = message.payload || {};
    const intent = payload.intent || 'register_expense';
    const text = payload.originalRequest || '';
    const userId = payload.userId || 'admin';

    if (intent === 'register_income') {
      return this.registerIncome(text, userId);
    }
    if (intent === 'journal_entry') {
      return this.registerExpense(text, userId);
    }
    // generate_invoice در InvoiceAgent اصلی است؛ اینجا فقط fallback ساده
    if (intent === 'generate_invoice') {
      return {
        action: 'generate_invoice',
        status: 'redirect',
        message: 'برای صدور فاکتور از ایجنت فاکتور استفاده کنید.',
        details: { originalRequest: text }
      };
    }
    return this.registerExpense(text, userId);
  }

  registerExpense(text, userId) {
    const amount = this.extractAmount(text);
    const description = this.extractDescription(text);
    const confidence = this.estimateConfidence(text, amount, description);

    const now = new Date();
    const record = {
      id: 'acc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      type: 'expense',
      amount,
      amountFormatted: this.formatAmount(amount),
      description,
      date: now.toISOString(),
      dateFa: this.getPersianDate(now),
      status: 'confirmed',
      source: 'orchestrator-accounting-agent-ai',
      userId,
      confidence,
      moduleTarget: 'accounting',
      createdAt: now.toISOString()
    };

    const orchSave = this.saveExpenseRecord(record);
    let journalResult = { success: false };
    try {
      if (amount > 0) {
        journalResult = appendExpenseVoucher({
          amount,
          description,
          userId
        });
      }
    } catch (e) {
      journalResult = { success: false, error: e.message };
    }

    // سازگاری با خروجی قبلی accountingModule
    const accountingModule = journalResult.success
      ? {
          success: true,
          filePath: journalResult.file || this.accountingFile,
          totalInModule: journalResult.totalVouchers || 0,
          voucherCount: journalResult.totalVouchers || 0,
          voucherId: journalResult.voucherId || record.id
        }
      : { success: false, error: journalResult.error || 'journal_failed' };

    const reasoning = [
      '۱. دریافت درخواست کاربر',
      '۲. نوع عملیات: هزینه',
      '۳. مبلغ استخراج‌شده: ' + amount,
      '۴. شرح استخراج‌شده: ' + description,
      '۵. سطح اطمینان: ' + Math.round(confidence * 100) + '٪',
      orchSave.success
        ? '۶. ذخیره در orchestrator-expenses.json موفق'
        : '۶. ذخیره orchestrator ناموفق',
      accountingModule.success
        ? '۷. اتصال به accounting.json موفق'
        : '۷. اتصال به accounting.json ناموفق'
    ];

    return {
      action: 'register_expense',
      status: amount > 0 && orchSave.success ? 'saved' : 'error',
      confidence,
      reasoning,
      record,
      saveResult: {
        orchestrator: orchSave,
        accountingModule
      },
      message:
        amount > 0
          ? 'هزینه به مبلغ ' + record.amountFormatted + ' ریال ثبت شد. (اطمینان: ' + Math.round(confidence * 100) + '٪)'
          : 'مبلغ معتبر استخراج نشد.',
      moduleTarget: 'accounting.html'
    };
  }

  registerIncome(text, userId) {
    const amount = this.extractAmount(text);
    const description = this.extractDescription(text) || 'درآمد';
    const now = new Date();
    const record = {
      id: 'acc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      type: 'income',
      amount,
      amountFormatted: this.formatAmount(amount),
      description,
      date: now.toISOString(),
      dateFa: this.getPersianDate(now),
      status: 'confirmed',
      source: 'orchestrator-accounting-agent-ai',
      userId,
      moduleTarget: 'accounting',
      createdAt: now.toISOString()
    };
    const orchSave = this.saveExpenseRecord(record);
    return {
      action: 'register_income',
      status: orchSave.success ? 'saved' : 'error',
      record,
      saveResult: { orchestrator: orchSave },
      message:
        amount > 0
          ? 'درآمد به مبلغ ' + record.amountFormatted + ' ریال ثبت شد.'
          : 'مبلغ معتبر استخراج نشد.'
    };
  }

  saveExpenseRecord(record) {
    try {
      if (!fs.existsSync(this.dataDir)) fs.mkdirSync(this.dataDir, { recursive: true });
      let data = { version: 1, items: [] };
      if (fs.existsSync(this.expensesFile)) {
        data = JSON.parse(fs.readFileSync(this.expensesFile, 'utf8'));
      }
      data.items = data.items || [];
      data.items.unshift(record);
      data.updatedAt = new Date().toISOString();
      data.version = (data.version || 0) + 1;
      fs.writeFileSync(this.expensesFile, JSON.stringify(data, null, 2), 'utf8');
      return {
        success: true,
        filePath: this.expensesFile,
        totalItems: data.items.length
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  extractAmount(text) {
    let t = this.toEnglishDigits(String(text || ''));
    let m = t.match(/(\d+(?:[.,]\d+)?)\s*میلیون/);
    if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e6);
    m = t.match(/(\d+(?:[.,]\d+)?)\s*هزار/);
    if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e3);
    m = t.match(/(\d{4,})/);
    if (m) return parseInt(m[1], 10);
    return 0;
  }

  extractDescription(text) {
    let t = String(text || '');
    t = this.toEnglishDigits(t);
    t = t.replace(/یک\s*/g, ' ');
    t = t.replace(/هزینه|خرج|ثبت\s*کن|بزن|اضافه\s*کن/g, ' ');
    t = t.replace(/\d+([.,]\d+)?\s*(میلیون|هزار)?\s*(تومان|ریال)?/g, ' ');
    t = t.replace(/[۰-۹]+([.,][۰-۹]+)?\s*(میلیون|هزار)?\s*(تومان|ریال)?/g, ' ');
    t = t.replace(/تومانی|ریالی/g, ' ');
    t = t.replace(/برای\s+/g, ' ');
    t = t.replace(/\s+/g, ' ').trim();
    const m = t.match(/(خرید.+|پرداخت.+)$/);
    if (m) t = m[1];
    return (t || 'هزینه عمومی').slice(0, 80);
  }

  estimateConfidence(text, amount, description) {
    let c = 0.55;
    if (amount > 0) c += 0.25;
    if (description && description !== 'هزینه عمومی' && description.length > 3) c += 0.15;
    if (/(ثبت|هزینه|خرید)/.test(String(text || ''))) c += 0.05;
    return Math.min(0.99, Math.round(c * 100) / 100);
  }

  toEnglishDigits(str) {
    const persian = '۰۱۲۳۴۵۶۷۸۹';
    const arabic = '٠١٢٣٤٥٦٧٨٩';
    return String(str || '').replace(/[۰-۹٠-٩]/g, (d) => {
      const i = persian.indexOf(d);
      if (i >= 0) return String(i);
      const j = arabic.indexOf(d);
      return j >= 0 ? String(j) : d;
    });
  }

  formatAmount(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }

  getPersianDate(date = new Date()) {
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(date);
    } catch (_) {
      return date.toISOString().slice(0, 10);
    }
  }
}

module.exports = AccountingAgent;
