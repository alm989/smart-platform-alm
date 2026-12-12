'use strict';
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
  }

  resolveDataDir() {
    const c = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    return c.find(p => fs.existsSync(p)) || c[0];
  }

  loadItems() {
    const names = ['inventory.json', 'warehouse.json', 'stock.json'];
    for (const n of names) {
      const f = path.join(this.dataDir, n);
      try {
        if (!fs.existsSync(f)) continue;
        const data = JSON.parse(fs.readFileSync(f, 'utf8'));
        const items =
          data.items ||
          data.products ||
          (data.payload && (data.payload.items || data.payload.products)) ||
          [];
        if (Array.isArray(items) && items.length) {
          return items.map((it, idx) => ({
            code: it.code || it.sku || 'P-' + (1000 + idx),
            name: it.name || it.title || 'کالا',
            quantity: Number(it.quantity != null ? it.quantity : it.qty) || 0,
            minLevel: Number(it.minLevel != null ? it.minLevel : it.min) || 0,
            status: null
          }));
        }
      } catch (_) {}
    }
    return [
      { code: 'P-1001', name: 'کاغذ A4', quantity: 120, minLevel: 20 },
      { code: 'P-1002', name: 'مانیتور', quantity: 3, minLevel: 5 },
      { code: 'P-1003', name: 'کیبورد', quantity: 45, minLevel: 10 }
    ];
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const items = this.loadItems().map(it => {
      const status = it.quantity <= it.minLevel ? 'low' : 'ok';
      return { ...it, status };
    });
    const lowStock = items.filter(i => i.status === 'low');

    return {
      action: intent || 'inventory_report',
      status: 'generated',
      items,
      lowStock,
      totals: { sku: items.length, low: lowStock.length },
      message: 'گزارش انبار آماده شد. ' + lowStock.length + ' کالا زیر حداقل موجودی است.',
      details: {
        note: 'در صورت وجود inventory.json از داده واقعی خوانده می‌شود.',
        dataDir: this.dataDir,
        originalRequest: originalRequest || ''
      }
    };
  }
}

module.exports = InventoryAgent;
