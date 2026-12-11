const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class PurchaseAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'purchase_agent',
      'ایجنت خرید',
      ['purchase_report', 'supplier_status', 'open_orders', 'purchase_receipts'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'data', 'modules')
    ];

    this.dataDir =
      candidates.find(p => fs.existsSync(path.join(p, 'purchase.json'))) ||
      candidates.find(p => fs.existsSync(path.join(p, 'accounting.json'))) ||
      candidates.find(p => fs.existsSync(p)) ||
      candidates[0];

    this.purchaseFile = path.join(this.dataDir, 'purchase.json');
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const data = this.loadPurchase();

    const openOrders = data.orders.filter(o => o.status === 'open');
    const totalOpen = openOrders.reduce((s, o) => s + o.amount, 0);
    const totalReceived = data.receipts.reduce((s, r) => s + r.amount, 0);

    return {
      action: intent || 'purchase_report',
      status: data.fromModule ? 'generated' : 'empty',
      supplierCount: data.suppliers.length,
      orderCount: data.orders.length,
      openOrderCount: openOrders.length,
      receiptCount: data.receipts.length,
      totalOpenAmount: totalOpen,
      totalOpenFormatted: this.formatNumber(totalOpen),
      totalReceivedAmount: totalReceived,
      totalReceivedFormatted: this.formatNumber(totalReceived),
      suppliers: data.suppliers,
      orders: data.orders,
      openOrders,
      receipts: data.receipts,
      message: data.fromModule
        ? ('گزارش خرید: ' + openOrders.length + ' سفارش باز به مبلغ ' + this.formatNumber(totalOpen) + ' ریال')
        : 'ماژول خرید خالی است.',
      details: {
        sourceFile: this.purchaseFile,
        note: data.fromModule
          ? 'داده از purchase.json (sup/po/prec) خوانده شد.'
          : 'stores خالی است.',
        originalRequest: originalRequest || ''
      }
    };
  }

  loadPurchase() {
    try {
      if (!fs.existsSync(this.purchaseFile)) {
        return { fromModule: false, suppliers: [], orders: [], receipts: [] };
      }

      const raw = JSON.parse(fs.readFileSync(this.purchaseFile, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};

      const suppliers = (stores.sup || [])
        .filter(x => x && !x.deleted)
        .map(s => ({
          code: s['کد'] || s.code || s.id,
          name: s['نام'] || s.name || '',
          city: s['شهر'] || '',
          phone: s['تلفن'] || '',
          credit: this.parseAmount(s['اعتبار'] || 0),
          status: s['وضعیت'] || ''
        }));

      const orders = (stores.po || [])
        .filter(x => x && !x.deleted)
        .map(o => {
          const statusRaw = String(o['وضعیت'] || o.status || '');
          const isOpen = /باز|open|در جریان|ثبت/i.test(statusRaw) && !/دریافت|بسته|لغو|canceled/i.test(statusRaw);
          return {
            number: o['شماره سفارش'] || o.number || o.id,
            date: o['تاریخ'] || '',
            supplier: o['تأمین‌کننده'] || o.supplier || '',
            item: o['کالا'] || '',
            qty: this.parseAmount(o['تعداد'] || 0),
            amount: this.parseAmount(o['مبلغ'] || 0),
            amountFormatted: this.formatNumber(this.parseAmount(o['مبلغ'] || 0)),
            status: isOpen ? 'open' : 'closed',
            statusRaw,
            due: o['موعد'] || ''
          };
        });

      const receipts = (stores.prec || [])
        .filter(x => x && !x.deleted)
        .map(r => ({
          number: r['شماره رسید'] || r.number || r.id,
          date: r['تاریخ'] || '',
          order: r['شماره سفارش'] || '',
          supplier: r['تأمین‌کننده'] || '',
          item: r['کالا'] || '',
          qty: this.parseAmount(r['تعداد'] || 0),
          amount: this.parseAmount(r['مبلغ'] || 0),
          amountFormatted: this.formatNumber(this.parseAmount(r['مبلغ'] || 0)),
          status: r['وضعیت'] || ''
        }));

      return {
        fromModule: suppliers.length > 0 || orders.length > 0 || receipts.length > 0,
        suppliers,
        orders,
        receipts
      };
    } catch (e) {
      return { fromModule: false, suppliers: [], orders: [], receipts: [], error: e.message };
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

module.exports = PurchaseAgent;
