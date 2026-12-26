/** Ensure effectToVoucherBody is available even on older engine builds */
'use strict';

function patchEngine(engine) {
  if (!engine || typeof engine !== 'object') return engine;
  if (typeof engine.effectToVoucherBody === 'function') return engine;

  // Rebuild minimal converter compatible with importEffects/createVoucher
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

  function toNum(v) {
    const n = Number(String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  engine.effectToVoucherBody = function effectToVoucherBody(fx) {
    if (!fx || fx.deleted) return null;
    const amount = toNum(fx.amount);
    if (!amount) return null;
    const src = String(fx.source || fx.module || fx.from || 'default').toLowerCase();
    const map = SOURCE_ACCOUNT_MAP[src] || SOURCE_ACCOUNT_MAP.default;
    const debitCode = String(fx.debitCode || fx.codeDebit || map.debit);
    const creditCode = String(fx.creditCode || fx.codeCredit || map.credit);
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
  };

  if (typeof engine.importEffects !== 'function' && typeof engine.createVoucher === 'function') {
    engine.importEffects = function (db, effects, user) {
      const results = [];
      let imported = 0, skipped = 0, failed = 0;
      (effects || []).forEach(function (fx) {
        const body = engine.effectToVoucherBody(fx);
        if (!body) { skipped++; results.push({ ok: true, skipped: true }); return; }
        const r = engine.createVoucher(db, body, user);
        if (!r || !r.ok) { failed++; results.push({ ok: false, error: r && r.error }); return; }
        if (r.skipped) skipped++; else imported++;
        results.push({ ok: true, skipped: !!r.skipped, voucher: r.voucher });
      });
      return { ok: true, imported: imported, skipped: skipped, failed: failed, results: results };
    };
  }

  return engine;
}

module.exports = { patchEngine: patchEngine };
