/** Balance sheet from trial balance */
'use strict';

const engine = require('./accounting-engine');

function balanceSheet(db, opts) {
  opts = opts || {};
  const onlyPosted = opts.onlyPosted !== false;
  const accounts = engine.listAccounts(db);
  const tb = engine.trialBalance(db, { onlyPosted: onlyPosted, includeZero: true });
  const byCode = {};
  (tb.rows || []).forEach(function (r) { byCode[r.code] = r; });

  const assets = [];
  const liabilities = [];
  const equity = [];
  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquity = 0;

  accounts.forEach(function (a) {
    const r = byCode[a.code] || { debit: 0, credit: 0 };
    const debit = Number(r.debit) || 0;
    const credit = Number(r.credit) || 0;
    let amount = 0;
    let side = 'debit';

    if (a.type === 'asset') {
      amount = debit - credit;
      side = amount >= 0 ? 'debit' : 'credit';
      if (amount !== 0 || opts.includeZero) assets.push({ code: a.code, name: a.name, amount: amount, type: a.type });
      totalAssets += amount;
    } else if (a.type === 'liability') {
      amount = credit - debit;
      if (amount !== 0 || opts.includeZero) liabilities.push({ code: a.code, name: a.name, amount: amount, type: a.type });
      totalLiabilities += amount;
    } else if (a.type === 'equity') {
      amount = credit - debit;
      if (amount !== 0 || opts.includeZero) equity.push({ code: a.code, name: a.name, amount: amount, type: a.type });
      totalEquity += amount;
    }
  });

  // Include current year P&L in equity view (not yet closed)
  try {
    const pnl = require('./accounting-pnl').profitLoss(db, { onlyPosted: onlyPosted });
    if (pnl && Math.abs(pnl.netProfit) > 0.009) {
      equity.push({
        code: 'CY-PL',
        name: 'سود/زیان جاری (بسته نشده)',
        amount: pnl.netProfit,
        type: 'equity'
      });
      totalEquity += pnl.netProfit;
    }
  } catch (e) {}

  assets.sort(function (a, b) { return String(a.code).localeCompare(String(b.code), 'en'); });
  liabilities.sort(function (a, b) { return String(a.code).localeCompare(String(b.code), 'en'); });
  equity.sort(function (a, b) { return String(a.code).localeCompare(String(b.code), 'en'); });

  const right = totalLiabilities + totalEquity;
  const balanced = Math.abs(totalAssets - right) < 0.01;

  return {
    ok: true,
    onlyPosted: onlyPosted,
    assets: assets,
    liabilities: liabilities,
    equity: equity,
    totalAssets: totalAssets,
    totalLiabilities: totalLiabilities,
    totalEquity: totalEquity,
    totalLiabilitiesAndEquity: right,
    balanced: balanced,
    difference: totalAssets - right
  };
}

function toCsv(rows, headers) {
  function esc(v) {
    var s = String(v == null ? '' : v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  var lines = [headers.join(',')];
  (rows || []).forEach(function (r) {
    lines.push(headers.map(function (h) { return esc(r[h]); }).join(','));
  });
  return '\uFEFF' + lines.join('\r\n');
}

function exportTrialCsv(db, opts) {
  const tb = engine.trialBalance(db, opts || { onlyPosted: true });
  const rows = (tb.rows || []).map(function (r) {
    return {
      code: r.code,
      name: r.name,
      type: r.type,
      debit: r.debit,
      credit: r.credit,
      balance: r.balance
    };
  });
  return toCsv(rows, ['code', 'name', 'type', 'debit', 'credit', 'balance']);
}

function exportPlCsv(db, opts) {
  const pl = require('./accounting-pnl').profitLoss(db, opts || { onlyPosted: true });
  const rows = [];
  (pl.income || []).forEach(function (r) {
    rows.push({ section: 'income', code: r.code, name: r.name, amount: r.amount });
  });
  (pl.expense || []).forEach(function (r) {
    rows.push({ section: 'expense', code: r.code, name: r.name, amount: r.amount });
  });
  rows.push({ section: 'total', code: '', name: 'جمع درآمد', amount: pl.totalIncome });
  rows.push({ section: 'total', code: '', name: 'جمع هزینه', amount: pl.totalExpense });
  rows.push({ section: 'result', code: '', name: pl.resultLabel || 'نتیجه', amount: pl.netProfit });
  return toCsv(rows, ['section', 'code', 'name', 'amount']);
}

function exportBsCsv(db, opts) {
  const bs = balanceSheet(db, opts || { onlyPosted: true });
  const rows = [];
  (bs.assets || []).forEach(function (r) {
    rows.push({ section: 'asset', code: r.code, name: r.name, amount: r.amount });
  });
  (bs.liabilities || []).forEach(function (r) {
    rows.push({ section: 'liability', code: r.code, name: r.name, amount: r.amount });
  });
  (bs.equity || []).forEach(function (r) {
    rows.push({ section: 'equity', code: r.code, name: r.name, amount: r.amount });
  });
  rows.push({ section: 'total', code: '', name: 'جمع دارایی', amount: bs.totalAssets });
  rows.push({ section: 'total', code: '', name: 'جمع بدهی', amount: bs.totalLiabilities });
  rows.push({ section: 'total', code: '', name: 'جمع حقوق صاحبان سهام', amount: bs.totalEquity });
  return toCsv(rows, ['section', 'code', 'name', 'amount']);
}

module.exports = {
  balanceSheet: balanceSheet,
  exportTrialCsv: exportTrialCsv,
  exportPlCsv: exportPlCsv,
  exportBsCsv: exportBsCsv,
  toCsv: toCsv
};
