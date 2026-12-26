/**
 * Module -> accounting sync (map-aware, auditable)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const engine = require('./accounting-engine');
const acctMap = require('./accounting-account-map');

function toNum(v) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}
function readMod(dataDir, name) {
  const fp = path.join(dataDir, name + '.json');
  try {
    if (!fs.existsSync(fp)) return null;
    return JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch (e) { return null; }
}
function storesOf(raw) { return (raw && raw.payload && raw.payload.stores) || {}; }
function activeRows(arr) { return (arr || []).filter(function (x) { return x && !x.deleted; }); }
function C(map, key) { return acctMap.code(map, key); }
function fx(id, source, amount, desc, debitCode, creditCode, dateFa) {
  if (!amount || amount <= 0) return null;
  return {
    id: String(id), source: source, amount: amount,
    description: String(desc || source).slice(0, 160),
    debitCode: debitCode, creditCode: creditCode, dateFa: dateFa || '', side: 'debit'
  };
}
function pushFx(effects, e) { if (e) effects.push(e); }

function collectFromSales(dataDir, effects, stats, map) {
  const sales = readMod(dataDir, 'sales');
  if (!sales) { stats.sales = 0; stats.customers = 0; return; }
  let n = 0, nc = 0;
  activeRows(storesOf(sales).inv).forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount || row.total);
    const status = String(row['وضعیت'] || row.status || '');
    if (/لغو|حذف|باطل/i.test(status)) return;
    const pay = String(row['نحوه پرداخت'] || row.payment || '');
    let d = /نقد|صندوق/i.test(pay) ? C(map, 'sales_cash_debit') : C(map, 'sales_bank_debit');
    if (/نسیه|اعتبار|معوق/i.test(status + pay)) d = C(map, 'sales_ar_debit');
    pushFx(effects, fx('sales_inv_' + (row.id || row['شماره'] || n), 'sales', amount,
      'فروش ' + (row['شماره'] || '') + ' ' + (row['مشتری'] || ''), d, C(map, 'sales_credit'), row['تاریخ'] || ''));
    n++;
  });
  activeRows(storesOf(sales).cust).forEach(function (row) {
    const debt = toNum(row['بدهی'] || row.debt || row['مانده'] || 0);
    if (debt <= 0) return;
    pushFx(effects, fx('cust_debt_' + (row.id || row['کد'] || nc), 'customers', debt,
      'مانده مشتری ' + (row['نام'] || ''), C(map, 'customers_debit'), C(map, 'customers_credit'), ''));
    nc++;
  });
  stats.sales = n; stats.customers = nc;
}

function collectFromPurchase(dataDir, effects, stats, map) {
  const purchase = readMod(dataDir, 'purchase');
  if (!purchase) { stats.purchase = 0; return; }
  const s = storesOf(purchase); let n = 0;
  activeRows(s.prec).forEach(function (row) {
    pushFx(effects, fx('pur_prec_' + (row.id || n), 'purchase', toNum(row['مبلغ'] || row.amount),
      'رسید خرید ' + (row['شماره رسید'] || ''), C(map, 'purchase_debit'), C(map, 'purchase_ap_credit'), row['تاریخ'] || ''));
    n++;
  });
  activeRows(s.po).forEach(function (row) {
    if (/لغو/i.test(String(row['وضعیت'] || ''))) return;
    const cr = /پرداخت|نقد/i.test(String(row['وضعیت'] || '')) ? C(map, 'purchase_bank_credit') : C(map, 'purchase_ap_credit');
    pushFx(effects, fx('pur_po_' + (row.id || n), 'purchase', toNum(row['مبلغ'] || row.amount),
      'سفارش خرید ' + (row['شماره سفارش'] || ''), C(map, 'purchase_debit'), cr, row['تاریخ'] || ''));
    n++;
  });
  stats.purchase = n;
}

function collectFromPayroll(dataDir, effects, stats, map) {
  const payroll = readMod(dataDir, 'payroll');
  if (!payroll) { stats.payroll = 0; return; }
  let n = 0;
  activeRows(storesOf(payroll).payrun).forEach(function (row) {
    const gross = toNum(row['حقوق پایه'] || 0) + toNum(row['مزایا'] || 0) + toNum(row['اضافه‌کار'] || 0);
    const net = toNum(row['خالص'] || 0) || (gross - toNum(row['بیمه'] || 0) - toNum(row['مالیات'] || 0) - toNum(row['کسور'] || 0));
    const amount = net > 0 ? net : gross;
    pushFx(effects, fx('pay_' + (row.id || n), 'payroll', amount,
      'حقوق ' + (row['پرسنل'] || ''), C(map, 'payroll_debit'), C(map, 'payroll_credit'), ''));
    n++;
  });
  stats.payroll = n;
}

function collectFromBank(dataDir, effects, stats, map) {
  const bank = readMod(dataDir, 'bank');
  if (!bank) { stats.bank = 0; return; }
  const s = storesOf(bank); let n = 0;
  activeRows(s.recv).forEach(function (row) {
    pushFx(effects, fx('bank_recv_' + (row.id || n), 'bank', toNum(row['مبلغ'] || row.amount),
      'دریافت بانک ' + (row['شرح'] || ''), C(map, 'bank_recv_debit'), C(map, 'bank_recv_credit'), row['تاریخ'] || ''));
    n++;
  });
  activeRows(s.pay).forEach(function (row) {
    pushFx(effects, fx('bank_pay_' + (row.id || n), 'bank', toNum(row['مبلغ'] || row.amount),
      'پرداخت بانک ' + (row['شرح'] || ''), C(map, 'bank_pay_debit'), C(map, 'bank_pay_credit'), row['تاریخ'] || ''));
    n++;
  });
  stats.bank = n;
}

function collectFromCashbox(dataDir, effects, stats, map) {
  const cash = readMod(dataDir, 'cashbox');
  if (!cash) { stats.cashbox = 0; return; }
  const s = storesOf(cash); let n = 0;
  activeRows(s.cin || s.in).forEach(function (row) {
    pushFx(effects, fx('cash_in_' + (row.id || n), 'cashbox', toNum(row['مبلغ'] || row.amount),
      'واریز صندوق', C(map, 'cash_in_debit'), C(map, 'cash_in_credit'), row['تاریخ'] || ''));
    n++;
  });
  activeRows(s.cout || s.out).forEach(function (row) {
    pushFx(effects, fx('cash_out_' + (row.id || n), 'cashbox', toNum(row['مبلغ'] || row.amount),
      'برداشت صندوق', C(map, 'cash_out_debit'), C(map, 'cash_out_credit'), row['تاریخ'] || ''));
    n++;
  });
  stats.cashbox = n;
}

function collectFromPetty(dataDir, effects, stats, map) {
  const petty = readMod(dataDir, 'pettycash') || readMod(dataDir, 'tankhah');
  if (!petty) { stats.pettycash = 0; return; }
  const s = storesOf(petty); let n = 0;
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount);
      if (!amount) return;
      const isIn = /in|cin|دریافت|شارژ|واریز/i.test(k + (row['نوع'] || ''));
      pushFx(effects, isIn
        ? fx('petty_' + k + '_' + (row.id || n), 'pettycash', amount, 'شارژ تنخواه', C(map, 'petty_in_debit'), C(map, 'petty_in_credit'), row['تاریخ'] || '')
        : fx('petty_' + k + '_' + (row.id || n), 'pettycash', amount, 'هزینه تنخواه', C(map, 'petty_out_debit'), C(map, 'petty_out_credit'), row['تاریخ'] || ''));
      n++;
    });
  });
  stats.pettycash = n;
}

function collectFromWarehouse(dataDir, effects, stats, map) {
  const wh = readMod(dataDir, 'warehouse');
  if (!wh) { stats.warehouse = 0; return; }
  const s = storesOf(wh); let n = 0;
  activeRows(s.rcv).forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount || row.price || row['تعداد'] || 0);
    pushFx(effects, fx('wh_rcv_' + (row.id || n), 'warehouse', amount,
      'رسید انبار ' + (row['کالا'] || ''), C(map, 'warehouse_rcv_debit'), C(map, 'warehouse_rcv_credit'), row['تاریخ'] || ''));
    n++;
  });
  activeRows(s.iss).forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount || row['تعداد'] || 0);
    pushFx(effects, fx('wh_iss_' + (row.id || n), 'warehouse', amount,
      'حواله انبار ' + (row['کالا'] || ''), C(map, 'warehouse_iss_debit'), C(map, 'warehouse_iss_credit'), row['تاریخ'] || ''));
    n++;
  });
  stats.warehouse = n;
}

function collectFromFixedAssets(dataDir, effects, stats, map) {
  const fa = readMod(dataDir, 'fixedassets') || readMod(dataDir, 'assets');
  if (!fa) { stats.fixedassets = 0; return; }
  const s = storesOf(fa); let n = 0;
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['بهای تمام شده'] || row['مبلغ'] || row.cost || row.amount || row['ارزش'] || 0);
      if (!amount) return;
      const id = 'fa_' + k + '_' + (row.id || n);
      pushFx(effects, fx(id, 'fixedassets', amount, 'دارایی ' + (row['نام'] || row['کد'] || ''),
        C(map, 'fixed_asset_debit'), C(map, 'fixed_asset_credit'), row['تاریخ خرید'] || row['تاریخ'] || ''));
      n++;
      const dep = toNum(row['استهلاک'] || row.depreciation || 0);
      if (dep > 0) {
        pushFx(effects, fx(id + '_dep', 'fixedassets', dep, 'استهلاک',
          C(map, 'depreciation_debit'), C(map, 'depreciation_credit'), ''));
        n++;
      }
    });
  });
  stats.fixedassets = n;
}

function collectGeneric(dataDir, file, source, debKey, credKey, statsKey, effects, stats, map, label) {
  const raw = readMod(dataDir, file);
  if (!raw) { stats[statsKey] = 0; return; }
  const s = storesOf(raw); let n = 0;
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount || row.cost || row.total || row['ارزش'] || row['هزینه'] || row['مالیات'] || row.vat || row['مصرف'] || 0);
      if (!amount) return;
      pushFx(effects, fx(source + '_' + k + '_' + (row.id || n), source, amount,
        (label || source) + ' ' + (row['شرح'] || row['نام'] || k),
        C(map, debKey), C(map, credKey), row['تاریخ'] || ''));
      n++;
    });
  });
  stats[statsKey] = n;
}

function collectEffects(dataDir, opts) {
  opts = opts || {};
  const map = opts.map || acctMap.DEFAULT_MAP;
  const effects = [];
  const stats = {};
  collectFromSales(dataDir, effects, stats, map);
  collectFromPurchase(dataDir, effects, stats, map);
  collectFromPayroll(dataDir, effects, stats, map);
  collectFromBank(dataDir, effects, stats, map);
  collectFromCashbox(dataDir, effects, stats, map);
  collectFromPetty(dataDir, effects, stats, map);
  collectFromWarehouse(dataDir, effects, stats, map);
  collectFromFixedAssets(dataDir, effects, stats, map);
  collectGeneric(dataDir, 'production', 'production', 'production_debit', 'production_credit', 'production', effects, stats, map, 'تولید');
  collectGeneric(dataDir, 'tax', 'tax', 'tax_debit', 'tax_credit', 'tax', effects, stats, map, 'مالیات');
  collectGeneric(dataDir, 'budget', 'budget', 'budget_debit', 'budget_credit', 'budget', effects, stats, map, 'بودجه');
  collectGeneric(dataDir, 'contracts', 'contracts', 'contracts_debit', 'contracts_credit', 'contracts', effects, stats, map, 'قرارداد');
  collectGeneric(dataDir, 'projects', 'projects', 'projects_debit', 'projects_credit', 'projects', effects, stats, map, 'پروژه');
  collectGeneric(dataDir, 'fleet', 'fleet', 'fleet_debit', 'fleet_credit', 'fleet', effects, stats, map, 'ناوگان');
  collectGeneric(dataDir, 'audit', 'audit', 'audit_debit', 'audit_credit', 'audit', effects, stats, map, 'حسابرسی');

  if (opts.modules && opts.modules.length) {
    const set = {};
    opts.modules.forEach(function (m) { set[String(m).toLowerCase()] = true; });
    return { effects: effects.filter(function (e) { return set[e.source]; }), stats: stats };
  }
  return { effects: effects, stats: stats };
}

function appendSyncAudit(db, entry) {
  acctMap.ensureMeta(db);
  if (!Array.isArray(db.payload.meta.syncAudit)) db.payload.meta.syncAudit = [];
  db.payload.meta.syncAudit.unshift(entry);
  if (db.payload.meta.syncAudit.length > 100) db.payload.meta.syncAudit = db.payload.meta.syncAudit.slice(0, 100);
}

function syncModulesToAccounting(db, dataDir, user, opts) {
  opts = opts || {};
  acctMap.ensureMeta(db);
  const map = acctMap.getMap(db);
  const collected = collectEffects(dataDir, Object.assign({}, opts, { map: map }));
  const r = engine.importEffects(db, collected.effects, user || 'admin');
  const audit = {
    id: 'sync_' + Date.now().toString(36),
    at: new Date().toISOString(),
    by: user || 'admin',
    mode: opts.mode || 'manual',
    modules: opts.modules || 'all',
    effectCount: collected.effects.length,
    imported: r.imported,
    skipped: r.skipped,
    failed: r.failed,
    stats: collected.stats
  };
  appendSyncAudit(db, audit);
  return {
    ok: true,
    stats: collected.stats,
    effectCount: collected.effects.length,
    imported: r.imported,
    skipped: r.skipped,
    failed: r.failed,
    results: r.results,
    audit: audit,
    message: 'همگام‌سازی: جدید ' + r.imported + ' | تکراری ' + r.skipped + ' | خطا ' + r.failed
  };
}

function listSyncAudit(db, limit) {
  acctMap.ensureMeta(db);
  const list = db.payload.meta.syncAudit || [];
  return list.slice(0, limit || 30);
}

module.exports = {
  collectEffects: collectEffects,
  syncModulesToAccounting: syncModulesToAccounting,
  listSyncAudit: listSyncAudit
};
