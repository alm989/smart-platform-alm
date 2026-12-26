/**
 * Accounting engine v3.2 — posted status fix (status OR وضعیت)
 */
'use strict';

const DEFAULT_CHART = [
  { code: '1101', name: 'صندوق', type: 'asset', active: true },
  { code: '1102', name: 'بانک', type: 'asset', active: true },
  { code: '1103', name: 'تنخواه', type: 'asset', active: true },
  { code: '1201', name: 'حساب‌های دریافتنی', type: 'asset', active: true },
  { code: '1301', name: 'موجودی کالا', type: 'asset', active: true },
  { code: '1401', name: 'پیش‌پرداخت‌ها', type: 'asset', active: true },
  { code: '1501', name: 'دارایی ثابت', type: 'asset', active: true },
  { code: '2101', name: 'حساب‌های پرداختنی', type: 'liability', active: true },
  { code: '2201', name: 'مالیات پرداختنی', type: 'liability', active: true },
  { code: '2301', name: 'حقوق پرداختنی', type: 'liability', active: true },
  { code: '3101', name: 'سرمایه', type: 'equity', active: true },
  { code: '3201', name: 'سود انباشته', type: 'equity', active: true },
  { code: '4101', name: 'درآمد فروش', type: 'income', active: true },
  { code: '4201', name: 'سایر درآمدها', type: 'income', active: true },
  { code: '5101', name: 'بهای تمام‌شده کالای فروش‌رفته', type: 'expense', active: true },
  { code: '5102', name: 'حقوق و دستمزد', type: 'expense', active: true },
  { code: '6101', name: 'هزینه‌های اداری و عمومی', type: 'expense', active: true },
  { code: '6102', name: 'هزینه اجاره', type: 'expense', active: true },
  { code: '6103', name: 'هزینه آب و برق و گاز', type: 'expense', active: true },
  { code: '6104', name: 'هزینه استهلاک', type: 'expense', active: true }
];

const SOURCE_ACCOUNT_MAP = {
  cashbox: { debit: '6101', credit: '1101' },
  bank: { debit: '6101', credit: '1102' },
  tankhah: { debit: '6101', credit: '1103' },
  pettycash: { debit: '6101', credit: '1103' },
  warehouse: { debit: '5101', credit: '1301' },
  sales: { debit: '1101', credit: '4101' },
  purchase: { debit: '5101', credit: '2101' },
  payroll: { debit: '5102', credit: '2301' },
  tax: { debit: '6101', credit: '2201' },
  budget: { debit: '6101', credit: '1101' },
  orchestrator: { debit: '6101', credit: '1101' },
  default: { debit: '6101', credit: '1101' }
};

function nowIso() { return new Date().toISOString(); }
function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}
function toNum(v) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}
function jalaliApprox(d) {
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(d || new Date());
  } catch (e) { return ''; }
}

function isPostedRaw(v) {
  if (!v) return false;
  const st = String(v.status || '').toLowerCase().trim();
  const fa = String(v['وضعیت'] || v.statusFa || '').trim();
  if (st === 'posted' || st === 'final' || st === 'closed') return true;
  if (fa === 'قطعی' || fa === 'دائم' || fa === 'posted' || fa === 'نهایی') return true;
  if (st === 'قطعی' || st === 'دائم') return true;
  return false;
}

function parseDay(s) {
  if (!s) return null;
  const t = String(s).trim();
  if (!t) return null;
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}

function voucherInRange(v, from, to) {
  if (!from && !to) return true;
  const raw = v.date || v.at || '';
  const d = parseDay(raw) || (raw ? new Date(raw) : null);
  if (!d || Number.isNaN(d.getTime())) return true;
  if (from) {
    const f = parseDay(from);
    if (f && d < f) return false;
  }
  if (to) {
    const t = parseDay(to);
    if (t) {
      const end = new Date(t.getTime());
      end.setUTCHours(23, 59, 59, 999);
      if (d > end) return false;
    }
  }
  return true;
}

function listVouchersFiltered(db, opts) {
  opts = opts || {};
  return listVouchers(db, opts).filter(function (v) {
    return voucherInRange(v, opts.from, opts.to);
  });
}

