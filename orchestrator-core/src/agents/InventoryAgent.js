'use strict';
/**
 * InventoryAgent v2 — خواندن واقعی warehouse.json + همخوانی با خرید
 */
const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class InventoryAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'inventory_agent',
      'ایجنت انبار',
      ['inventory_report', 'check_stock', 'low_stock_alert', 'stock_summary'],
      config
    );
    this.dataDir = this.resolveDataDir();
    this.warehouseFile = path.join(this.dataDir, 'warehouse.json');
    this.purchaseFile = path.join(this.dataDir, 'purchase.json');
  }

  resolveDataDir() {
    const c = [
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(process.cwd(), 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    return c.find((p) => fs.existsSync(p)) || c[0];
  }

  loadItems() {
    const fromWh = this.loadWarehouseItems();
    if (fromWh.length) return fromWh;

    // fallback نمونه فقط اگر فایل خالی/غایب باشد
    return [
      { code: 'P-1001', name: 'کاغذ A4', quantity: 120, minLevel: 20, source: 'seed' },
      { code: 'P-1002', name: 'مانیتور', quantity: 3, minLevel: 5, source: 'seed' },
      { code: 'P-1003', name: 'کیبورد', quantity: 45, minLevel: 10, source: 'seed' }
    ];
  }

  loadWarehouseItems() {
    try {
      if (!fs.existsSync(this.warehouseFile)) return [];
      const raw = JSON.parse(fs.readFileSync(this.warehouseFile, 'utf8'));
      const stores = (raw.payload && raw.payload.stores) || {};
      // ساختارهای رایج ماژول انبار
      const arrays = []
        .concat(stores.item || [])
        .concat(stores.items || [])
        .concat(stores.prod || [])
        .concat(stores.stock || [])
        .concat(raw.items || [])
        .concat(raw.products || []);
      const out = [];
      arrays.forEach((it, idx) => {
        if (!it || it.deleted) return;
        const qty = this.num(it.quantity != null ? it.quantity : it.qty != null ? it.qty : it['موجودی'] || it['تعداد']);
        const min = this.num(it.minLevel != null ? it.minLevel : it.min != null ? it.min : it['حداقل'] || 0);
        out.push({
          code: it.code || it.sku || it['کد'] || 'P-' + (1000 + idx),
          name: it.name || it.title || it['نام'] || it.desc || 'کالا',
          quantity: qty,
          minLevel: min,
          source: 'warehouse.json'
        });
      });
      return out;
    } catch (_) {
      return [];
    }
  }

  loadPurchaseHint() {
    try {
      if (!fs.existsSync(this.purchaseFile)) return { openOrders: 0, receipts: 0 };
      const raw = JSON.parse(fs.readFileSync(this.purchaseFile, 'utf8'));
      const stores = (raw.payload && raw.payload.stores) || {};
      const po = (stores.po || []).filter((x) => x && !x.deleted);
      const prec = (stores.prec || []).filter((x) => x && !x.deleted);
      return { openOrders: po.length, receipts: prec.length, purchaseFile: this.purchaseFile };
    } catch (_) {
      return { openOrders: 0, receipts: 0 };
    }
  }

  num(v) {
    if (typeof v === 'number') return v;
    const s = String(v || '')
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/,/g, '')
      .replace(/[^\d.-]/g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const items = this.loadItems().map((it) => ({
      ...it,
      status: it.quantity <= it.minLevel ? 'low' : 'ok'
    }));
    const lowStock = items.filter((i) => i.status === 'low');
    const purchase = this.loadPurchaseHint();
    const fromReal = items.some((i) => i.source === 'warehouse.json');

    return {
      action: intent || 'inventory_report',
      status: fromReal ? 'generated' : 'generated_seed',
      items,
      lowStock,
      totals: { sku: items.length, low: lowStock.length },
      purchaseLink: purchase,
      message:
        'گزارش انبار: ' +
        items.length +
        ' کالا | کمبود: ' +
        lowStock.length +
        (fromReal ? ' (داده واقعی)' : ' (نمونه — warehouse خالی)') +
        ' | سفارش خرید باز: ' +
        purchase.openOrders,
      details: {
        warehouseFile: this.warehouseFile,
        dataDir: this.dataDir,
        note: 'موجودی از warehouse.json؛ پیوند آماری با purchase.json',
        originalRequest: originalRequest || ''
      }
    };
  }
}

module.exports = InventoryAgent;
