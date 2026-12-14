'use strict';

const fs = require('fs');
const path = require('path');
const BaseAgent = require('./BaseAgent');
const { appendExpenseVoucher, appendIncomeVoucher } = require('./AccountingJournalMixin');
const { appendDraft, assertDataRoot } = require('../lib/ModuleData');

class AccountingAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'accounting_agent',
      'ایجنت حسابداری (AI)',
      ['register_expense', 'register_income', 'generate_invoice', 'journal_entry'],
      config
    );
    this.dataDir = assertDataRoot();
    this.expensesFile = path.join(this.dataDir, 'orchestrator-expenses.json');
    this.accountingFile = path.join(this.dataDir, 'accounting.json');
  }

  async process(message) {
    const payload = message.payload || {};
    const intent = payload.intent || 'register_expense';
    const text = payload.originalRequest || '';
    const userId = payload.userId || 'admin';

    if (intent === 'register_income') return this.registerIncome(text, userId);
    if (intent === 'journal_entry') return this.registerExpense(text, userId);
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
      if (amount > 0) journalResult = appendExpenseVoucher({ amount, description, userId });
    } catch (e) {
      journalResult = { success: false, error: e.message };
    }
    let draftResult = { success: false };
    try {
      draftResult = appendDraft({
        module: 'accounting',
        kind: 'expense_voucher',
        amount,
        description,
        userId,
        sourceId: record.id,
        voucherId: journalResult.voucherId || null,
        status: journalResult.success ? 'posted_temp' : 'draft'
      });
    } catch (e) {
      draftResult = { success: false, error: e.message };
    }
    return {
      action: 'register_expense',
      status: amount > 0 && orchSave.success ? 'saved' : 'error',
      confidence,
      record,
      saveResult: {
        orchestrator: orchSave,
        accountingModule: journalResult,
        draft: draftResult
      },
      message:
        amount > 0
          ? 'هزینه به مبلغ ' +
            record.amountFormatted +
            ' ریال ثبت شد' +
            (journalResult.success ? ' و سند حسابداری موقت صادر شد.' : '.') +
            ' (اطمینان: ' +
            Math.round(confidence * 100) +
            '٪)'
          : 'مبلغ معتبر استخراج نشد.',
      moduleTarget: 'accounting.html'
    };
  }

  registerIncome(text, userId) {
    const amount = this.extractAmount(text);
    const description = this.extractDescription(text) || 'درآمد';
    const confidence = this.estimateConfidence(text, amount, description);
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
      confidence,
      moduleTarget: 'accounting',
      createdAt: now.toISOString()
    };
    const orchSave = this.saveExpenseRecord(record);
    let journalResult = { success: false };
    try {
      if (amount > 0) journalResult = appendIncomeVoucher({ amount, description, userId });
    } catch (e) {
      journalResult = { success: false, error: e.message };
    }
    try {
      appendDraft({
        module: 'accounting',
        kind: 'income_voucher',
        amount,
        description,
        userId,
        sourceId: record.id,
        voucherId: journalResult.voucherId || null,
        status: journalResult.success ? 'posted_temp' : 'draft'
      });
    } catch (_) {}
    return {
      action: 'register_income',
      status: amount > 0 && orchSave.success ? 'saved' : 'error',
      confidence,
      record,
      saveResult: { orchestrator: orchSave, accountingModule: journalResult },
      message:
        amount > 0
          ? 'درآمد به مبلغ ' +
            record.amountFormatted +
            ' ریال ثبت شد' +
            (journalResult.success ? ' و سند حسابداری موقت صادر شد.' : '.')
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
      return { success: true, filePath: this.expensesFile, totalItems: data.items.length };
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
    t = t.replace(/هزینه|درآمد|خرج|ثبت\s*کن|بزن|اضافه\s*کن/g, ' ');
    t = t.replace(/\d+([.,]\d+)?\s*(میلیون|هزار)?\s*(تومان|ریال)?/g, ' ');
    t = t.replace(/تومانی|ریالی/g, ' ');
    t = t.replace(/برای\s+/g, ' ');
    t = t.replace(/\s+/g, ' ').trim();
    const m = t.match(/(خرید.+|پرداخت.+|فروش.+)$/);
    if (m) t = m[1];
    return (t || 'ثبت عمومی').slice(0, 80);
  }

  estimateConfidence(text, amount, description) {
    let c = 0.55;
    if (amount > 0) c += 0.25;
    if (description && description !== 'ثبت عمومی' && description.length > 3) c += 0.15;
    if (/(ثبت|هزینه|درآمد|خرید)/.test(String(text || ''))) c += 0.05;
    return Math.min(0.99, Math.round(c * 100) / 100);
  }
}

module.exports = AccountingAgent;
