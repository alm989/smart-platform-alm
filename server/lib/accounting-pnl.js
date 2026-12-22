/** Profit & Loss + period close */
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

function closePeriod(db, user, opts) {
  opts = opts || {};
  const pl = profitLoss(db, { onlyPosted: true });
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

  if (lines.length < 2) {
    return { ok: false, error: 'مانده درآمد/هزینه برای بستن وجود ندارد' };
  }

  const d = lines.reduce(function (s, l) { return s + (l.debit || 0); }, 0);
  const c = lines.reduce(function (s, l) { return s + (l.credit || 0); }, 0);
  if (Math.abs(d - c) > 0.01) {
    return { ok: false, error: 'سند بستن تراز نیست: بدهکار=' + d + ' بستانکار=' + c };
  }

  const r = engine.createVoucher(db, {
    description: opts.description || 'سند بستن دوره مالی',
    type: 'اختتامیه',
    post: true,
    source: 'period-close',
    lines: lines
  }, user || 'admin');

  if (!r.ok) return r;
  return {
    ok: true,
    voucher: r.voucher,
    skipped: !!r.skipped,
    profitLoss: pl
  };
}

module.exports = { profitLoss, closePeriod };
