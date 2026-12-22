/** /api/accounting/* routes v11 — company name + reports */
'use strict';

const path = require('path');
const engine = require('./accounting-engine');

function safeRequire(name) {
  try { return require(name); }
  catch (e) {
    console.error('[accounting-routes] optional module missing:', name, e && e.message);
    return null;
  }
}

const pnl = safeRequire('./accounting-pnl') || {
  profitLoss: function () { return { ok: false, error: 'ماژول pnl نصب نیست' }; },
  closePeriod: function () { return { ok: false, error: 'ماژول pnl نصب نیست' }; }
};
const bs = safeRequire('./accounting-balance-sheet') || {
  balanceSheet: function () { return { ok: false, error: 'ماژول balance-sheet نصب نیست' }; },
  exportTrialCsv: function () { return ''; },
  exportPlCsv: function () { return ''; },
  exportBsCsv: function () { return ''; }
};
const locks = safeRequire('./accounting-period-lock') || {
  ensureMeta: function (db) { return db; },
  listLocks: function () { return []; },
  addLock: function () { return { ok: false, error: 'ماژول قفل نصب نیست' }; },
  removeLock: function () { return { ok: false, error: 'ماژول قفل نصب نیست' }; },
  guardDate: function () { return { ok: true }; }
};
const opening = safeRequire('./accounting-opening') || {
  suggestFromBalanceSheet: function () { return { ok: false, error: 'ماژول افتتاحیه نصب نیست' }; },
  createOpeningVoucher: function () { return { ok: false, error: 'ماژول افتتاحیه نصب نیست' }; }
};
const cashflow = safeRequire('./accounting-cashflow') || {
  cashFlow: function () { return { ok: false, error: 'ماژول جریان نقد نصب نیست' }; },
  exportCashFlowCsv: function () { return '\uFEFF'; }
};
const dash = safeRequire('./accounting-dashboard');
const recon = safeRequire('./accounting-bank-reconcile');
const company = safeRequire('./accounting-company') || {
  getCompany: function (db) {
    const m = (db && db.payload && db.payload.meta) || {};
    return { ok: true, companyName: m.companyName || '', subtitle: m.subtitle || '', fiscalYear: m.fiscalYear || '' };
  },
  setCompany: function (db, body) {
    if (!db.payload) db.payload = {};
    if (!db.payload.meta) db.payload.meta = {};
    const name = String((body && (body.companyName || body.company || body.name)) || '').trim();
    if (!name) return { ok: false, error: 'نام شرکت خالی است' };
    db.payload.meta.companyName = name;
    return { ok: true, companyName: name };
  }
};

function dateOpts(url) {
  return {
    onlyPosted: url.searchParams.get('all') !== '1',
    includeZero: url.searchParams.get('zero') === '1',
    from: url.searchParams.get('from') || undefined,
    to: url.searchParams.get('to') || undefined
  };
}

