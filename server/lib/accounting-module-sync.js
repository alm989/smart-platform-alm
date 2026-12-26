/**
 * Sync operational modules -> accounting vouchers (idempotent by effectId)
 * Core: sales, purchase, payroll, bank, cashbox, pettycash
 * Extended: warehouse, fixedassets, production, tax, budget,
 *           contracts, projects, fleet, customers, audit
 */
'use strict';

const fs = require('fs');
const path = require('path');
const engine = require('./accounting-engine');

function toNum(v) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function readMod(dataDir, name) {
  const candidates = [
    path.join(dataDir, name + '.json'),
    path.join(dataDir, name.replace(/_/g, '') + '.json')
  ];
  for (let i = 0; i < candidates.length; i++) {
    try {
      if (fs.existsSync(candidates[i])) {
        return JSON.parse(fs.readFileSync(candidates[i], 'utf8'));
      }
    } catch (e) {}
  }
  return null;
}

function storesOf(raw) {
  return (raw && raw.payload && raw.payload.stores) || {};
}

function activeRows(arr) {
  return (arr || []).filter(function (x) { return x && !x.deleted; });
}

function fx(id, source, amount, desc, debitCode, creditCode, dateFa) {
  if (!amount || amount <= 0) return null;
  return {
    id: String(id),
    source: source,
    amount: amount,
    description: String(desc || source).slice(0, 160),
    debitCode: debitCode,
    creditCode: creditCode,
    dateFa: dateFa || '',
    side: 'debit'
  };
}

function pushFx(effects, e) {
  if (e) effects.push(e);
}

function collectFromSales(dataDir, effects, stats) {
  const sales = readMod(dataDir, 'sales');
  if (!sales) { stats.sales = 0; return; }
  const inv = activeRows(storesOf(sales).inv);
  let n = 0;
  inv.forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount || row.total);
    const status = String(row['وضعیت'] || row.status || '');
    if (/لغو|حذف|باطل/i.test(status)) return;
    const pay = String(row['نحوه پرداخت'] || row.payment || '');
    let d = /نقد|صندوق/i.test(pay) ? '1101' : '1102';
    if (/نسیه|اعتبار|معوق/i.test(status + pay)) d = '1201';
    const id = 'sales_inv_' + (row.id || row['شماره'] || n);
    pushFx(effects, fx(id, 'sales', amount,
      'فروش ' + (row['شماره'] || '') + ' ' + (row['مشتری'] || row.customer || ''),
      d, '4101', row['تاریخ'] || row.dateFa || ''));
    n++;
  });
  // customers with opening debt (optional)
  let nc = 0;
  activeRows(storesOf(sales).cust).forEach(function (row) {
    const debt = toNum(row['بدهی'] || row.debt || row['مانده'] || 0);
    if (debt <= 0) return;
    const id = 'cust_debt_' + (row.id || row['کد'] || nc);
    pushFx(effects, fx(id, 'customers', debt,
      'مانده مشتری ' + (row['نام'] || row.name || ''),
      '1201', '4101', ''));
    nc++;
  });
  stats.sales = n;
  stats.customers = nc;
}

function collectFromPurchase(dataDir, effects, stats) {
  const purchase = readMod(dataDir, 'purchase');
  if (!purchase) { stats.purchase = 0; return; }
  const s = storesOf(purchase);
  let n = 0;
  activeRows(s.prec).forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount);
    const id = 'pur_prec_' + (row.id || row['شماره رسید'] || n);
    pushFx(effects, fx(id, 'purchase', amount,
      'رسید خرید ' + (row['شماره رسید'] || '') + ' ' + (row['تأمین‌کننده'] || ''),
      '5101', '2101', row['تاریخ'] || ''));
    n++;
  });
  activeRows(s.po).forEach(function (row) {
    const status = String(row['وضعیت'] || '');
    if (/لغو/i.test(status)) return;
    const amount = toNum(row['مبلغ'] || row.amount);
    const id = 'pur_po_' + (row.id || row['شماره سفارش'] || n);
    pushFx(effects, fx(id, 'purchase', amount,
      'سفارش خرید ' + (row['شماره سفارش'] || ''),
      '5101', /پرداخت|نقد/i.test(status) ? '1102' : '2101',
      row['تاریخ'] || ''));
    n++;
  });
  stats.purchase = n;
}

