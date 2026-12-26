/**
 * Sync operational modules -> accounting vouchers (idempotent by effectId)
 * Modules: sales, purchase, payroll, bank, cashbox, pettycash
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
  const fp = path.join(dataDir, name + '.json');
  try {
    if (!fs.existsSync(fp)) return null;
    return JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch (e) {
    return null;
  }
}

function storesOf(raw) {
  return (raw && raw.payload && raw.payload.stores) || {};
}

function activeRows(arr) {
  return (arr || []).filter(function (x) { return x && !x.deleted; });
}

function fx(id, source, amount, desc, debitCode, creditCode, dateFa, extra) {
  if (!amount || amount <= 0) return null;
  return Object.assign({
    id: id,
    source: source,
    amount: amount,
    description: desc,
    debitCode: debitCode,
    creditCode: creditCode,
    dateFa: dateFa || '',
    side: 'debit'
  }, extra || {});
}

/** Collect effects from all modules */
function collectEffects(dataDir, opts) {
  opts = opts || {};
  const effects = [];
  const stats = {};

  // --- Sales invoices (inv): Dr Bank/Cash 1102/1101  Cr Revenue 4101
  const sales = readMod(dataDir, 'sales');
  if (sales) {
    const inv = activeRows(storesOf(sales).inv);
    let n = 0;
    inv.forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount || row.total);
      const status = String(row['وضعیت'] || row.status || '');
      // skip cancelled
      if (/لغو|حذف|باطل/i.test(status)) return;
      const pay = String(row['نحوه پرداخت'] || row.payment || '');
      const debit = /نقد|صندوق/i.test(pay) ? '1101' : '1102';
      // if marked paid to AR use 1201 when نسیه unpaid - simplify: always cash/bank for paid, 1201 for نسیه
      let d = debit;
      if (/نسیه|اعتبار|معوق/i.test(status + pay)) d = '1201';
      const id = 'sales_inv_' + (row.id || row['شماره'] || n);
      const e = fx(
        id, 'sales', amount,
        'فروش ' + (row['شماره'] || '') + ' ' + (row['مشتری'] || row.customer || ''),
        d, '4101',
        row['تاریخ'] || row.dateFa || ''
      );
      if (e) { effects.push(e); n++; }
    });
    stats.sales = n;
  } else stats.sales = 0;

  // --- Purchase receipts (prec) / orders (po): Dr Expense/COGS 5101  Cr AP 2101 or Bank 1102
  const purchase = readMod(dataDir, 'purchase');
  if (purchase) {
    const s = storesOf(purchase);
    let n = 0;
    activeRows(s.prec).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount);
      const id = 'pur_prec_' + (row.id || row['شماره رسید'] || n);
      const e = fx(
        id, 'purchase', amount,
        'رسید خرید ' + (row['شماره رسید'] || '') + ' ' + (row['تأمین‌کننده'] || row.supplier || ''),
        '5101', '2101',
        row['تاریخ'] || ''
      );
      if (e) { effects.push(e); n++; }
    });
    activeRows(s.po).forEach(function (row) {
      const status = String(row['وضعیت'] || '');
      // only received/closed orders if no prec, or open with amount
      if (/لغو/i.test(status)) return;
      const amount = toNum(row['مبلغ'] || row.amount);
      const id = 'pur_po_' + (row.id || row['شماره سفارش'] || n);
      // avoid double if prec exists for same order - still unique effectId
      const e = fx(
        id, 'purchase', amount,
        'سفارش خرید ' + (row['شماره سفارش'] || '') + ' ' + (row['تأمین‌کننده'] || ''),
        '5101', /پرداخت|نقد/i.test(status) ? '1102' : '2101',
        row['تاریخ'] || ''
      );
      if (e) { effects.push(e); n++; }
    });
    stats.purchase = n;
  } else stats.purchase = 0;

  // --- Payroll payrun: Dr 5102  Cr 2301 (net to 1102 optional later)
  const payroll = readMod(dataDir, 'payroll');
  if (payroll) {
    let n = 0;
    activeRows(storesOf(payroll).payrun).forEach(function (row) {
      const gross = toNum(row['حقوق پایه'] || 0) + toNum(row['مزایا'] || 0) + toNum(row['اضافه‌کار'] || 0);
      const net = toNum(row['خالص'] || 0) || (gross - toNum(row['بیمه'] || 0) - toNum(row['مالیات'] || 0) - toNum(row['کسور'] || 0));
      const amount = net > 0 ? net : gross;
      const id = 'pay_' + (row.id || (row['پرسنل'] + '_' + row['سال'] + '_' + row['ماه شمسی']));
      const e = fx(
        id, 'payroll', amount,
        'حقوق ' + (row['پرسنل'] || '') + ' ' + (row['سال'] || '') + '/' + (row['ماه شمسی'] || ''),
        '5102', '2301',
        ''
      );
      if (e) { effects.push(e); n++; }
    });
    stats.payroll = n;
  } else stats.payroll = 0;

  // --- Bank recv / pay
  const bank = readMod(dataDir, 'bank');
  if (bank) {
    const s = storesOf(bank);
    let n = 0;
    activeRows(s.recv).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount);
      const id = 'bank_recv_' + (row.id || row['شماره'] || n);
      // Dr Bank 1102  Cr Income/AR 4101 or 1201
      const e = fx(
        id, 'bank', amount,
        'دریافت بانک ' + (row['شرح'] || row['طرف حساب'] || ''),
        '1102', '1201',
        row['تاریخ'] || ''
      );
      if (e) { effects.push(e); n++; }
    });
    activeRows(s.pay).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount);
      const id = 'bank_pay_' + (row.id || row['شماره'] || n);
      // Dr Expense/AP 6101  Cr Bank 1102
      const e = fx(
        id, 'bank', amount,
        'پرداخت بانک ' + (row['شرح'] || row['طرف حساب'] || ''),
        '6101', '1102',
        row['تاریخ'] || ''
      );
      if (e) { effects.push(e); n++; }
    });
    stats.bank = n;
  } else stats.bank = 0;

  // --- Cashbox cin / cout
  const cash = readMod(dataDir, 'cashbox');
  if (cash) {
    const s = storesOf(cash);
    let n = 0;
    activeRows(s.cin || s.in).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount);
      const id = 'cash_in_' + (row.id || n);
      const e = fx(id, 'cashbox', amount, 'واریز صندوق ' + (row['شرح'] || row['طرف'] || ''), '1101', '4101', row['تاریخ'] || '');
      if (e) { effects.push(e); n++; }
    });
    activeRows(s.cout || s.out).forEach(function (row) {
      const amount = toNum(row['مبلغ'] || row.amount);
      const id = 'cash_out_' + (row.id || n);
      const e = fx(id, 'cashbox', amount, 'برداشت صندوق ' + (row['شرح'] || row['طرف'] || ''), '6101', '1101', row['تاریخ'] || '');
      if (e) { effects.push(e); n++; }
    });
    stats.cashbox = n;
  } else stats.cashbox = 0;

  // --- Petty cash / tankhah
  const petty = readMod(dataDir, 'pettycash') || readMod(dataDir, 'tankhah');
  if (petty) {
    const s = storesOf(petty);
    let n = 0;
    const keys = Object.keys(s);
    keys.forEach(function (k) {
      activeRows(s[k]).forEach(function (row) {
        const amount = toNum(row['مبلغ'] || row.amount);
        if (!amount) return;
        const id = 'petty_' + k + '_' + (row.id || n);
        // default expense from tankhah
        const isIn = /in|cin|دریافت|شارژ|واریز/i.test(k + (row['نوع'] || ''));
        const e = isIn
          ? fx(id, 'pettycash', amount, 'شارژ تنخواه ' + (row['شرح'] || ''), '1103', '1102', row['تاریخ'] || '')
          : fx(id, 'pettycash', amount, 'هزینه تنخواه ' + (row['شرح'] || ''), '6101', '1103', row['تاریخ'] || '');
        if (e) { effects.push(e); n++; }
      });
    });
    stats.pettycash = n;
  } else stats.pettycash = 0;

  // filter modules if requested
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