async function handle(ctx) {
  const {
    req, res, url, pathname, method, tokenGet, can, canAccessModule,
    loadJson, saveJson, modPath, appendAudit, readBody, send
  } = ctx;

  if (!pathname.startsWith('/api/accounting')) return false;

  const s = tokenGet(req);
  if (!s) { send(res, 401, { ok: false, error: 'وارد نشده' }); return true; }
  if (!canAccessModule(s.role, 'accounting')) {
    send(res, 403, { ok: false, error: 'دسترسی به ماژول حسابداری نیست' }); return true;
  }

  const fp = modPath('accounting');
  function loadDb() {
    let db = engine.normalizeDb(loadJson(fp, null));
    db = engine.ensureChart(db);
    locks.ensureMeta(db);
    return db;
  }
  function saveDb(db, user) {
    engine.touch(db, user);
    saveJson(fp, db);
    try { appendAudit({ action: 'accounting_save', user: user || s.user, version: db.version }); } catch (e) {}
  }
  function sendCsv(filename, csv) {
    const body = Buffer.from(csv || '', 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + filename + '"',
      'Content-Length': body.length,
      'Cache-Control': 'no-store'
    });
    res.end(body);
  }

  if (pathname === '/api/accounting/summary' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    const db = loadDb();
    if (!loadJson(fp, null)) saveDb(db, s.user);
    const sum = engine.summary(db);
    sum.periodLocks = locks.listLocks(db).length;
    sum.lastOpening = (db.payload.meta && db.payload.meta.lastOpening) || null;
    const c = company.getCompany(db);
    sum.companyName = c.companyName || '';
    sum.meta = db.payload.meta || {};
    send(res, 200, sum); return true;
  }

  if (pathname === '/api/accounting/company' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, company.getCompany(loadDb())); return true;
  }

  if (pathname === '/api/accounting/company' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
    const r = company.setCompany(db, body, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    saveDb(db, s.user);
    try { appendAudit({ action: 'company_name_set', user: s.user, companyName: r.companyName }); } catch (e) {}
    send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/dashboard' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    if (!dash) { send(res, 500, { ok: false, error: 'ماژول dashboard نصب نیست — git pull' }); return true; }
    const dataDir = path.dirname(modPath('accounting'));
    send(res, 200, dash.buildDashboard(loadDb(), dataDir, {
      from: url.searchParams.get('from') || undefined,
      to: url.searchParams.get('to') || undefined
    })); return true;
  }

  if (pathname === '/api/accounting/bank-reconcile/suggest' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    if (!recon) { send(res, 500, { ok: false, error: 'ماژول bank-reconcile نصب نیست' }); return true; }
    const dataDir = path.dirname(modPath('accounting'));
    send(res, 200, recon.suggest(loadDb(), dataDir)); return true;
  }

  if (pathname === '/api/accounting/bank-reconcile/apply' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    if (!recon) { send(res, 500, { ok: false, error: 'ماژول bank-reconcile نصب نیست' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
    const dataDir = path.dirname(modPath('accounting'));
    body.dataDir = dataDir;
    const r = recon.applySuggestion(db, body, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    if (!r.skipped) saveDb(db, s.user);
    try { appendAudit({ action: 'bank_reconcile', user: s.user, kind: body.kind, voucherId: r.voucher && r.voucher.id }); } catch (e) {}
    send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/accounts' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, { ok: true, items: engine.listAccounts(loadDb()) }); return true;
  }
  if (pathname === '/api/accounting/accounts' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
    const r = engine.addAccount(db, body, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    saveDb(db, s.user); send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/vouchers' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    const status = url.searchParams.get('status') || '';
    const opts = Object.assign({ status: status || undefined }, dateOpts(url));
    const items = engine.listVouchersFiltered
      ? engine.listVouchersFiltered(loadDb(), opts)
      : engine.listVouchers(loadDb(), opts);
    send(res, 200, { ok: true, items: items, total: items.length, from: opts.from || null, to: opts.to || null });
    return true;
  }
  if (pathname === '/api/accounting/vouchers' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
    const dateIso = body.at || body.date || new Date().toISOString();
    const willPost = body.post === true || body.status === 'posted' || body['وضعیت'] === 'قطعی' || body['وضعیت'] === 'دائم';
    const g = locks.guardDate(db, dateIso, willPost ? 'ثبت قطعی سند' : 'ثبت سند');
    if (!g.ok) { send(res, 400, g); return true; }
    const r = engine.createVoucher(db, body, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    if (!r.skipped) saveDb(db, s.user);
    send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/import-local' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const body = await readBody(req);
    const items = Array.isArray(body.items) ? body.items : (Array.isArray(body.vouchers) ? body.vouchers : []);
    const db = loadDb();
    const filtered = [];
    const blocked = [];
    items.forEach(function (it) {
      const d = (it && (it.at || it.date)) || new Date().toISOString();
      const g = locks.guardDate(db, d, 'واردات سند');
      if (!g.ok) blocked.push({ id: it && it.id, error: g.error });
      else filtered.push(it);
    });
    const r = engine.importLocalBatch(db, filtered, s.user);
    r.blocked = blocked.length;
    r.blockedItems = blocked;
    if (r.imported > 0) saveDb(db, s.user);
    send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/import-effects' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const body = await readBody(req);
    let effects = Array.isArray(body.items) ? body.items : (Array.isArray(body.effects) ? body.effects : []);
    if (!effects.length) {
      try {
        const dataDir = path.dirname(modPath('accounting'));
        const rootData = path.dirname(dataDir);
        const candidates = [path.join(rootData, 'effects.json'), path.join(dataDir, 'effects.json')];
        for (let i = 0; i < candidates.length; i++) {
          const j = loadJson(candidates[i], null);
          if (j && Array.isArray(j.items)) { effects = j.items; break; }
          if (Array.isArray(j)) { effects = j; break; }
        }
      } catch (e) {}
    }
    const db = loadDb();
    const r = engine.importEffects(db, effects, s.user);
    if (r.imported > 0) saveDb(db, s.user);
    send(res, 200, r); return true;
  }

  const vm = pathname.match(/^\/api\/accounting\/vouchers\/([A-Za-z0-9_-]+)\/(post|unpost|delete)$/);
  if (vm && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const db = loadDb();
    if (vm[2] === 'post') {
      const list = engine.listVouchers(db);
      const found = list.find(function (v) { return v.id === vm[1]; });
      const dateIso = (found && (found.date || found.at)) || new Date().toISOString();
      const g = locks.guardDate(db, dateIso, 'قطعی‌سازی');
      if (!g.ok) { send(res, 400, g); return true; }
    }
    const status = vm[2] === 'post' ? 'posted' : (vm[2] === 'unpost' ? 'temp' : 'deleted');
    const r = engine.setVoucherStatus(db, vm[1], status, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    saveDb(db, s.user); send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/trial-balance' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, engine.trialBalance(loadDb(), dateOpts(url))); return true;
  }
  if (pathname === '/api/accounting/ledger' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    const r = engine.ledger(loadDb(), url.searchParams.get('code') || '', dateOpts(url));
    send(res, r.ok ? 200 : 400, r); return true;
  }
  if (pathname === '/api/accounting/journal' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, engine.journal(loadDb(), dateOpts(url))); return true;
  }
  if (pathname === '/api/accounting/general-ledger' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, engine.generalLedger(loadDb(), dateOpts(url))); return true;
  }

  if (pathname === '/api/accounting/profit-loss' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, pnl.profitLoss(loadDb(), dateOpts(url))); return true;
  }

  if (pathname === '/api/accounting/balance-sheet' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, bs.balanceSheet(loadDb(), dateOpts(url))); return true;
  }

  if (pathname === '/api/accounting/cash-flow' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, cashflow.cashFlow(loadDb(), dateOpts(url))); return true;
  }

  if (pathname === '/api/accounting/export/trial-balance.csv' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    sendCsv('trial-balance.csv', bs.exportTrialCsv(loadDb(), dateOpts(url))); return true;
  }
  if (pathname === '/api/accounting/export/profit-loss.csv' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    sendCsv('profit-loss.csv', bs.exportPlCsv(loadDb(), dateOpts(url))); return true;
  }
  if (pathname === '/api/accounting/export/balance-sheet.csv' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    sendCsv('balance-sheet.csv', bs.exportBsCsv(loadDb(), dateOpts(url))); return true;
  }
  if (pathname === '/api/accounting/export/cash-flow.csv' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    sendCsv('cash-flow.csv', cashflow.exportCashFlowCsv(loadDb(), dateOpts(url))); return true;
  }

  if (pathname === '/api/accounting/close-period' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const role = String(s.role || '');
    if (role !== 'admin' && role !== 'ceo' && role !== 'manager') {
      send(res, 403, { ok: false, error: 'فقط مدیر مجاز به بستن دوره است' }); return true;
    }
    const body = await readBody(req);
    if (!body || body.confirm !== true) {
      send(res, 400, { ok: false, error: 'برای بستن دوره confirm:true لازم است' }); return true;
    }
    const db = loadDb();
    const r = pnl.closePeriod(db, s.user, { description: body.description });
    if (!r.ok) { send(res, 400, r); return true; }
    if (!r.skipped) saveDb(db, s.user);
    try {
      appendAudit({
        action: 'period_close', user: s.user,
        voucherId: r.voucher && r.voucher.id,
        netProfit: r.profitLoss && r.profitLoss.netProfit
      });
    } catch (e) {}
    send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/opening/suggest' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, opening.suggestFromBalanceSheet(loadDb(), { onlyPosted: url.searchParams.get('all') !== '1' })); return true;
  }
  if (pathname === '/api/accounting/opening' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const role = String(s.role || '');
    if (role !== 'admin' && role !== 'ceo' && role !== 'manager') {
      send(res, 403, { ok: false, error: 'فقط مدیر مجاز به سند افتتاحیه است' }); return true;
    }
    const body = await readBody(req);
    if (!body || body.confirm !== true) {
      send(res, 400, { ok: false, error: 'برای ثبت افتتاحیه confirm:true لازم است' }); return true;
    }
    const db = loadDb();
    const dateIso = body.date || body.at || new Date().toISOString();
    const g = locks.guardDate(db, dateIso, 'سند افتتاحیه');
    if (!g.ok) { send(res, 400, g); return true; }
    const r = opening.createOpeningVoucher(db, body, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    if (!r.skipped) saveDb(db, s.user);
    try {
      appendAudit({ action: 'opening_voucher', user: s.user, voucherId: r.voucher && r.voucher.id });
    } catch (e) {}
    send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/period-locks' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, { ok: true, items: locks.listLocks(loadDb()) }); return true;
  }
  if (pathname === '/api/accounting/period-locks' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const role = String(s.role || '');
    if (role !== 'admin' && role !== 'ceo' && role !== 'manager') {
      send(res, 403, { ok: false, error: 'فقط مدیر می‌تواند دوره را قفل کند' }); return true;
    }
    const body = await readBody(req);
    const db = loadDb();
    const r = locks.addLock(db, body, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    saveDb(db, s.user);
    try { appendAudit({ action: 'period_lock_add', user: s.user, lockId: r.lock.id }); } catch (e) {}
    send(res, 200, r); return true;
  }
  const lm = pathname.match(/^\/api\/accounting\/period-locks\/([A-Za-z0-9_-]+)$/);
  if (lm && method === 'DELETE') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const role = String(s.role || '');
    if (role !== 'admin' && role !== 'ceo' && role !== 'manager') {
      send(res, 403, { ok: false, error: 'فقط مدیر می‌تواند قفل را بردارد' }); return true;
    }
    const db = loadDb();
    const r = locks.removeLock(db, lm[1], s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    saveDb(db, s.user);
    try { appendAudit({ action: 'period_lock_remove', user: s.user, lockId: lm[1] }); } catch (e) {}
    send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/health' && method === 'GET') {
    send(res, 200, { ok: true, module: 'accounting', engine: 'v11-company' }); return true;
  }

  send(res, 404, { ok: false, error: 'accounting api not found', path: pathname });
  return true;
}

module.exports = { handle };
