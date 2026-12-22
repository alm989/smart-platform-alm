/** داشبورد KPI حسابداری + بانک + صندوق */
'use strict';

const fs = require('fs');
const path = require('path');
const engine = require('./accounting-engine');

function toNum(v) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function safeReadJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return null;
  }
}

function sumStoreAmounts(stores, keys, amountFields) {
  let total = 0;
  let count = 0;
  keys.forEach(function (k) {
    const arr = (stores && stores[k]) || [];
    arr.forEach(function (row) {
      if (!row || row.deleted) return;
      for (let i = 0; i < amountFields.length; i++) {
        const f = amountFields[i];
        if (row[f] != null && row[f] !== '') {
          total += toNum(row[f]);
          count++;
          break;
        }
      }
    });
  });
  return { total: total, count: count };
}

function readBankModule(dataDir) {
  const raw = safeReadJson(path.join(dataDir, 'bank.json'));
  if (!raw) return { ok: false, balance: 0, recv: 0, pay: 0, note: 'bank.json not found' };
  const stores = (raw.payload && raw.payload.stores) || {};
  const recv = sumStoreAmounts(stores, ['recv'], ['مبلغ', 'amount']);
  const pay = sumStoreAmounts(stores, ['pay'], ['مبلغ', 'amount']);
  let opening = 0;
  (stores.banks || []).forEach(function (b) {
    if (b && !b.deleted) opening += toNum(b['مانده اولیه'] || b.balance || b.opening || 0);
  });
  const balance = opening + recv.total - pay.total;
  return {
    ok: true,
    opening: opening,
    recvTotal: recv.total,
    recvCount: recv.count,
    payTotal: pay.total,
    payCount: pay.count,
    balance: balance
  };
}

function readCashboxModule(dataDir) {
  const raw = safeReadJson(path.join(dataDir, 'cashbox.json'));
  if (!raw) return { ok: false, balance: 0, note: 'cashbox.json not found' };
  const stores = (raw.payload && raw.payload.stores) || {};
  const cin = sumStoreAmounts(stores, ['cin', 'in'], ['مبلغ', 'amount']);
  const cout = sumStoreAmounts(stores, ['cout', 'out'], ['مبلغ', 'amount']);
  let opening = 0;
  (stores.funds || stores.cash || []).forEach(function (f) {
    if (f && !f.deleted) opening += toNum(f['مانده اولیه'] || f.balance || f.opening || 0);
  });
  const balance = opening + cin.total - cout.total;
  return {
    ok: true,
    opening: opening,
    inTotal: cin.total,
    inCount: cin.count,
    outTotal: cout.total,
    outCount: cout.count,
    balance: balance
  };
}

function buildDashboard(db, dataDir, opts) {
  opts = opts || {};
  const sum = engine.summary(db);
  let pnl = { totalIncome: 0, totalExpense: 0, netProfit: 0 };
  try {
    pnl = require('./accounting-pnl').profitLoss(db, {
      onlyPosted: true,
      from: opts.from,
      to: opts.to
    });
  } catch (e) {}

  let bs = { totalAssets: 0, totalLiabilities: 0, totalEquity: 0 };
  try {
    const sheet = require('./accounting-balance-sheet').balanceSheet(db, { onlyPosted: true });
    bs = {
      totalAssets: sheet.totalAssets || 0,
      totalLiabilities: sheet.totalLiabilities || 0,
      totalEquity: sheet.totalEquity || 0
    };
  } catch (e) {}

  const tb = engine.trialBalance(db, { onlyPosted: true, includeZero: true });
  let cashAcct = 0;
  let bankAcct = 0;
  let pettyAcct = 0;
  (tb.rows || []).forEach(function (r) {
    const bal = (r.debit || 0) - (r.credit || 0);
    if (r.code === '1101') cashAcct = bal;
    if (r.code === '1102') bankAcct = bal;
    if (r.code === '1103') pettyAcct = bal;
  });

  const bankMod = readBankModule(dataDir);
  const cashMod = readCashboxModule(dataDir);

  const liquidityAccounting = cashAcct + bankAcct + pettyAcct;
  const liquidityModules = (bankMod.balance || 0) + (cashMod.balance || 0);

  return {
    ok: true,
    from: opts.from || null,
    to: opts.to || null,
    accounting: {
      accounts: sum.accountCount,
      vouchers: sum.voucherCount,
      posted: sum.postedCount,
      temp: sum.tempCount,
      trialBalanced: sum.trialBalanced,
      income: pnl.totalIncome || 0,
      expense: pnl.totalExpense || 0,
      netProfit: pnl.netProfit || 0,
      assets: bs.totalAssets || 0,
      liabilities: bs.totalLiabilities || 0,
      equity: bs.totalEquity || 0,
      cash1101: cashAcct,
      bank1102: bankAcct,
      petty1103: pettyAcct,
      liquidity: liquidityAccounting
    },
    bankModule: bankMod,
    cashboxModule: cashMod,
    reconciliation: {
      bankDiff: bankAcct - (bankMod.balance || 0),
      cashDiff: cashAcct - (cashMod.balance || 0),
      liquidityAccounting: liquidityAccounting,
      liquidityModules: liquidityModules,
      liquidityDiff: liquidityAccounting - liquidityModules
    }
  };
}

module.exports = { buildDashboard, readBankModule, readCashboxModule };