function collectFromPayroll(dataDir, effects, stats) {
  const payroll = readMod(dataDir, 'payroll');
  if (!payroll) { stats.payroll = 0; return; }
  let n = 0;
  activeRows(storesOf(payroll).payrun).forEach(function (row) {
    const gross = toNum(row['حقوق پایه'] || 0) + toNum(row['مزایا'] || 0) + toNum(row['اضافه‌کار'] || 0);
    const net = toNum(row['خالص'] || 0) || (gross - toNum(row['بیمه'] || 0) - toNum(row['مالیات'] || 0) - toNum(row['کسور'] || 0));
    const amount = net > 0 ? net : gross;
    const id = 'pay_' + (row.id || (String(row['پرسنل'] || '') + '_' + row['سال'] + '_' + row['ماه شمسی']));
    pushFx(effects, fx(id, 'payroll', amount,
      'حقوق ' + (row['پرسنل'] || '') + ' ' + (row['سال'] || '') + '/' + (row['ماه شمسی'] || ''),
      '5102', '2301', ''));
    n++;
  });
  stats.payroll = n;
}

function collectFromBank(dataDir, effects, stats) {
  const bank = readMod(dataDir, 'bank');
  if (!bank) { stats.bank = 0; return; }
  const s = storesOf(bank);
  let n = 0;
  activeRows(s.recv).forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount);
    const id = 'bank_recv_' + (row.id || row['شماره'] || n);
    pushFx(effects, fx(id, 'bank', amount,
      'دریافت بانک ' + (row['شرح'] || row['طرف حساب'] || ''),
      '1102', '1201', row['تاریخ'] || ''));
    n++;
  });
  activeRows(s.pay).forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount);
    const id = 'bank_pay_' + (row.id || row['شماره'] || n);
    pushFx(effects, fx(id, 'bank', amount,
      'پرداخت بانک ' + (row['شرح'] || row['طرف حساب'] || ''),
      '6101', '1102', row['تاریخ'] || ''));
    n++;
  });
  stats.bank = n;
}

function collectFromCashbox(dataDir, effects, stats) {
  const cash = readMod(dataDir, 'cashbox');
  if (!cash) { stats.cashbox = 0; return; }
  const s = storesOf(cash);
  let n = 0;
  activeRows(s.cin || s.in).forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount);
    const id = 'cash_in_' + (row.id || n);
    pushFx(effects, fx(id, 'cashbox', amount, 'واریز صندوق ' + (row['شرح'] || ''), '1101', '4101', row['تاریخ'] || ''));
    n++;
  });
  activeRows(s.cout || s.out).forEach(function (row) {
    const amount = toNum(row['مبلغ'] || row.amount);
    const id = 'cash_out_' + (row.id || n);
    pushFx(effects, fx(id, 'cashbox', amount, 'برداشت صندوق ' + (row['شرح'] || ''), '6101', '1101', row['تاریخ'] || ''));
    n++;
  });
  stats.cashbox = n;
}

function collectFromPetty(dataDir, effects, stats) {
  const petty = readMod(dataDir, 'pettycash') || readMod(dataDir, 'tankhah');
  if (!petty) { stats.pettycash = 0; return; }
  const s = storesOf(petty);
  let n = 0;
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount);
      if (!amount) return;
      const id = 'petty_' + k + '_' + (row.id || n);
      const isIn = /in|cin|دریافت|شارژ|واریز/i.test(k + (row['نوع'] || ''));
      pushFx(effects, isIn
        ? fx(id, 'pettycash', amount, 'شارژ تنخواه ' + (row['شرح'] || ''), '1103', '1102', row['تاریخ'] || '')
        : fx(id, 'pettycash', amount, 'هزینه تنخواه ' + (row['شرح'] || ''), '6101', '1103', row['تاریخ'] || ''));
      n++;
    });
  });
  stats.pettycash = n;
}

