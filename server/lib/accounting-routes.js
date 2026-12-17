/** /api/accounting/* routes */
'use strict';

const engine = require('./accounting-engine');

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
    return engine.ensureChart(db);
  }
  function saveDb(db, user) {
    engine.touch(db, user);
    saveJson(fp, db);
    try { appendAudit({ action: 'accounting_save', user: user || s.user, version: db.version }); } catch (e) {}
  }

  if (pathname === '/api/accounting/summary' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    const db = loadDb();
    if (!loadJson(fp, null)) saveDb(db, s.user);
    send(res, 200, engine.summary(db)); return true;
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
    const db = loadDb();
    const items = engine.listVouchers(db, status ? { status } : {});
    send(res, 200, { ok: true, items, total: items.length }); return true;
  }
  if (pathname === '/api/accounting/vouchers' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
    const r = engine.createVoucher(db, body, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    saveDb(db, s.user); send(res, 200, r); return true;
  }

  const vm = pathname.match(/^\/api\/accounting\/vouchers\/([A-Za-z0-9_-]+)\/(post|unpost|delete)$/);
  if (vm && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const status = vm[2] === 'post' ? 'posted' : (vm[2] === 'unpost' ? 'temp' : 'deleted');
    const db = loadDb();
    const r = engine.setVoucherStatus(db, vm[1], status, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    saveDb(db, s.user); send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/trial-balance' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    const onlyPosted = url.searchParams.get('all') !== '1';
    send(res, 200, engine.trialBalance(loadDb(), { onlyPosted, includeZero: url.searchParams.get('zero') === '1' }));
    return true;
  }

  if (pathname === '/api/accounting/ledger' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    const r = engine.ledger(loadDb(), url.searchParams.get('code') || '', { onlyPosted: url.searchParams.get('all') !== '1' });
    send(res, r.ok ? 200 : 400, r); return true;
  }

  if (pathname === '/api/accounting/journal' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, engine.journal(loadDb(), { onlyPosted: url.searchParams.get('all') !== '1' }));
    return true;
  }

  if (pathname === '/api/accounting/general-ledger' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, engine.generalLedger(loadDb(), {
      onlyPosted: url.searchParams.get('all') !== '1',
      includeZero: url.searchParams.get('zero') === '1'
    }));
    return true;
  }

  if (pathname === '/api/accounting/health' && method === 'GET') {
    send(res, 200, { ok: true, module: 'accounting', engine: 'v2' }); return true;
  }

  send(res, 404, { ok: false, error: 'accounting api not found', path: pathname });
  return true;
}

module.exports = { handle };