function normalizeDb(raw) {
  const wrap = raw && typeof raw === 'object' ? raw : {};
  let payload = wrap.payload;
  if (!payload || typeof payload !== 'object') {
    payload = { version: 3, stores: { code: [], voucher: [] }, meta: { engine: 'accounting-engine-v3.2' } };
  }
  if (!payload.stores) payload.stores = {};
  if (!Array.isArray(payload.stores.code)) payload.stores.code = [];
  if (!Array.isArray(payload.stores.voucher)) payload.stores.voucher = [];
  if (!payload.meta) payload.meta = {};
  if (!payload.meta.importedEffectIds) payload.meta.importedEffectIds = [];
  return {
    version: wrap.version || 1,
    updatedAt: wrap.updatedAt || null,
    updatedBy: wrap.updatedBy || null,
    payload
  };
}

function ensureChart(db) {
  const codes = db.payload.stores.code;
  if (codes.length === 0) {
    DEFAULT_CHART.forEach((a) => {
      codes.push({
        id: 'seed_' + a.code, deleted: false, code: a.code, name: a.name, type: a.type, active: true,
        'کد': a.code, 'نام': a.name, 'وضعیت': 'فعال'
      });
    });
  }
  return db;
}

function listAccounts(db) {
  return (db.payload.stores.code || [])
    .filter((x) => x && !x.deleted)
    .map((x) => ({
      id: x.id,
      code: String(x.code || x['کد'] || ''),
      name: String(x.name || x['نام'] || ''),
      type: x.type || 'other',
      active: x.active !== false && x['وضعیت'] !== 'غیرفعال'
    }))
    .filter((x) => x.code)
    .sort((a, b) => a.code.localeCompare(b.code, 'en'));
}

function addAccount(db, body, user) {
  const code = String(body.code || '').trim();
  const name = String(body.name || '').trim();
  if (!/^\d{3,6}$/.test(code)) return { ok: false, error: 'کد حساب باید ۳ تا ۶ رقم باشد' };
  if (!name) return { ok: false, error: 'نام حساب الزامی است' };
  if (listAccounts(db).some((a) => a.code === code)) return { ok: false, error: 'کد حساب تکراری است' };
  const row = {
    id: uid('acc'), deleted: false, code, name, type: String(body.type || 'other'), active: true,
    'کد': code, 'نام': name, 'وضعیت': 'فعال', at: nowIso(), by: user || 'admin'
  };
  db.payload.stores.code.push(row);
  return { ok: true, account: listAccounts(db).find((a) => a.code === code) };
}

function normalizeVoucherView(v) {
  const lines = Array.isArray(v.lines) ? v.lines
    : (Array.isArray(v['ردیه‌ها']) ? v['ردیه‌ها'] : (Array.isArray(v['ردیف‌ها']) ? v['ردیف‌ها'] : []));
  const mapped = lines.map((l) => ({
    code: String(l.code || ''),
    desc: String(l.desc || l.name || ''),
    debit: toNum(l.debit),
    credit: toNum(l.credit)
  }));
  const debit = mapped.reduce((s, l) => s + l.debit, 0);
  const credit = mapped.reduce((s, l) => s + l.credit, 0);
  const posted = isPostedRaw(v);
  return {
    id: v.id,
    number: String(v.number || v['شماره'] || ''),
    date: v.date || v.at || '',
    dateFa: v.dateFa || v['تاریخ'] || '',
    type: v.type || v['نوع'] || 'عمومی',
    status: posted ? 'posted' : 'temp',
    statusFa: posted ? 'قطعی' : 'موقت',
    description: v.description || v['شرح'] || '',
    debit, credit,
    balanced: Math.abs(debit - credit) < 0.01,
    lines: mapped,
    source: v.source || '',
    by: v.by || '',
    at: v.at || '',
    localId: v.localId || v.clientId || null,
    effectId: v.effectId || null
  };
}

function listVouchers(db, opts) {
  opts = opts || {};
  let rows = (db.payload.stores.voucher || []).filter((v) => v && !v.deleted);
  const mapped = rows.map(normalizeVoucherView);
  if (opts.status) {
    const want = String(opts.status);
    return mapped.filter((v) => {
      if (want === 'موقت' || want === 'temp') return v.status === 'temp';
      if (want === 'قطعی' || want === 'posted') return v.status === 'posted';
      return v.status === want || v.statusFa === want;
    });
  }
  return mapped;
}

function findRawVoucher(db, id) {
  return (db.payload.stores.voucher || []).find((v) => v && !v.deleted && (
    v.id === id || v.localId === id || v.clientId === id || v.effectId === id ||
    String(v.number || v['شماره'] || '') === String(id)
  ));
}

