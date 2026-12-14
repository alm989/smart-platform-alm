'use strict';
/**
 * PurchaseAgent v2 — خواندن/گزارش خرید واقعی + پیوند انبار
 */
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
    this.dataDir = this.resolveDataDir();
    this.purchaseFile = path.join(this.dataDir, 'purchase.json');
    this.warehouseFile = path.join(this.dataDir, 'warehouse.json');
  }

  resolveDataDir() {
    const c = [
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(process.cwd(), 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    return c.find((p) => fs.existsSync(p)) || c[0];
  }

  loadStores() {
    try {
      if (!fs.existsSync(this.purchaseFile)) {
        return { fromModule: false, po: [], prec: [], sup: [] };
      }
      const raw = JSON.parse(fs.readFileSync(this.purchaseFile, 'utf8'));
      const stores = (raw.payload && raw.payload.stores) || {};
      return {
        fromModule: true,
        po: (stores.po || []).filter((x) => x && !x.deleted),
        prec: (stores.prec || []).filter((x) => x && !x.deleted),
        sup: (stores.sup || stores.supplier || []).filter((x) => x && !x.deleted)
      };
    } catch (e) {
      return { fromModule: false, po: [], prec: [], sup: [], error: e.message };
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

  fmt(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }

  mapOrder(row) {
    return {
      id: row.id || row['شماره'] || '',
      number: row['شماره'] || row.number || row.id,
      supplier: row['تأمین‌کننده'] || row['تامین‌کننده'] || row.supplier || '',
      amount: this.parseAmount(row['مبلغ'] || row.amount || 0),
      amountFormatted: this.fmt(this.parseAmount(row['مبلغ'] || row.amount || 0)),
      status: row['وضعیت'] || row.status || '',
      date: row['تاریخ'] || row.at || ''
    };
  }

  warehouseSkuCount() {
    try {
      if (!fs.existsSync(this.warehouseFile)) return 0;
      const raw = JSON.parse(fs.readFileSync(this.warehouseFile, 'utf8'));
      const stores = (raw.payload && raw.payload.stores) || {};
      const arr = stores.item || stores.items || stores.prod || [];
      return arr.filter((x) => x && !x.deleted).length;
    } catch (_) {
      return 0;
    }
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const st = this.loadStores();
    const orders = st.po.map((r) => this.mapOrder(r));
    const receipts = st.prec.map((r) => this.mapOrder(r));
    const totalPo = orders.reduce((s, o) => s + o.amount, 0);
    const totalRec = receipts.reduce((s, o) => s + o.amount, 0);
    const sku = this.warehouseSkuCount();

    if (intent === 'open_orders') {
      return {
        action: 'open_orders',
        status: st.fromModule ? 'generated' : 'empty',
        orders,
        totalAmount: totalPo,
        totalFormatted: this.fmt(totalPo),
        message: 'سفارش‌های خرید: ' + orders.length + ' | جمع ' + this.fmt(totalPo),
        details: { purchaseFile: this.purchaseFile, warehouseSku: sku, originalRequest }
      };
    }
    if (intent === 'purchase_receipts') {
      return {
        action: 'purchase_receipts',
        status: st.fromModule ? 'generated' : 'empty',
        receipts,
        totalAmount: totalRec,
        totalFormatted: this.fmt(totalRec),
        message: 'رسیدهای خرید: ' + receipts.length + ' | جمع ' + this.fmt(totalRec),
        details: { purchaseFile: this.purchaseFile, link: 'انبار پس از رسید باید موجودی بگیرد', warehouseSku: sku }
      };
    }
    if (intent === 'supplier_status') {
      return {
        action: 'supplier_status',
        status: st.fromModule ? 'generated' : 'empty',
        suppliers: st.sup,
        count: st.sup.length,
        message: 'تأمین‌کنندگان: ' + st.sup.length,
        details: { purchaseFile: this.purchaseFile }
      };
    }

    return {
      action: intent || 'purchase_report',
      status: st.fromModule ? 'generated' : 'empty',
      openOrders: orders.length,
      receipts: receipts.length,
      totalOrdersAmount: totalPo,
      totalReceiptsAmount: totalRec,
      totalOrdersFormatted: this.fmt(totalPo),
      totalReceiptsFormatted: this.fmt(totalRec),
      warehouseSku: sku,
      recentOrders: orders.slice(0, 10),
      message:
        'گزارش خرید: ' +
        orders.length +
        ' سفارش / ' +
        receipts.length +
        ' رسید | انبار: ' +
        sku +
        ' قلم',
      details: {
        purchaseFile: this.purchaseFile,
        warehouseFile: this.warehouseFile,
        note: 'خرید و انبار از فایل‌های واقعی ماژول خوانده می‌شوند.',
        originalRequest: originalRequest || ''
      }
    };
  }
}

module.exports = PurchaseAgent;
