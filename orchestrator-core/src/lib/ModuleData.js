'use strict';

const fs = require('fs');
const path = require('path');

/**
 * خواندن یکپارچه فایل‌های data/modules برای اتصال عمیق ایجنت‌ها
 */
function resolveDataDir() {
  const c = [
    path.join(process.cwd(), 'data', 'modules'),
    path.join(process.cwd(), 'server', 'data', 'modules'),
    path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
  ];
  return c.find((p) => fs.existsSync(p)) || c[0];
}

function readModule(name, dataDir) {
  const dir = dataDir || resolveDataDir();
  const f = path.join(dir, name);
  try {
    if (!fs.existsSync(f)) return null;
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (_) {
    return null;
  }
}

function sumField(arr, field) {
  if (!Array.isArray(arr)) return 0;
  return arr.reduce((s, x) => s + (Number(x && x[field]) || 0), 0);
}

function extractList(data, keys) {
  if (!data) return [];
  for (const k of keys) {
    if (Array.isArray(data[k])) return data[k];
    if (data.payload && Array.isArray(data.payload[k])) return data.payload[k];
    if (data.stores && Array.isArray(data.stores[k])) return data.stores[k];
  }
  return [];
}

function financialSnapshot(dataDir) {
  const dir = dataDir || resolveDataDir();
  const expensesFile = readModule('orchestrator-expenses.json', dir) || { items: [] };
  const items = expensesFile.items || [];
  const expenseTotal = items
    .filter((i) => i.type === 'expense' || !i.type)
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const incomeOrch = items
    .filter((i) => i.type === 'income')
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);

  const sales = readModule('sales.json', dir);
  const purchase = readModule('purchase.json', dir);
  const bank = readModule('bank.json', dir);
  const cash = readModule('cashbox.json', dir);
  const accounting = readModule('accounting.json', dir);

  let salesTotal = 0;
  if (sales) {
    const inv = extractList(sales, ['invoices', 'items', 'rows']);
    salesTotal = inv.reduce((s, x) => s + (Number(x.total || x.amount || x.sum) || 0), 0);
  }

  let purchaseTotal = 0;
  if (purchase) {
    const rows = extractList(purchase, ['orders', 'items', 'rows']);
    purchaseTotal = rows.reduce((s, x) => s + (Number(x.total || x.amount) || 0), 0);
  }

  let bankBal = 200000000;
  if (bank) {
    if (typeof bank.balance === 'number') bankBal = bank.balance;
    if (bank.payload && typeof bank.payload.balance === 'number') bankBal = bank.payload.balance;
  }
  let cashBal = 30000000;
  if (cash && typeof cash.balance === 'number') cashBal = cash.balance;

  let voucherCount = 0;
  if (accounting && accounting.payload && accounting.payload.stores && Array.isArray(accounting.payload.stores.voucher)) {
    voucherCount = accounting.payload.stores.voucher.filter((v) => !v.deleted).length;
  } else if (accounting && accounting.stores && Array.isArray(accounting.stores.voucher)) {
    voucherCount = accounting.stores.voucher.filter((v) => !v.deleted).length;
  }

  const income = incomeOrch || salesTotal || 320000000;
  const expense = expenseTotal || purchaseTotal || 0;

  return {
    dataDir: dir,
    expenseTotal: expense,
    incomeTotal: income,
    salesTotal,
    purchaseTotal,
    bankBalance: bankBal,
    cashBalance: cashBal,
    liquid: bankBal + cashBal,
    expenseCount: items.filter((i) => i.type === 'expense' || !i.type).length,
    voucherCount,
    recentExpenses: items.slice(0, 8),
    sources: {
      expenses: !!expensesFile.items,
      sales: !!sales,
      purchase: !!purchase,
      bank: !!bank,
      cash: !!cash,
      accounting: !!accounting
    }
  };
}

module.exports = {
  resolveDataDir,
  readModule,
  extractList,
  sumField,
  financialSnapshot
};
