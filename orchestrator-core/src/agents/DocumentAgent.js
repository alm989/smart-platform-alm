const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

/**
 * DocumentAgent
 * - استخراج ساخت‌یافته از متن فاکتور/سند (بدون OCR باینری؛ ورودی متنی)
 * - ذخیره پیش‌نویس در orchestrator-documents.json
 */
class DocumentAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'document_agent',
      'ایجنت اسناد',
      ['extract_document', 'ocr_invoice', 'document_summary', 'classify_document'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    this.dataDir = candidates.find(p => fs.existsSync(p)) || candidates[0];
    this.file = path.join(this.dataDir, 'orchestrator-documents.json');
  }

  async process(message) {
    const { intent, originalRequest, userId } = message.payload || {};
    const text = originalRequest || '';

    const classification = this.classify(text);
    const extracted = this.extractFields(text);

    const record = {
      id: 'doc_' + Date.now().toString(36),
      createdAt: new Date().toISOString(),
      userId: userId || 'admin',
      type: classification.type,
      confidence: classification.confidence,
      extracted,
      sourceTextPreview: String(text).slice(0, 240),
      note: 'OCR تصویر واقعی نیاز به موتور جدا دارد؛ این نسخه از متن ورودی استخراج می‌کند.'
    };

    const saved = this.append(record);

    return {
      action: intent || 'document_summary',
      status: 'extracted',
      classification,
      extracted,
      documentId: record.id,
      saveResult: saved,
      message:
        'سند به‌عنوان «' +
        classification.type +
        '» شناسایی شد. مبلغ: ' +
        this.formatNumber(extracted.amount || 0) +
        (extracted.party ? ' | طرف: ' + extracted.party : ''),
      details: {
        file: this.file,
        originalRequest: text,
        ocr: false
      }
    };
  }

  classify(text) {
    const t = String(text || '');
    if (/(فاکتور|صورتحساب|invoice|\bINV[- ]?\d+)/i.test(t)) return { type: 'invoice', confidence: 0.9 };
    if (/(رسید|قبض)/.test(t)) return { type: 'receipt', confidence: 0.85 };
    if (/(قرارداد)/.test(t)) return { type: 'contract', confidence: 0.8 };
    if (/(هزینه|خرج)/.test(t)) return { type: 'expense_note', confidence: 0.75 };
    return { type: 'general_document', confidence: 0.5 };
  }

  extractFields(text) {
    const t = this.toEnglishDigits(String(text || ''));
    let amount = 0;
    let m = t.match(/(\d+(?:[.,]\d+)?)\s*میلیون/);
    if (m) amount = Math.round(parseFloat(m[1].replace(',', '.')) * 1e6);
    else {
      m = t.match(/(?:مبلغ|جمع|total)[:\s]*([\d,]+)/i);
      if (m) amount = this.parseAmount(m[1]);
      else {
        m = t.match(/(\d{5,})/);
        if (m) amount = parseInt(m[1], 10);
      }
    }

    const party = this.extractParty(t);
    const dateMatch = t.match(/(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}|\d{3,4}[\/]\d{1,2}[\/]\d{1,2})/);
    const numberMatch =
      t.match(/\b(INV[- ]?\d+)\b/i) ||
      t.match(/(?:شماره|فاکتور)[:\s#]*([A-Za-z0-9\-]+)/i);

    return {
      amount,
      amountFormatted: this.formatNumber(amount),
      party,
      date: dateMatch ? dateMatch[1] : '',
      documentNumber: numberMatch ? numberMatch[1].replace(/\s+/g, '') : '',
      currency: /ریال|تومان/.test(t) ? (/تومان/.test(t) ? 'IRT' : 'IRR') : 'IRR'
    };
  }

  /**
   * فقط نام طرف — حداکثر ۳ واژه، توقف قبل از مبلغ/تاریخ/شماره
   */
  extractParty(t) {
    const stop = /(?:مبلغ|جمع|تاریخ|شماره|ریال|تومان|فاکتور|total|date|amount)/i;
    let m = t.match(/(?:مشتری|خریدار|فروشنده|طرف)[:\s]+(.+)$/i);
    if (!m) return '';
    let rest = m[1].trim();
    const cut = rest.search(stop);
    if (cut >= 0) rest = rest.slice(0, cut).trim();
    rest = rest.replace(/[\d.,\/\-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const words = rest.split(/\s+/).filter(Boolean).slice(0, 3);
    return words.join(' ');
  }

  append(record) {
    try {
      let data = { version: 1, items: [] };
      if (fs.existsSync(this.file)) data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      data.items = data.items || [];
      data.items.unshift(record);
      data.updatedAt = new Date().toISOString();
      fs.writeFileSync(this.file, JSON.stringify(data, null, 2), 'utf8');
      return { success: true, total: data.items.length };
    } catch (e) {
      return { success: false, error: e.message };
    }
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

  parseAmount(v) {
    const s = String(v || '').replace(/,/g, '').replace(/[^\d.-]/g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  formatNumber(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }
}

module.exports = DocumentAgent;
