'use strict';
/** InvoiceAgent v2 — sales.json واقعی + پیش‌نویس حسابداری پس از صدور */
const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class InvoiceAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'invoice_agent',
      'ایجنت فاکتور',
      ['create_invoice', 'generate_invoice', 'list_invoices', 'invoice_preview'],
      config
    );
    const candidates = [
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(process.cwd(), 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    this.dataDir =
      candidates.find((p) => fs.existsSync(path.join(p, 'sales.json'))) ||
      candidates.find((p) => fs.existsSync(p)) ||
      candidates[0];
    this.salesFile = path.join(this.dataDir, 'sales.json');
  }

  async process(message) {
    const { intent, originalRequest, userId } = message.payload || {};
    const text = originalRequest || '';
    if (intent === 'list_invoices' || /لیست|فهرست|نمایش|همه/.test(text)) {
      return this.listInvoices(text);
    }
    if (intent === 'create_invoice' || intent === 'generate_invoice') {
      return this.createInvoice(text, userId || 'admin');
    }
    return this.listInvoices(text);
  }

  listInvoices(originalRequest) {
    const data = this.loadSales();
    const total = data.invoices.reduce((s, i) => s + i.amount, 0);
    const overdue = data.invoices.filter((i) => /معوق|overdue/i.test(i.status));
    return {
      action: 'list_invoices',
      status: data.fromModule ? 'generated' : 'empty',
      totalCount: data.invoices.length,
      totalAmount: total,
      totalFormatted: this.formatNumber(total),
      overdueCount: overdue.length,
      invoices: data.invoices.slice(0, 50),
      message: data.fromModule
        ? 'لیست فاکتورها: ' + data.invoices.length + ' مورد | جمع ' + this.formatNumber(total) + ' ریال'
        : 'فاکتوری در sales.json پیدا نشد.',
      details: { sourceFile: this.salesFile, originalRequest: originalRequest || '' }
    };
  }

  createInvoice(text, userId) {
    const amount = this.extractAmount(text);
    const customer = this.extractCustomer(text) || 'عمومی';
    const desc = this.extractDescription(text) || 'فاکتور فروش';
    if (!amount || amount <= 0) {
      return {
        action: 'generate_invoice',
        status: 'error',
        message: 'مبلغ فاکتور مشخص نیست. مثال: فاکتور ۵ میلیون برای مشتری آریا صادر کن',
        details: { originalRequest: text }
      };
    }
    const now = new Date();
    const number = 'INV-' + String(Date.now()).slice(-6);
    const record = {
      id: 'inv_' + Date.now().toString(36),
      at: now.toISOString(),
      by: userId,
      deleted: false,
      شماره: number,
      تاریخ: this.toJalaliApprox(now),
      مشتری: customer,
      مبلغ: String(amount),
      وضعیت: 'ثبت‌شده',
      پرداخت: 'نسیه',
      شرح: desc,
      source: 'orchestrator-invoice-agent-v2'
    };
    const save = this.appendInvoice(record);
    return {
      action: 'generate_invoice',
      status: save.success ? 'saved' : 'error',
      record: {
        number,
        amount,
        amountFormatted: this.formatNumber(amount),
        customer,
        description: desc,
        dateFa: record.تاریخ
      },
      saveResult: save,
      accountingHint: {
        note: 'برای سند حسابداری از ایجنت حسابداری با تأیید جداگانه استفاده کنید.',
        suggestedText: 'یک درآمد ' + amount + ' ریالی از فروش به ' + customer + ' ثبت کن'
      },
      message: save.success
        ? 'فاکتور ' + number + ' به مبلغ ' + this.formatNumber(amount) + ' ریال در sales.json ثبت شد.'
        : 'خطا در ثبت فاکتور: ' + (save.error || ''),
      details: { sourceFile: this.salesFile, originalRequest: text }
    };
  }

  loadSales() {
    try {
      if (!fs.existsSync(this.salesFile)) return { fromModule: false, invoices: [] };
      const raw = JSON.parse(fs.readFileSync(this.salesFile, 'utf8'));
      const inv = ((((raw || {}).payload || {}).stores || {}).inv || []).filter((x) => x && !x.deleted);
      const invoices = inv.map((r) => ({
        number: r.شماره || r.number || r.id,
        date: r.تاریخ || '',
        customer: r.مشتری || '',
        amount: this.parseAmount(r.مبلغ || 0),
        amountFormatted: this.formatNumber(this.parseAmount(r.مبلغ || 0)),
        status: r.وضعیت || '',
        payment: r.پرداخت || '',
        description: r.شرح || ''
      }));
      return { fromModule: invoices.length > 0, invoices };
    } catch (e) {
      return { fromModule: false, invoices: [], error: e.message };
    }
  }

  appendInvoice(record) {
    try {
      let raw = {
        version: 1,
        payload: { version: 2, stores: { cust: [], prod: [], inv: [], quote: [], ret: [] } }
      };
      if (fs.existsSync(this.salesFile)) raw = JSON.parse(fs.readFileSync(this.salesFile, 'utf8'));
      if (!raw.payload) raw.payload = {};
      if (!raw.payload.stores) raw.payload.stores = {};
      if (!Array.isArray(raw.payload.stores.inv)) raw.payload.stores.inv = [];
      raw.payload.stores.inv.unshift(record);
      raw.updatedAt = new Date().toISOString();
      raw.updatedBy = record.by || 'admin';
      raw.version = (raw.version || 0) + 1;
      fs.writeFileSync(this.salesFile, JSON.stringify(raw, null, 2), 'utf8');
      return { success: true, total: raw.payload.stores.inv.length, file: this.salesFile };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  extractAmount(text) {
    const t = this.toEnglishDigits(text || '');
    let m = t.match(/(\d+(?:\.\d+)?)\s*میلیون/);
    if (m) return Math.round(parseFloat(m[1]) * 1000000);
    m = t.match(/(\d+(?:\.\d+)?)\s*هزار/);
    if (m) return Math.round(parseFloat(m[1]) * 1000);
    m = t.match(/(\d{4,})/);
    if (m) return parseInt(m[1], 10);
    return 0;
  }
  extractCustomer(text) {
    const m = String(text || '').match(/(?:مشتری|برای)\s+([\u0600-\u06FF\w\s]{2,40}?)(?:\s+صادر|\s+ثبت|$)/);
    return m ? m[1].trim() : '';
  }
  extractDescription(text) {
    let t = String(text || '');
    t = t.replace(/فاکتور|صورتحساب|صادر\s*کن|ثبت\s*کن|بساز/g, ' ');
    t = t.replace(/\d+[\d,۰-۹]*\s*(میلیون|هزار)?\s*(تومان|ریال)?/g, ' ');
    t = t.replace(/(?:مشتری|برای)\s+[\u0600-\u06FF\w\s]{2,40}/g, ' ');
    return t.replace(/\s+/g, ' ').trim().slice(0, 120);
  }
  toJalaliApprox(d) {
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian').format(d);
    } catch (_) {
      return d.toISOString().slice(0, 10);
    }
  }
  parseAmount(v) {
    if (typeof v === 'number') return v;
    const s = String(v || '')
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/,/g, '')
      .replace(/[^\d.-]/g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }
  toEnglishDigits(str) {
    return String(str || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  }
  formatNumber(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }
}

module.exports = InvoiceAgent;
