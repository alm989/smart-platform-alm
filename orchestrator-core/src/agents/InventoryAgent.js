const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class InventoryAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'inventory_agent',
      'ایجنت انبار',
      ['check_stock', 'inventory_report', 'low_stock_alert', 'stock_movement'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'data', 'modules')
    ];

    this.dataDir =
      candidates.find(p => fs.existsSync(path.join(p, 'warehouse.json'))) ||
      candidates.find(p => fs.existsSync(path.join(p, 'accounting.json'))) ||
      candidates.find(p => fs.existsSync(p)) ||
      candidates[0];

    this.warehouseFile = path.join(this.dataDir, 'warehouse.json');
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const data = this.loadWarehouse();
    const lowStock = data.items.filter(i => i.status === 'low');

    return {
      action: intent || 'inventory_report',
      status: data.fromModule ? 'generated' : 'empty',
      totalItems: data.items.length,
      lowStockCount: lowStock.length,
      items: data.items,
      lowStock,
      message: data.fromModule
        ? (lowStock.length
            ? ('گزارش انبار آماده شد. ' + lowStock.length + ' کالا زیر حداقل موجودی است.')
            : ('گزارش انبار آماده شد. ' + data.items.length + ' کالا ثبت شده است.'))
        : 'ماژول انبار خالی است. هنوز کالا در warehouse.json ثبت نشده.',
      details: {
        sourceFile: this.warehouseFile,
        note: data.fromModule
          ? 'موجودی از رسید (rcv) منهای حواله (iss) محاسبه شد.'
          : 'stores.item خالی است.',
        originalRequest: originalRequest || ''
      }
    };
  }

  loadWarehouse() {
    try {
      if (!fs.existsSync(this.warehouseFile)) {
        return { fromModule: false, items: [] };
      }

      const raw = JSON.parse(fs.readFileSync(this.warehouseFile, 'utf8'));
      const stores = ((raw || {}).payload || {}).stores || {};
      const itemsRaw = (stores.item || []).filter(x => x && !x.deleted);
      const rcv = (stores.rcv || []).filter(x => x && !x.deleted);
      const iss = (stores.iss || []).filter(x => x && !x.deleted);

      const qtyMap = {};

      for (const row of rcv) {
        const code = this.normalizeCode(row['کالا'] || row.item || row.code || '');
        if (!code) continue;
        qtyMap[code] = (qtyMap[code] || 0) + this.parseAmount(row['تعداد'] || row.qty || row.quantity || 0);
      }

      for (const row of iss) {
        const code = this.normalizeCode(row['کالا'] || row.item || row.code || '');
        if (!code) continue;
        qtyMap[code] = (qtyMap[code] || 0) - this.parseAmount(row['تعداد'] || row.qty || row.quantity || 0);
      }

      const items = itemsRaw.map((r, idx) => {
        const code = this.normalizeCode(r['کد کالا'] || r.code || r.id || ('W-' + (idx + 1)));
        const name = r['نام کالا'] || r.name || r.title || code;
        const minLevel = this.parseAmount(r['حداقل موجودی'] || r.minLevel || r.min || 0);
        const quantity = Object.prototype.hasOwnProperty.call(qtyMap, code)
          ? qtyMap[code]
          : this.parseAmount(r['موجودی'] || r.quantity || r.qty || 0);
        const status = minLevel > 0 && quantity < minLevel ? 'low' : 'ok';

        return {
          code,
          name,
          unit: r['واحد'] || r.unit || '',
          group: r['گروه'] || r.group || '',
          warehouse: r['انبار پیش‌فرض'] || r.warehouse || '',
          quantity,
          minLevel,
          status
        };
      });

      return { fromModule: items.length > 0, items };
    } catch (e) {
      return { fromModule: false, items: [], error: e.message };
    }
  }

  normalizeCode(v) {
    return String(v || '').trim();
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
}

module.exports = InventoryAgent;
