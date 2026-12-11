const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class TaxComplianceAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'tax_compliance_agent',
      'ایجنت رعایت مالیات',
      ['check_tax', 'calculate_vat', 'tax_declaration_preview', 'tax_compliance_check', 'vat_report'],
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
    this.purchaseFile = path.join(this.dataDir, 'purchase.json');
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const text = (originalRequest || '').toLowerCase();

    const VAT_RATE = 0.09;
    const CORPORATE_TAX = 0.25;

    const sales = this.loadSalesTotals();
    const purchase = this.loadPurchaseTotals();

    // اگر کاربر مبلغ صریح گفته باشد، همان مبناست؛ وگرنه جمع فاکتورهای فروش
    const explicit = this.extractAmount(originalRequest);
    const salesBase = explicit > 0 ? explicit : sales.totalSales;
    const purchaseBase = purchase.totalPurchase;

    const outputVat = Math.round(salesBase * VAT_RATE);
    const inputVat = Math.round(purchaseBase * VAT_RATE);
    const netVat = outputVat - inputVat;

    if (intent === 'tax_declaration_preview' || /اظهارنامه/.test(text)) {
      const estimatedProfit = Math.max(0, salesBase - purchaseBase);
      const corporate = Math.round(estimatedProfit * CORPORATE_TAX);
      return {
        action: 'tax_declaration_preview',
        status: sales.fromModule || purchase.fromModule ? 'preview' : 'empty',
        period: 'دوره جاری',
        salesBase,
        salesFormatted: this.formatNumber(salesBase),
        purchaseBase,
        purchaseFormatted: this.formatNumber(purchaseBase),
        estimatedVat: netVat,
        estimatedVatFormatted: this.formatNumber(netVat),
        estimatedCorporateTax: corporate,
        estimatedCorporateTaxFormatted: this.formatNumber(corporate),
        message: 'پیش‌نمایش اظهارنامه بر اساس فروش و خرید واقعی آماده شد.',
        details: {
          salesFile: this.salesFile,
          purchaseFile: this.purchaseFile,
          invoiceCount: sales.invoiceCount,
          purchaseOrderCount: purchase.orderCount,
          originalRequest: originalRequest || ''
        }
      };
    }

    if (intent === 'calculate_vat' || /ارزش\s*افزوده|vat/.test(text)) {
      return {
        action: 'calculate_vat',
        status: sales.fromModule || explicit > 0 ? 'calculated' : 'empty',
        period: 'ماه جاری',
        vatRate: '۹٪',
        baseAmount: salesBase,
        baseFormatted: this.formatNumber(salesBase),
        outputVat,
        outputVatFormatted: this.formatNumber(outputVat),
        inputVat,
        inputVatFormatted: this.formatNumber(inputVat),
        vatAmount: netVat,
        vatFormatted: this.formatNumber(netVat),
        totalWithVat: salesBase + outputVat,
        totalFormatted: this.formatNumber(salesBase + outputVat),
        message: sales.fromModule || explicit > 0
          ? ('مالیات ارزش افزوده خالص: ' + this.formatNumber(netVat) + ' ریال (خروجی ' + this.formatNumber(outputVat) + ' − ورودی ' + this.formatNumber(inputVat) + ')')
          : 'داده فروش برای محاسبه VAT پیدا نشد.',
        details: {
          source: explicit > 0 ? 'explicit_amount' : 'sales.json + purchase.json',
          salesFile: this.salesFile,
          purchaseFile: this.purchaseFile,
          invoiceCount: sales.invoiceCount,
          note: 'نرخ ۹٪. VAT خالص = VAT فروش − VAT خرید.',
          originalRequest: originalRequest || ''
        }
      };
    }

    return {
      action: intent || 'check_tax',
      status: sales.fromModule || purchase.fromModule ? 'calculated' : 'empty',
      period: 'ماه جاری',
      vatRate: '۹٪',
      salesBase,
      salesFormatted: this.formatNumber(salesBase),
      purchaseBase,
      purchaseFormatted: this.formatNumber(purchaseBase),
      estimatedVat: netVat,
      estimatedVatFormatted: this.formatNumber(netVat),
      outputVat,
      inputVat,
      complianceStatus: netVat >= 0 ? 'بدهی مالیاتی تقریبی' : 'اعتبار مالیاتی تقریبی',
      message: 'بررسی مالیات انجام شد. VAT خالص: ' + this.formatNumber(netVat) + ' ریال',
      details: {
        salesFile: this.salesFile,
        purchaseFile: this.purchaseFile,
        invoiceCount: sales.invoiceCount,
        note: 'بر اساس جمع فاکتورهای فروش و سفارش/رسید خرید.',
        originalRequest: originalRequest || ''
      }
    };
  }

  loadSalesTotals() {
    try {
      if (!fs.existsSync(this.salesFile)) {
        return { fromModule: false, totalSales: 0, invoiceCount: 0 };
      }
      const raw = JSON.parse(fs.readFileSync(this.salesFile, 'utf8'));
      const inv = ((((raw || {}).payload || {}).stores || {}).inv || []).filter(x => x && !x.deleted);
      let total = 0;
      for (const row of inv) {
        total += this.parseAmount(row['مبلغ'] || row.amount || 0);
      }
      return { fromModule: inv.length > 0, totalSales: total, invoiceCount: inv.length };
    } catch (e) {
      return { fromModule: false, totalSales: 0, invoiceCount: 0, error: e.message };
    }
  }

  loadPurchaseTotals() {
    try {
      if (!fs.existsSync(this.purchaseFile)) {
        return { fromModule: false, totalPurchase: 0, orderCount: 0 };
      }
      const raw = JSON.parse(fs.readFileSync(this.purchaseFile, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};
      // اولویت با رسید خرید؛ اگر نبود از سفارش‌ها
      const prec = (stores.prec || []).filter(x => x && !x.deleted);
      const po = (stores.po || []).filter(x => x && !x.deleted);
      const rows = prec.length ? prec : po;
      let total = 0;
      for (const row of rows) {
        total += this.parseAmount(row['مبلغ'] || row.amount || 0);
      }
      return { fromModule: rows.length > 0, totalPurchase: total, orderCount: rows.length };
    } catch (e) {
      return { fromModule: false, totalPurchase: 0, orderCount: 0, error: e.message };
    }
  }

  extractAmount(text) {
    const t = this.toEnglishDigits(text || '');
    let m = t.match(/(\d+(?:\.\d+)?)\s*میلیون/);
    if (m) return Math.round(parseFloat(m[1]) * 1000000);
    m = t.match(/(\d+(?:\.\d+)?)\s*هزار/);
    if (m) return Math.round(parseFloat(m[1]) * 1000);
    m = t.match(/(\d{5,})/);
    if (m) return parseInt(m[1], 10);
    return 0;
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

  toEnglishDigits(str) {
    return String(str || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  }

  formatNumber(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }
}

module.exports = TaxComplianceAgent;