/** Warehouse: receipt increases inventory 1301 / issue decreases */
function collectFromWarehouse(dataDir, effects, stats) {
  const wh = readMod(dataDir, 'warehouse');
  if (!wh) { stats.warehouse = 0; return; }
  const s = storesOf(wh);
  let n = 0;
  activeRows(s.rcv).forEach(function (row) {
    const qty = toNum(row['تعداد'] || row.qty || row.quantity || 1);
    const price = toNum(row['مبلغ'] || row.amount || row.price || 0);
    const amount = price > 0 ? price : qty; // if no amount, skip zero via fx
    const id = 'wh_rcv_' + (row.id || row['شماره'] || n);
    // Dr Inventory 1301  Cr AP/Bank 2101
    pushFx(effects, fx(id, 'warehouse', amount || qty,
      'رسید انبار ' + (row['کالا'] || row['شماره'] || ''),
      '1301', '2101', row['تاریخ'] || ''));
    n++;
  });
  activeRows(s.iss).forEach(function (row) {
    const qty = toNum(row['تعداد'] || row.qty || 1);
    const amount = toNum(row['مبلغ'] || row.amount || qty);
    const id = 'wh_iss_' + (row.id || row['شماره'] || n);
    // Dr COGS 5101  Cr Inventory 1301
    pushFx(effects, fx(id, 'warehouse', amount,
      'حواله انبار ' + (row['کالا'] || row['شماره'] || ''),
      '5101', '1301', row['تاریخ'] || ''));
    n++;
  });
  stats.warehouse = n;
}

/** Fixed assets: purchase -> Dr 1501 Cr 1102/2101 */
function collectFromFixedAssets(dataDir, effects, stats) {
  const fa = readMod(dataDir, 'fixedassets') || readMod(dataDir, 'assets');
  if (!fa) { stats.fixedassets = 0; return; }
  const s = storesOf(fa);
  let n = 0;
  const arrays = [].concat(s.asset || [], s.items || [], s.fa || [], s.list || []);
  // also scan all store arrays
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['بهای تمام شده'] || row['مبلغ'] || row.cost || row.amount || row['ارزش'] || 0);
      if (!amount) return;
      const id = 'fa_' + k + '_' + (row.id || row['کد'] || n);
      pushFx(effects, fx(id, 'fixedassets', amount,
        'دارایی ثابت ' + (row['نام'] || row.name || row['کد'] || ''),
        '1501', '1102', row['تاریخ خرید'] || row['تاریخ'] || ''));
      n++;
      // depreciation if present
      const dep = toNum(row['استهلاک'] || row.depreciation || 0);
      if (dep > 0) {
        pushFx(effects, fx(id + '_dep', 'fixedassets', dep,
          'استهلاک ' + (row['نام'] || ''),
          '6104', '1501', ''));
        n++;
      }
    });
  });
  stats.fixedassets = n;
}

function collectFromProduction(dataDir, effects, stats) {
  const prod = readMod(dataDir, 'production');
  if (!prod) { stats.production = 0; return; }
  const s = storesOf(prod);
  let n = 0;
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.cost || row.amount || row['هزینه'] || 0);
      if (!amount) return;
      const id = 'prod_' + k + '_' + (row.id || n);
      // production cost -> WIP/COGS style: Dr 5101 Cr 1301
      pushFx(effects, fx(id, 'production', amount,
        'تولید ' + (row['شرح'] || row['کالا'] || k),
        '5101', '1301', row['تاریخ'] || ''));
      n++;
    });
  });
  stats.production = n;
}

function collectFromTax(dataDir, effects, stats) {
  const tax = readMod(dataDir, 'tax');
  if (!tax) { stats.tax = 0; return; }
  const s = storesOf(tax);
  let n = 0;
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount || row.vat || row['مالیات'] || 0);
      if (!amount) return;
      const id = 'tax_' + k + '_' + (row.id || n);
      pushFx(effects, fx(id, 'tax', amount,
        'مالیات ' + (row['شرح'] || k),
        '6101', '2201', row['تاریخ'] || ''));
      n++;
    });
  });
  stats.tax = n;
}