function validateLines(lines, accounts) {
  if (!Array.isArray(lines) || lines.length < 2) {
    return { ok: false, error: 'حداقل دو ردیف بدهکار/بستانکار لازم است' };
  }
  const codeSet = new Set(accounts.map((a) => a.code));
  let debit = 0;
  let credit = 0;
  const clean = [];
  for (const l of lines) {
    const code = String(l.code || '').trim();
    const d = toNum(l.debit);
    const c = toNum(l.credit);
    if (!codeSet.has(code)) return { ok: false, error: 'کد حساب نامعتبر: ' + code };
    if (d < 0 || c < 0) return { ok: false, error: 'مبلغ منفی مجاز نیست' };
    if (d > 0 && c > 0) return { ok: false, error: 'در یک ردیف فقط بدهکار یا بستانکار' };
    if (d === 0 && c === 0) continue;
    debit += d;
    credit += c;
    clean.push({ code, desc: String(l.desc || l.name || ''), debit: d, credit: c });
  }
  if (clean.length < 2) return { ok: false, error: 'حداقل دو ردیف با مبلغ لازم است' };
  if (Math.abs(debit - credit) > 0.009) {
    return { ok: false, error: 'سند تراز نیست. بدهکار=' + debit + ' بستانکار=' + credit };
  }
  return { ok: true, lines: clean, debit, credit };
}

function nextVoucherNumber(db) {
  const nums = (db.payload.stores.voucher || [])
    .map((v) => parseInt(String(v.number || v['شماره'] || '0'), 10))
    .filter((n) => Number.isFinite(n));
  return String((nums.length ? Math.max.apply(null, nums) : 0) + 1);
}

function createVoucher(db, body, user) {
  const accounts = listAccounts(db);
  const existingId = body.id || body.localId || body.clientId || null;
  if (existingId) {
    const found = findRawVoucher(db, existingId);
    if (found) {
      return { ok: true, skipped: true, voucher: normalizeVoucherView(found) };
    }
  }
  if (body.effectId) {
    const foundFx = findRawVoucher(db, body.effectId);
    if (foundFx) return { ok: true, skipped: true, voucher: normalizeVoucherView(foundFx) };
  }

  const v = validateLines(body.lines || body['ردیف‌ها'] || body['ردیه‌ها'] || [], accounts);
  if (!v.ok) return v;

  const status = body.post === true || body.status === 'posted' || body['وضعیت'] === 'قطعی' || body['وضعیت'] === 'دائم'
    ? 'posted' : 'temp';
  const number = String(body.number || body['شماره'] || nextVoucherNumber(db));
  const at = body.at || body.date || nowIso();
  const dateFa = body.dateFa || body['تاریخ'] || jalaliApprox(new Date(at));
  const desc = String(body.description || body['شرح'] || '').trim() || 'سند حسابداری';
  const id = body.id || uid('vch');

  const row = {
    id,
    localId: body.localId || body.clientId || (body.id ? body.id : null),
    effectId: body.effectId || null,
    at,
    by: user || body.by || 'admin',
    deleted: false,
    number,
    date: at,
    dateFa,
    type: String(body.type || body['نوع'] || 'عمومی'),
    status,
    description: desc,
    'شماره': number,
    'تاریخ': dateFa,
    'نوع': String(body.type || body['نوع'] || 'عمومی'),
    'وضعیت': status === 'posted' ? 'قطعی' : 'موقت',
    'شرح': desc,
    'بدهکار': String(v.debit),
    'بستانکار': String(v.credit),
    'کد حساب': v.lines.map((l) => l.code).join('، '),
    'ردیه‌ها': v.lines,
    'ردیف‌ها': v.lines,
    lines: v.lines,
    source: body.source || 'accounting-ui',
    confidence: body.confidence != null ? body.confidence : null
  };
  db.payload.stores.voucher.unshift(row);
  if (body.effectId) {
    const ids = db.payload.meta.importedEffectIds || [];
    if (ids.indexOf(body.effectId) < 0) ids.push(body.effectId);
    db.payload.meta.importedEffectIds = ids;
  }
  return { ok: true, voucher: normalizeVoucherView(row) };
}

function importLocalBatch(db, items, user) {
  const results = [];
  let imported = 0;
  let skipped = 0;
  let failed = 0;
  (items || []).forEach((item) => {
    const r = createVoucher(db, item, user);
    if (!r.ok) {
      failed++;
      results.push({ ok: false, error: r.error, id: item && item.id });
      return;
    }
    if (r.skipped) skipped++;
    else imported++;
    results.push({ ok: true, skipped: !!r.skipped, voucher: r.voucher });
  });
  return { ok: true, imported, skipped, failed, results };
}

