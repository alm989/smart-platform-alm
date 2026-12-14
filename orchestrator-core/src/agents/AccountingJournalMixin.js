const fs = require('fs');
const path = require('path');

function resolveAccountingFile() {
  const candidates = [
    path.join(process.cwd(), 'data', 'modules', 'accounting.json'),
    path.join(process.cwd(), 'server', 'data', 'modules', 'accounting.json'),
    path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules', 'accounting.json')
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[1];
}

function parseAmount(v) {
  if (typeof v === 'number') return v;
  const s = String(v || '')
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/,/g, '')
    .replace(/[^\d.-]/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function toJalaliApprox(d = new Date()) {
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(d);
  } catch (_) {
    return d.toISOString().slice(0, 10);
  }
}

function loadRaw(file) {
  if (!fs.existsSync(file)) {
    return { version: 1, payload: { version: 3, stores: { voucher: [], code: [] } } };
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function saveVoucher(file, raw, voucher, userId) {
  if (!raw.payload) raw.payload = {};
  if (!raw.payload.stores) raw.payload.stores = {};
  if (!Array.isArray(raw.payload.stores.voucher)) raw.payload.stores.voucher = [];
  raw.payload.stores.voucher.unshift(voucher);
  raw.updatedAt = new Date().toISOString();
  raw.updatedBy = userId || 'admin';
  raw.version = (raw.version || 0) + 1;
  fs.writeFileSync(file, JSON.stringify(raw, null, 2), 'utf8');
  return {
    success: true,
    file,
    voucherId: voucher.id,
    number: voucher['شماره'],
    totalVouchers: raw.payload.stores.voucher.length
  };
}

/** هزینه: بدهکار 6101 / بستانکار 1101 */
function appendExpenseVoucher({ amount, description, userId, creditAccount = '1101', debitAccount = '6101' }) {
  const file = resolveAccountingFile();
  const amt = parseAmount(amount);
  if (!amt || amt <= 0) return { success: false, error: 'invalid_amount' };
  let raw;
  try {
    raw = loadRaw(file);
  } catch (e) {
    return { success: false, error: e.message };
  }
  const now = new Date();
  const id = 'vch_' + Date.now().toString(36);
  const number = String((raw.payload.stores.voucher || []).length + 1);
  const voucher = {
    id,
    at: now.toISOString(),
    by: userId || 'admin',
    deleted: false,
    شماره: number,
    تاریخ: toJalaliApprox(now),
    نوع: 'عمومی',
    وضعیت: 'موقت',
    شرح: description || 'هزینه از orchestrator',
    بدهکار: String(amt),
    بستانکار: String(amt),
    'کد حساب': debitAccount + '، ' + creditAccount,
    'ردیف‌ها': [
      { code: debitAccount, desc: 'بودجه / هزینه', debit: amt, credit: 0 },
      { code: creditAccount, desc: 'صندوق', debit: 0, credit: amt }
    ],
    source: 'orchestrator-accounting-agent'
  };
  try {
    return saveVoucher(file, raw, voucher, userId);
  } catch (e) {
    return { success: false, error: e.message };
  }
}

/** درآمد: بدهکار 1101 / بستانکار 4101 */
function appendIncomeVoucher({ amount, description, userId, debitAccount = '1101', creditAccount = '4101' }) {
  const file = resolveAccountingFile();
  const amt = parseAmount(amount);
  if (!amt || amt <= 0) return { success: false, error: 'invalid_amount' };
  let raw;
  try {
    raw = loadRaw(file);
  } catch (e) {
    return { success: false, error: e.message };
  }
  const now = new Date();
  const id = 'vch_' + Date.now().toString(36);
  const number = String((raw.payload.stores.voucher || []).length + 1);
  const voucher = {
    id,
    at: now.toISOString(),
    by: userId || 'admin',
    deleted: false,
    شماره: number,
    تاریخ: toJalaliApprox(now),
    نوع: 'عمومی',
    وضعیت: 'موقت',
    شرح: description || 'درآمد از orchestrator',
    بدهکار: String(amt),
    بستانکار: String(amt),
    'کد حساب': debitAccount + '، ' + creditAccount,
    'ردیف‌ها': [
      { code: debitAccount, desc: 'صندوق', debit: amt, credit: 0 },
      { code: creditAccount, desc: 'درآمد فروش', debit: 0, credit: amt }
    ],
    source: 'orchestrator-accounting-agent'
  };
  try {
    return saveVoucher(file, raw, voucher, userId);
  } catch (e) {
    return { success: false, error: e.message };
  }
}

module.exports = {
  resolveAccountingFile,
  appendExpenseVoucher,
  appendIncomeVoucher,
  parseAmount
};
