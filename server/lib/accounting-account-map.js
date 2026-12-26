/**
 * Configurable account map for module->GL sync
 * Stored in accounting.json payload.meta.accountMap
 */
'use strict';

const DEFAULT_MAP = {
  sales_cash_debit: '1101',
  sales_bank_debit: '1102',
  sales_ar_debit: '1201',
  sales_credit: '4101',
  purchase_debit: '5101',
  purchase_ap_credit: '2101',
  purchase_bank_credit: '1102',
  payroll_debit: '5102',
  payroll_credit: '2301',
  bank_recv_debit: '1102',
  bank_recv_credit: '1201',
  bank_pay_debit: '6101',
  bank_pay_credit: '1102',
  cash_in_debit: '1101',
  cash_in_credit: '4101',
  cash_out_debit: '6101',
  cash_out_credit: '1101',
  petty_in_debit: '1103',
  petty_in_credit: '1102',
  petty_out_debit: '6101',
  petty_out_credit: '1103',
  warehouse_rcv_debit: '1301',
  warehouse_rcv_credit: '2101',
  warehouse_iss_debit: '5101',
  warehouse_iss_credit: '1301',
  fixed_asset_debit: '1501',
  fixed_asset_credit: '1102',
  depreciation_debit: '6104',
  depreciation_credit: '1501',
  production_debit: '5101',
  production_credit: '1301',
  tax_debit: '6101',
  tax_credit: '2201',
  budget_debit: '6101',
  budget_credit: '1101',
  contracts_debit: '1201',
  contracts_credit: '4101',
  projects_debit: '6101',
  projects_credit: '1102',
  fleet_debit: '6101',
  fleet_credit: '1102',
  customers_debit: '1201',
  customers_credit: '4101',
  audit_debit: '6101',
  audit_credit: '1101'
};

const LABELS_FA = {
  sales_cash_debit: 'فروش نقدی — بدهکار',
  sales_bank_debit: 'فروش بانکی — بدهکار',
  sales_ar_debit: 'فروش نسیه — بدهکار',
  sales_credit: 'فروش — بستانکار (درآمد)',
  purchase_debit: 'خرید — بدهکار',
  purchase_ap_credit: 'خرید — بستانکار (پرداختنی)',
  purchase_bank_credit: 'خرید نقدی — بستانکار بانک',
  payroll_debit: 'حقوق — بدهکار',
  payroll_credit: 'حقوق — بستانکار',
  bank_recv_debit: 'دریافت بانک — بدهکار',
  bank_recv_credit: 'دریافت بانک — بستانکار',
  bank_pay_debit: 'پرداخت بانک — بدهکار',
  bank_pay_credit: 'پرداخت بانک — بستانکار',
  cash_in_debit: 'واریز صندوق — بدهکار',
  cash_in_credit: 'واریز صندوق — بستانکار',
  cash_out_debit: 'برداشت صندوق — بدهکار',
  cash_out_credit: 'برداشت صندوق — بستانکار',
  petty_in_debit: 'شارژ تنخواه — بدهکار',
  petty_in_credit: 'شارژ تنخواه — بستانکار',
  petty_out_debit: 'هزینه تنخواه — بدهکار',
  petty_out_credit: 'هزینه تنخواه — بستانکار',
  warehouse_rcv_debit: 'رسید انبار — بدهکار',
  warehouse_rcv_credit: 'رسید انبار — بستانکار',
  warehouse_iss_debit: 'حواله انبار — بدهکار',
  warehouse_iss_credit: 'حواله انبار — بستانکار',
  fixed_asset_debit: 'دارایی ثابت — بدهکار',
  fixed_asset_credit: 'دارایی ثابت — بستانکار',
  depreciation_debit: 'استهلاک — بدهکار',
  depreciation_credit: 'استهلاک — بستانکار',
  production_debit: 'تولید — بدهکار',
  production_credit: 'تولید — بستانکار',
  tax_debit: 'مالیات — بدهکار',
  tax_credit: 'مالیات — بستانکار',
  budget_debit: 'بودجه — بدهکار',
  budget_credit: 'بودجه — بستانکار',
  contracts_debit: 'قرارداد — بدهکار',
  contracts_credit: 'قرارداد — بستانکار',
  projects_debit: 'پروژه — بدهکار',
  projects_credit: 'پروژه — بستانکار',
  fleet_debit: 'ناوگان — بدهکار',
  fleet_credit: 'ناوگان — بستانکار',
  customers_debit: 'مشتری — بدهکار',
  customers_credit: 'مشتری — بستانکار',
  audit_debit: 'حسابرسی — بدهکار',
  audit_credit: 'حسابرسی — بستانکار'
};

function ensureMeta(db) {
  if (!db.payload) db.payload = {};
  if (!db.payload.meta) db.payload.meta = {};
  if (!db.payload.meta.accountMap || typeof db.payload.meta.accountMap !== 'object') {
    db.payload.meta.accountMap = Object.assign({}, DEFAULT_MAP);
  }
  if (!db.payload.meta.syncSettings || typeof db.payload.meta.syncSettings !== 'object') {
    db.payload.meta.syncSettings = {
      autoSync: false,
      autoSyncModules: ['sales', 'bank', 'cashbox', 'purchase', 'payroll'],
      requireConfirmManual: true
    };
  }
  return db;
}

function getMap(db) {
  ensureMeta(db);
  return Object.assign({}, DEFAULT_MAP, db.payload.meta.accountMap || {});
}

function getSettings(db) {
  ensureMeta(db);
  return Object.assign({
    autoSync: false,
    autoSyncModules: ['sales', 'bank', 'cashbox', 'purchase', 'payroll'],
    requireConfirmManual: true
  }, db.payload.meta.syncSettings || {});
}

function setMap(db, body, user) {
  ensureMeta(db);
  const incoming = (body && (body.map || body.accountMap || body)) || {};
  const next = Object.assign({}, getMap(db));
  Object.keys(DEFAULT_MAP).forEach(function (k) {
    if (incoming[k] != null && String(incoming[k]).trim()) {
      const code = String(incoming[k]).trim();
      if (!/^\d{3,6}$/.test(code)) {
        return; // skip invalid
      }
      next[k] = code;
    }
  });
  db.payload.meta.accountMap = next;
  db.payload.meta.accountMapUpdatedAt = new Date().toISOString();
  db.payload.meta.accountMapUpdatedBy = user || 'admin';
  return { ok: true, map: next, labels: LABELS_FA };
}

function setSettings(db, body, user) {
  ensureMeta(db);
  const cur = getSettings(db);
  const b = body || {};
  if (typeof b.autoSync === 'boolean') cur.autoSync = b.autoSync;
  if (Array.isArray(b.autoSyncModules)) {
    cur.autoSyncModules = b.autoSyncModules.map(function (x) { return String(x).toLowerCase(); });
  }
  if (typeof b.requireConfirmManual === 'boolean') cur.requireConfirmManual = b.requireConfirmManual;
  db.payload.meta.syncSettings = cur;
  db.payload.meta.syncSettingsUpdatedAt = new Date().toISOString();
  db.payload.meta.syncSettingsUpdatedBy = user || 'admin';
  return { ok: true, settings: cur };
}

function code(map, key) {
  const m = map || DEFAULT_MAP;
  return String(m[key] || DEFAULT_MAP[key] || '6101');
}

module.exports = {
  DEFAULT_MAP: DEFAULT_MAP,
  LABELS_FA: LABELS_FA,
  ensureMeta: ensureMeta,
  getMap: getMap,
  getSettings: getSettings,
  setMap: setMap,
  setSettings: setSettings,
  code: code
};