function collectFromBudget(dataDir, effects, stats) {
  const budget = readMod(dataDir, 'budget');
  if (!budget) { stats.budget = 0; return; }
  const s = storesOf(budget);
  let n = 0;
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount || row['مصرف'] || row.spent || 0);
      if (!amount) return;
      const id = 'bud_' + k + '_' + (row.id || n);
      // budget consumption as expense memo
      pushFx(effects, fx(id, 'budget', amount,
        'بودجه/مصرف ' + (row['شرح'] || row['سرفصل'] || k),
        '6101', '1101', row['تاریخ'] || ''));
      n++;
    });
  });
  stats.budget = n;
}

function collectGenericAmountModule(dataDir, fileName, source, debit, credit, statsKey, effects, stats, label) {
  const raw = readMod(dataDir, fileName);
  if (!raw) { stats[statsKey] = 0; return; }
  const s = storesOf(raw);
  let n = 0;
  Object.keys(s).forEach(function (k) {
    activeRows(s[k]).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount || row['ارزش'] || row.total || row.cost || 0);
      if (!amount) return;
      const id = source + '_' + k + '_' + (row.id || row['شماره'] || n);
      pushFx(effects, fx(id, source, amount,
        (label || source) + ' ' + (row['شرح'] || row['نام'] || row['موضوع'] || k),
        debit, credit, row['تاریخ'] || row.dateFa || ''));
      n++;
    });
  });
  stats[statsKey] = n;
}

function collectEffects(dataDir, opts) {
  opts = opts || {};
  const effects = [];
  const stats = {};

  collectFromSales(dataDir, effects, stats);
  collectFromPurchase(dataDir, effects, stats);
  collectFromPayroll(dataDir, effects, stats);
  collectFromBank(dataDir, effects, stats);
  collectFromCashbox(dataDir, effects, stats);
  collectFromPetty(dataDir, effects, stats);
  collectFromWarehouse(dataDir, effects, stats);
  collectFromFixedAssets(dataDir, effects, stats);
  collectFromProduction(dataDir, effects, stats);
  collectFromTax(dataDir, effects, stats);
  collectFromBudget(dataDir, effects, stats);

  // contracts: revenue recognition style Dr 1201 Cr 4101
  collectGenericAmountModule(dataDir, 'contracts', 'contracts', '1201', '4101', 'contracts', effects, stats, 'قرارداد');
  // projects: cost Dr 6101 Cr 1102
  collectGenericAmountModule(dataDir, 'projects', 'projects', '6101', '1102', 'projects', effects, stats, 'پروژه');
  // fleet: expense/maintenance Dr 6101 Cr 1102
  collectGenericAmountModule(dataDir, 'fleet', 'fleet', '6101', '1102', 'fleet', effects, stats, 'ناوگان');
  // audit: usually no GL — skip amounts unless explicit amount field (memo expense)
  collectGenericAmountModule(dataDir, 'audit', 'audit', '6101', '1101', 'audit', effects, stats, 'حسابرسی');

  if (opts.modules && Array.isArray(opts.modules) && opts.modules.length) {
    const set = {};
    opts.modules.forEach(function (m) { set[String(m).toLowerCase()] = true; });
    return {
      effects: effects.filter(function (e) { return set[e.source]; }),
      stats: stats
    };
  }
  return { effects: effects, stats: stats };
}

function syncModulesToAccounting(db, dataDir, user, opts) {
  opts = opts || {};
  const collected = collectEffects(dataDir, opts);
  const r = engine.importEffects(db, collected.effects, user || 'admin');
  return {
    ok: true,
    stats: collected.stats,
    effectCount: collected.effects.length,
    imported: r.imported,
    skipped: r.skipped,
    failed: r.failed,
    results: r.results,
    message: 'همگام‌سازی: جدید ' + r.imported + ' | تکراری ' + r.skipped + ' | خطا ' + r.failed
  };
}

module.exports = {
  collectEffects: collectEffects,
  syncModulesToAccounting: syncModulesToAccounting
};
