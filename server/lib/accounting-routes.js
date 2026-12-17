/**
 * /api/accounting/* routes — returns true if handled
 */
'use strict';

const path = require('path');
const engine = require('./accounting-engine');

async function handle(ctx) {
  const { req, res, url, pathname, method, tokenGet, can, canAccessModule, loadJson, saveJson, modPath, appendAudit, readBody, send } = ctx;

  if (!pathname.startsWith('/api/accounting')) return false;

  const s = tokenGet(req);
  if (!s) {
    send(res, 401, { ok: false, error: 'وارد نشده' });
    return true;
  }
  if (!canAccessModule(s.role, 'accounting')) {
    send(res, 403, { ok: false, error: 'دسترسی به ماژول حسابداری نیست' });
    return true;
  }

  const fp = modPath('accounting');

  function loadDb() {
    let db = engine.normalizeDb(loadJson(fp, null));
    db = engine.ensureChart(db);
    return db;
  }

  function saveDb(db, user) {
    engine.touch(db, user);
    saveJson(fp, db);
    try {
      appendAudit({ action: 'accounting_save', user: user || s.user, version: db.version });
    } catch (e) {}
  }

  // GET /api/accounting/summary
  if (pathname === '/api/accounting/summary' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) {
      send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' });
      return true;
    }
    const db = loadDb();
    if (!(loadJson(fp, null))) saveDb(db, s.user);
    send(res, 200, engine.summary(db));
    return true;
  }

  // GET/POST /api/accounting/accounts
  if (pathname === '/api/accounting/accounts' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) {
      send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' });
      return true;
    }
    const db = loadDb();
    send(res, 200, { ok: true, items: engine.listAccounts(db) });
    return true;
  }

  if (pathname === '/api/accounting/accounts' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) {
      send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' });
      return true;
    }
    const body = await readBody(req);
    const db = loadDb();
    const r = engine.addAccount(db, body, s.user);
    if (!r.ok) {
      send(res, 400, r);
      return true;
    }
    saveDb(db, s.user);
    send(res, 200, r);
    return true;
  }

  // GET/POST /api/accounting/vouchers
  if (pathname === '/api/accounting/vouchers' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) {
      send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' });
      return true;
    }
    const status = url.searchParams.get('status') || '';
    const db = loadDb();
    send(res, 200, {
      ok: true,
      items: engine.listVouchers(db, status ? { status } : {}),
      total: engine.listVouchers(db).length
    });
    return true;
  }

  if (pathname === '/api/accounting/vouchers' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) {
      send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' });
      return true;
    }
    const body = await readBody(req);
    const db = loadDb();
    const r = engine.createVoucher(db, body, s.user);
    if (!r.ok) {
      send(res, 400, r);
      return true;
    }
    saveDb(db, s.user);
    send(res, 200, r);
    return true;
  }

  // POST /api/accounting/vouchers/:id/post | unpost | delete
  const vm = pathname.match(/^\/api\/accounting\/vouchers\/([A-Za-z0-9_-]+)\/(post|unpost|delete)$/);
  if (vm && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) {
      send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' });
      return true;
    }
    const id = vm[1];
    const action = vm[2];
    const status = action === 'post' ? 'posted' : (action === 'unpost' ? 'temp' : 'deleted');
    const db = loadDb();
    const r = engine.setVoucherStatus(db, id, status, s.user);
    if (!r.ok) {
      send(res, 400, r);
      return true;
    }
    saveDb(db, s.user);
    send(res, 200, r);
    return true;
  }

  // GET /api/accounting/trial-balance
  if (pathname === '/api/accounting/trial-balance' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) {
      send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' });
      return true;
    }
    const onlyPosted = url.searchParams.get('all') !== '1';
    const includeZero = url.searchParams.get('zero') === '1';
    const db = loadDb();
    send(res, 200, engine.trialBalance(db, { onlyPosted, includeZero }));
    return true;
  }

  // GET /api/accounting/ledger?code=
  if (pathname === '/api/accounting/ledger' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) {
      send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' });
      return true;
    }
    const code = url.searchParams.get('code') || '';
    const onlyPosted = url.searchParams.get('all') !== '1';
    const db = loadDb();
    const r = engine.ledger(db, code, { onlyPosted });
    send(res, r.ok ? 200 : 400, r);
    return true;
  }

  // GET /api/accounting/health
  if (pathname === '/api/accounting/health' && method === 'GET') {
    send(res, 200, { ok: true, module: 'accounting', engine: 'v1' });
    return true;
  }

  send(res, 404, { ok: false, error: 'accounting api not found', path: pathname });
  return true;
}

module.exports = { handle };
