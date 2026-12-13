'use strict';

const fs = require('fs');
const path = require('path');

/**
 * خواندن/نوشتن یکپارچه data/modules — فقط مسیر canonical
 * جلوگیری از server/server/data
 */
function candidateDirs() {
  return [
    path.join(process.cwd(), 'server', 'data', 'modules'),
    path.join(process.cwd(), 'data', 'modules'),
    path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
  ];
}

function resolveDataDir() {
  const c = candidateDirs();
  const found = c.find((p) => fs.existsSync(p));
  return found || c[0];
}

function assertDataRoot() {
  const dir = resolveDataDir();
  const normalized = path.normalize(dir).replace(/\\/g, '/');
  if (/server\/server\//i.test(normalized)) {
    throw new Error('مسیر داده نامعتبر است (server/server/...). از server/data استفاده کنید.');
  }
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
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

function writeModule(name, data, dataDir) {
  const dir = assertDataRoot();
  const targetDir = dataDir || dir;
  if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
  const f = path.join(targetDir, name);
  const payload = Object.assign({}, data, {
    updatedAt: new Date().toISOString()
  });
  fs.writeFileSync(f, JSON.stringify(payload, null, 2), 'utf8');
  return { success: true, filePath: f };
}

/**
 * پیش‌نویس سند برای تأیید بعدی در ماژول مقصد
 * فایل: orchestrator-drafts.json
 */
function appendDraft(draft) {
  const dir = assertDataRoot();
  const file = path.join(dir, 'orchestrator-drafts.json');
  let data = { version: 1, items: [] };
  try {
    if (fs.existsSync(file)) data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {}
  data.items = data.items || [];
  const row = Object.assign(
    {
      id: 'draft_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      status: 'draft',
      createdAt: new Date().toISOString()
    },
    draft
  );
  data.items.unshift(row);
  data.version = (data.version || 0) + 1;
  data.updatedAt = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  return { success: true, draft: row, filePath: file };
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
  const drafts = readModule('orchestrator-drafts.json', dir);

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

  const income = incomeOrch || salesTotal || 0;
  const expense = expenseTotal || purchaseTotal || 0;

  return {
    dataDir: dir,
    expenseTotal: expense,
    incomeTotal: income,
    net: income - expense,
    salesTotal,
    purchaseTotal,
    bankBalance: bankBal,
    cashBalance: cashBal,
    liquid: bankBal + cashBal,
    expenseCount: items.filter((i) => i.type === 'expense' || !i.type).length,
    voucherCount,
    draftCount: (drafts && drafts.items && drafts.items.length) || 0,
    recentExpenses: items.slice(0, 8),
    sources: {
      expenses: !!expensesFile.items,
      sales: !!sales,
      purchase: !!purchase,
      bank: !!bank,
      cash: !!cash,
      accounting: !!accounting,
      drafts: !!drafts
    }
  };
}

module.exports = {
  resolveDataDir,
  assertDataRoot,
  readModule,
  writeModule,
  appendDraft,
  extractList,
  sumField,
  financialSnapshot
};