function effectToVoucherBody(fx) {
  if (!fx || fx.deleted) return null;
  const amount = toNum(fx.amount);
  if (!amount) return null;
  const src = String(fx.source || fx.module || fx.from || 'default').toLowerCase();
  const map = SOURCE_ACCOUNT_MAP[src] || SOURCE_ACCOUNT_MAP.default;
  let debitCode = String(fx.debitCode || fx.codeDebit || map.debit);
  let creditCode = String(fx.creditCode || fx.codeCredit || map.credit);
  const desc = String(fx.description || fx.subject || fx.note || ('اثر ماژول ' + src));
  return {
    id: 'fx_' + (fx.id || uid('e')),
    effectId: fx.id || null,
    description: desc,
    dateFa: fx.dateFa || fx.date || '',
    source: 'effect:' + src,
    post: false,
    lines: [
      { code: debitCode, desc: desc, debit: amount, credit: 0 },
      { code: creditCode, desc: desc, debit: 0, credit: amount }
    ]
  };
}

function importEffects(db, effects, user) {
  const results = [];
  let imported = 0;
  let skipped = 0;
  let failed = 0;
  (effects || []).forEach((fx) => {
    const body = effectToVoucherBody(fx);
    if (!body) {
      skipped++;
      results.push({ ok: true, skipped: true, reason: 'empty' });
      return;
    }
    const r = createVoucher(db, body, user);
    if (!r.ok) {
      failed++;
      results.push({ ok: false, error: r.error, effectId: fx.id });
      return;
    }
    if (r.skipped) skipped++;
    else imported++;
    results.push({ ok: true, skipped: !!r.skipped, voucher: r.voucher });
  });
  return { ok: true, imported, skipped, failed, results };
}

function setVoucherStatus(db, id, status, user) {
  const list = db.payload.stores.voucher || [];
  const idx = list.findIndex((v) => v && (
    v.id === id || v.localId === id || v.effectId === id ||
    String(v.number || v['شماره'] || '') === String(id)
  ));
  if (idx < 0) return { ok: false, error: 'سند یافت نشد' };
  const v = list[idx];
  if (v.deleted) return { ok: false, error: 'سند حذف شده است' };
  if (status === 'posted') {
    const view = normalizeVoucherView(v);
    if (!view.balanced) return { ok: false, error: 'سند تراز نیست' };
    v.status = 'posted';
    v['وضعیت'] = 'قطعی';
  } else if (status === 'temp') {
    v.status = 'temp';
    v['وضعیت'] = 'موقت';
  } else if (status === 'deleted') {
    v.deleted = true;
  } else return { ok: false, error: 'وضعیت نامعتبر' };
  v.updatedAt = nowIso();
  v.updatedBy = user || 'admin';
  list[idx] = v;
  return { ok: true, voucher: normalizeVoucherView(v) };
}

/** Mark all balanced temp vouchers as posted */
function postAllTemp(db, user) {
  const list = db.payload.stores.voucher || [];
  let posted = 0;
  let skipped = 0;
  let failed = 0;
  const results = [];
  list.forEach((v) => {
    if (!v || v.deleted) return;
    if (isPostedRaw(v)) { skipped++; return; }
    const view = normalizeVoucherView(v);
    if (!view.balanced) {
      failed++;
      results.push({ id: v.id, ok: false, error: 'تراز نیست' });
      return;
    }
    v.status = 'posted';
    v['وضعیت'] = 'قطعی';
    v.updatedAt = nowIso();
    v.updatedBy = user || 'admin';
    posted++;
    results.push({ id: v.id, number: view.number, ok: true });
  });
  return { ok: true, posted, skipped, failed, results };
}

function trialBalance(db, opts) {
  opts = opts || {};
  const onlyPosted = opts.onlyPosted !== false;
  const accounts = listAccounts(db);
  const map = {};
  accounts.forEach((a) => {
    map[a.code] = { code: a.code, name: a.name, type: a.type, debit: 0, credit: 0 };
  });
  listVouchersFiltered(db, opts).forEach((v) => {
    if (onlyPosted && v.status !== 'posted') return;
    (v.lines || []).forEach((l) => {
      if (!map[l.code]) map[l.code] = { code: l.code, name: l.desc || l.code, type: 'other', debit: 0, credit: 0 };
      map[l.code].debit += l.debit;
      map[l.code].credit += l.credit;
    });
  });
  const rows = Object.keys(map).sort().map((code) => {
    const r = map[code];
    const bal = r.debit - r.credit;
    return {
      code: r.code, name: r.name, type: r.type, debit: r.debit, credit: r.credit, balance: bal,
      balanceSide: bal > 0 ? 'debit' : (bal < 0 ? 'credit' : 'zero')
    };
  }).filter((r) => r.debit || r.credit || opts.includeZero);
  const totalDebit = rows.reduce((s, r) => s + r.debit, 0);
  const totalCredit = rows.reduce((s, r) => s + r.credit, 0);
  return {
    ok: true, onlyPosted, from: opts.from || null, to: opts.to || null, rows, totalDebit, totalCredit,
    balanced: Math.abs(totalDebit - totalCredit) < 0.01
  };
}

