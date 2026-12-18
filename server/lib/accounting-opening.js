/** سند افتتاحیه — opening balances for BS accounts */
'use strict';

const engine = require('./accounting-engine');

function toNum(v) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/**
 * body.balances: [{ code, amount, side? }]  side: debit|credit optional
 * Assets/expenses -> debit by default; liability/equity/income -> credit
 * Balancing residual goes to equity account (default 3101 سرمایه)
 */
function createOpeningVoucher(db, body, user) {
  body = body || {};
  const accounts = engine.listAccounts(db);
  const byCode = {};
  accounts.forEach(function (a) { byCode[a.code] = a; });

  const equityBridge = String(body.equityCode || '3101');
  if (!byCode[equityBridge]) {
    return { ok: false, error: 'حساب تعادل (سرمایه) یافت نشد: ' + equityBridge };
  }

  const lines = [];
  let debit = 0;
  let credit = 0;
  const items = Array.isArray(body.balances) ? body.balances : [];

  if (!items.length) {
    return { ok: false, error: 'حداقل یک مانده افتتاحیه لازم است' };
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const code = String(it.code || '').trim();
    const amount = Math.abs(toNum(it.amount));
    if (!code || !amount) continue;
    if (!byCode[code]) {
      return { ok: false, error: 'کد حساب نامعتبر: ' + code };
    }
    if (code === equityBridge) continue; // bridge filled later

    const acc = byCode[code];
    let side = String(it.side || '').toLowerCase();
    if (side !== 'debit' && side !== 'credit') {
      if (acc.type === 'asset' || acc.type === 'expense') side = 'debit';
      else side = 'credit';
    }

    if (side === 'debit') {
      lines.push({ code: code, desc: 'مانده افتتاحیه', debit: amount, credit: 0 });
      debit += amount;
    } else {
      lines.push({ code: code, desc: 'مانده افتتاحیه', debit: 0, credit: amount });
      credit += amount;
    }
  }

  if (!lines.length) {
    return { ok: false, error: 'هیچ ردیف معتبری در مانده‌ها نیست' };
  }

  const diff = Math.round((debit - credit) * 100) / 100;
  if (Math.abs(diff) > 0.009) {
    if (diff > 0) {
      // more debit → credit equity
      lines.push({
        code: equityBridge,
        desc: 'تعدیل افتتاحیه / سرمایه',
        debit: 0,
        credit: diff
      });
      credit += diff;
    } else {
      lines.push({
        code: equityBridge,
        desc: 'تعدیل افتتاحیه / سرمایه',
        debit: -diff,
        credit: 0
      });
      debit += -diff;
    }
  }

  if (lines.length < 2) {
    return { ok: false, error: 'سند افتتاحیه باید حداقل دو ردیف داشته باشد' };
  }

  const dateIso = body.date || body.at || new Date().toISOString();
  const r = engine.createVoucher(db, {
    description: body.description || 'سند افتتاحیه سال مالی',
    type: 'افتتاحیه',
    post: body.post !== false,
    source: 'opening-voucher',
    date: dateIso,
    at: dateIso,
    dateFa: body.dateFa || '',
    lines: lines
  }, user || 'admin');

  if (!r.ok) return r;

  if (!db.payload.meta) db.payload.meta = {};
  db.payload.meta.lastOpening = {
    at: new Date().toISOString(),
    by: user || 'admin',
    voucherId: r.voucher && r.voucher.id,
    number: r.voucher && r.voucher.number
  };

  return {
    ok: true,
    skipped: !!r.skipped,
    voucher: r.voucher,
    totals: { debit: debit, credit: credit }
  };
}

/** Suggest opening lines from current BS (posted) — useful after year-end close */
function suggestFromBalanceSheet(db, opts) {
  opts = opts || {};
  const onlyPosted = opts.onlyPosted !== false;
  let sheet;
  try {
    sheet = require('./accounting-balance-sheet').balanceSheet(db, { onlyPosted: onlyPosted });
  } catch (e) {
    return { ok: false, error: e.message };
  }

  const balances = [];
  (sheet.assets || []).forEach(function (r) {
    if (Math.abs(r.amount) > 0.009) {
      balances.push({
        code: r.code,
        name: r.name,
        amount: Math.abs(r.amount),
        side: r.amount >= 0 ? 'debit' : 'credit',
        type: 'asset'
      });
    }
  });
  (sheet.liabilities || []).forEach(function (r) {
    if (Math.abs(r.amount) > 0.009) {
      balances.push({
        code: r.code,
        name: r.name,
        amount: Math.abs(r.amount),
        side: r.amount >= 0 ? 'credit' : 'debit',
        type: 'liability'
      });
    }
  });
  (sheet.equity || []).forEach(function (r) {
    if (r.code === 'CY-PL') return; // not a real account
    if (Math.abs(r.amount) > 0.009) {
      balances.push({
        code: r.code,
        name: r.name,
        amount: Math.abs(r.amount),
        side: r.amount >= 0 ? 'credit' : 'debit',
        type: 'equity'
      });
    }
  });

  return {
    ok: true,
    balances: balances,
    totalAssets: sheet.totalAssets,
    totalLiabilitiesAndEquity: sheet.totalLiabilitiesAndEquity
  };
}

module.exports = {
  createOpeningVoucher: createOpeningVoucher,
  suggestFromBalanceSheet: suggestFromBalanceSheet
};
