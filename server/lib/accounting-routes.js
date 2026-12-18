/** /api/accounting/* routes v5 — P&L + BS + CSV export */
'use strict';

const path = require('path');
const engine = require('./accounting-engine');
const pnl = require('./accounting-pnl');
const bs = require('./accounting-balance-sheet');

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

  function sendCsv(filename, csv) {
    const body = Buffer.from(csv, 'utf8');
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
    const items = engine.listVouchers(loadDb(), status ? { status: status } : {});
    send(res, 200, { ok: true, items: items, total: items.length }); return true;
  }
  if (pathname === '/api/accounting/vouchers' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی نوشتن نیست' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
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
    const r = engine.importLocalBatch(db, items, s.user);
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
    const status = vm[2] === 'post' ? 'posted' : (vm[2] === 'unpost' ? 'temp' : 'deleted');
    const db = loadDb();
    const r = engine.setVoucherStatus(db, vm[1], status, s.user);
    if (!r.ok) { send(res, 400, r); return true; }
    saveDb(db, s.user); send(res, 200, r); return true;
  }

  if (pathname === '/api/accounting/trial-balance' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, engine.trialBalance(loadDb(), {
      onlyPosted: url.searchParams.get('all') !== '1',
      includeZero: url.searchParams.get('zero') === '1'
    })); return true;
  }
  if (pathname === '/api/accounting/ledger' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    const r = engine.ledger(loadDb(), url.searchParams.get('code') || '', { onlyPosted: url.searchParams.get('all') !== '1' });
    send(res, r.ok ? 200 : 400, r); return true;
  }
  if (pathname === '/api/accounting/journal' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, engine.journal(loadDb(), { onlyPosted: url.searchParams.get('all') !== '1' })); return true;
  }
  if (pathname === '/api/accounting/general-ledger' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, engine.generalLedger(loadDb(), {
      onlyPosted: url.searchParams.get('all') !== '1',
      includeZero: url.searchParams.get('zero') === '1'
    })); return true;
  }

  if (pathname === '/api/accounting/profit-loss' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, pnl.profitLoss(loadDb(), { onlyPosted: url.searchParams.get('all') !== '1' })); return true;
  }

  if (pathname === '/api/accounting/balance-sheet' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    send(res, 200, bs.balanceSheet(loadDb(), { onlyPosted: url.searchParams.get('all') !== '1' })); return true;
  }

  if (pathname === '/api/accounting/export/trial-balance.csv' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    sendCsv('trial-balance.csv', bs.exportTrialCsv(loadDb(), { onlyPosted: url.searchParams.get('all') !== '1' }));
    return true;
  }
  if (pathname === '/api/accounting/export/profit-loss.csv' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    sendCsv('profit-loss.csv', bs.exportPlCsv(loadDb(), { onlyPosted: url.searchParams.get('all') !== '1' }));
    return true;
  }
  if (pathname === '/api/accounting/export/balance-sheet.csv' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'دسترسی خواندن نیست' }); return true; }
    sendCsv('balance-sheet.csv', bs.exportBsCsv(loadDb(), { onlyPosted: url.searchParams.get('all') !== '1' }));
    return true;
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

  if (pathname === '/api/accounting/health' && method === 'GET') {
    send(res, 200, { ok: true, module: 'accounting', engine: 'v5-bs-csv' }); return true;
  }

  send(res, 404, { ok: false, error: 'accounting api not found', path: pathname });
  return true;
}

module.exports = { handle };
