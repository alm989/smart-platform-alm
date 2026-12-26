/** Profit & Loss + period close v3 — year-end meta */
'use strict';

const engine = require('./accounting-engine');

function profitLoss(db, opts) {
  opts = opts || {};
  const onlyPosted = opts.onlyPosted !== false;
  const accounts = engine.listAccounts(db);
  const tb = engine.trialBalance(db, {
    onlyPosted: onlyPosted,
    includeZero: true,
    from: opts.from,
    to: opts.to
  });
  const byCode = {};
  (tb.rows || []).forEach(function (r) { byCode[r.code] = r; });

  const income = [];
  const expense = [];
  let totalIncome = 0;
  let totalExpense = 0;

  accounts.forEach(function (a) {
    const r = byCode[a.code] || { debit: 0, credit: 0 };
    const debit = Number(r.debit) || 0;
    const credit = Number(r.credit) || 0;
    if (a.type === 'income') {
      const net = credit - debit;
      if (net !== 0 || opts.includeZero) {
        income.push({ code: a.code, name: a.name, amount: net });
      }
      totalIncome += net;
    } else if (a.type === 'expense') {
      const net = debit - credit;
      if (net !== 0 || opts.includeZero) {
        expense.push({ code: a.code, name: a.name, amount: net });
      }
      totalExpense += net;
    }
  });

  income.sort(function (a, b) { return a.code.localeCompare(b.code, 'en'); });
  expense.sort(function (a, b) { return a.code.localeCompare(b.code, 'en'); });

  const netProfit = totalIncome - totalExpense;
  return {
    ok: true,
    onlyPosted: onlyPosted,
    from: opts.from || null,
    to: opts.to || null,
    income: income,
    expense: expense,
    totalIncome: totalIncome,
    totalExpense: totalExpense,
    netProfit: netProfit,
    resultLabel: netProfit >= 0 ? 'سود' : 'زیان',
    absResult: Math.abs(netProfit)
  };
}

function ensureRetainedEarnings(db) {
  try {
    const list = engine.listAccounts(db) || [];
    const found = list.some(function (a) { return String(a.code) === '3201'; });
    if (found) return { ok: true, created: false };
    if (typeof engine.addAccount === 'function') {
      const r = engine.addAccount(db, {
        code: '3201',
        name: 'سود و زیان انباشته',
        type: 'equity',
        'کد': '3201',
        'نام': 'سود و زیان انباشته'
      }, 'system');
      return { ok: !!(r && r.ok !== false), created: true, result: r };
    }
  } catch (e) {
    return { ok: false, error: e.message };
  }
  return { ok: true, created: false };
}

function closePeriod(db, user, opts) {
  opts = opts || {};
  ensureRetainedEarnings(db);

  const pl = profitLoss(db, {
    onlyPosted: true,
    from: opts.from,
    to: opts.to
  });
  const lines = [];

  pl.income.forEach(function (row) {
    if (row.amount > 0) {
      lines.push({ code: row.code, desc: 'بستن درآمد ' + row.name, debit: row.amount, credit: 0 });
    } else if (row.amount < 0) {
      lines.push({ code: row.code, desc: 'بستن درآمد ' + row.name, debit: 0, credit: -row.amount });
    }
  });

  pl.expense.forEach(function (row) {
    if (row.amount > 0) {
      lines.push({ code: row.code, desc: 'بستن هزینه ' + row.name, debit: 0, credit: row.amount });
    } else if (row.amount < 0) {
      lines.push({ code: row.code, desc: 'بستن هزینه ' + row.name, debit: -row.amount, credit: 0 });
    }
  });

  const net = pl.netProfit;
  if (net > 0) {
    lines.push({ code: '3201', desc: 'سود خالص دوره', debit: 0, credit: net });
  } else if (net < 0) {
    lines.push({ code: '3201', desc: 'زیان خالص دوره', debit: -net, credit: 0 });
  }

  if (!lines.length) {
    return {
      ok: false,
      error: 'هیچ درآمد/هزینهٔ قطعی برای بستن نیست. ابتدا اسناد را قطعی کنید یا گردش ثبت کنید.',
      profitLoss: pl
    };
  }

  if (lines.length === 1 && net === 0) {
    return {
      ok: false,
      error: 'نتیجه دوره صفر است و ردیف قابل بستن نیست.',
      profitLoss: pl
    };
  }

  const d = lines.reduce(function (s, l) { return s + (Number(l.debit) || 0); }, 0);
  const c = lines.reduce(function (s, l) { return s + (Number(l.credit) || 0); }, 0);
  if (Math.abs(d - c) > 0.01) {
    return {
      ok: false,
      error: 'سند بستن تراز نیست: بدهکار=' + d + ' بستانکار=' + c,
      profitLoss: pl,
      linesPreview: lines
    };
  }

  const r = engine.createVoucher(db, {
    description: opts.description || 'سند بستن دوره مالی',
    'شرح': opts.description || 'سند بستن دوره مالی',
    type: 'اختتامیه',
    'نوع': 'اختتامیه',
    post: true,
    status: 'posted',
    'وضعیت': 'قطعی',
    source: 'period-close',
    lines: lines,
    'ردیه‌ها': lines.map(function (l) {
      return { code: l.code, desc: l.desc, debit: l.debit, credit: l.credit };
    })
  }, user || 'admin');

  if (!r || !r.ok) {
    return {
      ok: false,
      error: (r && r.error) || 'ثبت سند بستن ناموفق بود',
      profitLoss: pl,
      detail: r
    };
  }

  // Year-end meta for next steps (opening / lock)
  if (!db.payload) db.payload = {};
  if (!db.payload.meta) db.payload.meta = {};
  db.payload.meta.lastClose = {
    at: new Date().toISOString(),
    by: user || 'admin',
    voucherId: r.voucher && r.voucher.id,
    voucherNumber: r.voucher && r.voucher.number,
    netProfit: pl.netProfit,
    resultLabel: pl.resultLabel,
    totalIncome: pl.totalIncome,
    totalExpense: pl.totalExpense,
    from: opts.from || null,
    to: opts.to || null
  };

  let autoLock = null;
  if (opts.autoLock !== false && opts.from && opts.to) {
    try {
      const locks = require('./accounting-period-lock');
      const lr = locks.addLock(db, {
        from: opts.from,
        to: opts.to,
        note: 'قفل خودکار پس از بستن دوره'
      }, user || 'admin');
      if (lr && lr.ok) autoLock = lr.lock;
    } catch (e) {
      autoLock = { error: e.message };
    }
  }

  return {
    ok: true,
    message: 'سند بستن دوره ثبت شد. نتیجه: ' + (pl.resultLabel || '') + ' ' + Math.abs(pl.netProfit),
    voucher: r.voucher,
    skipped: !!r.skipped,
    profitLoss: pl,
    lineCount: lines.length,
    lastClose: db.payload.meta.lastClose,
    autoLock: autoLock,
    nextSteps: [
      'قفل دوره بسته‌شده (اگر بازه مشخص بود خودکار می‌شود)',
      'چاپ سود و زیان و ترازنامه پایان دوره',
      'ثبت سند افتتاحیه دوره جدید در صورت نیاز'
    ]
  };
}

module.exports = { profitLoss, closePeriod, ensureRetainedEarnings };