function ledger(db, code, opts) {
  opts = opts || {};
  code = String(code || '').trim();
  if (!code) return { ok: false, error: 'کد حساب لازم است' };
  const onlyPosted = opts.onlyPosted !== false;
  const entries = [];
  listVouchersFiltered(db, opts).forEach((v) => {
    if (onlyPosted && v.status !== 'posted') return;
    (v.lines || []).forEach((l) => {
      if (l.code !== code) return;
      entries.push({
        voucherId: v.id, number: v.number, dateFa: v.dateFa, description: v.description,
        status: v.status, debit: l.debit, credit: l.credit, lineDesc: l.desc
      });
    });
  });
  let run = 0;
  entries.reverse();
  const withRun = entries.map((e) => {
    run += e.debit - e.credit;
    return Object.assign({}, e, { runningBalance: run });
  });
  withRun.reverse();
  return { ok: true, code, from: opts.from || null, to: opts.to || null, entries: withRun, balance: run };
}

function journal(db, opts) {
  opts = opts || {};
  const onlyPosted = opts.onlyPosted !== false;
  const rows = [];
  listVouchersFiltered(db, opts).forEach((v) => {
    if (onlyPosted && v.status !== 'posted') return;
    (v.lines || []).forEach((l, i) => {
      rows.push({
        voucherId: v.id, number: v.number, dateFa: v.dateFa, status: v.status, statusFa: v.statusFa,
        description: v.description, lineNo: i + 1, code: l.code, lineDesc: l.desc,
        debit: l.debit, credit: l.credit
      });
    });
  });
  rows.sort((a, b) => String(a.number).localeCompare(String(b.number), 'en', { numeric: true }));
  return {
    ok: true, onlyPosted, from: opts.from || null, to: opts.to || null, rows,
    totalDebit: rows.reduce((s, r) => s + r.debit, 0),
    totalCredit: rows.reduce((s, r) => s + r.credit, 0)
  };
}

function generalLedger(db, opts) {
  opts = opts || {};
  const onlyPosted = opts.onlyPosted !== false;
  const accounts = listAccounts(db);
  const sections = [];
  accounts.forEach((a) => {
    const led = ledger(db, a.code, opts);
    if (!(led.entries || []).length && !opts.includeZero) return;
    sections.push({ code: a.code, name: a.name, type: a.type, balance: led.balance, entries: led.entries || [] });
  });
  return { ok: true, onlyPosted, from: opts.from || null, to: opts.to || null, sections, accountCount: sections.length };
}

function summary(db) {
  const accounts = listAccounts(db);
  const vouchers = listVouchers(db);
  const tb = trialBalance(db, { onlyPosted: true });
  return {
    ok: true,
    accountCount: accounts.length,
    voucherCount: vouchers.length,
    tempCount: vouchers.filter((v) => v.status === 'temp').length,
    postedCount: vouchers.filter((v) => v.status === 'posted').length,
    trialBalanced: tb.balanced,
    totalDebit: tb.totalDebit,
    totalCredit: tb.totalCredit,
    engine: 'v3.2'
  };
}

function touch(db, user) {
  db.updatedAt = nowIso();
  db.updatedBy = user || 'admin';
  db.version = (db.version || 0) + 1;
  if (db.payload) {
    db.payload.updatedAt = db.updatedAt;
  }
  return db;
}

module.exports = {
  DEFAULT_CHART,
  normalizeDb,
  ensureChart,
  listAccounts,
  addAccount,
  listVouchers,
  listVouchersFiltered,
  createVoucher,
  importLocalBatch,
  importEffects,
  setVoucherStatus,
  postAllTemp,
  trialBalance,
  ledger,
  journal,
  generalLedger,
  summary,
  touch,
  isPostedRaw,
  normalizeVoucherView
};
