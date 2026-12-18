/**
 * Auto-link financial effects -> accounting engine vouchers
 */
'use strict';

const path = require('path');
const engine = require('./accounting-engine');

function loadAccountingDb(loadJson, modPath) {
  const fp = modPath('accounting');
  let db = engine.normalizeDb(loadJson(fp, null));
  return engine.ensureChart(db);
}

function saveAccountingDb(db, user, saveJson, modPath, appendAudit) {
  engine.touch(db, user);
  saveJson(modPath('accounting'), db);
  try {
    if (typeof appendAudit === 'function') {
      appendAudit({ action: 'accounting_auto_effect', user: user, version: db.version });
    }
  } catch (e) {}
}

/**
 * @param {object} effect - effects.json item
 * @param {object} ctx - { loadJson, saveJson, modPath, appendAudit, user }
 * @param {object} opts - { post: boolean }
 */
function applyEffectToAccounting(effect, ctx, opts) {
  opts = opts || {};
  if (!effect || !effect.id) return { ok: false, error: 'no effect' };
  if (effect.status === 'rejected') return { ok: true, skipped: true, reason: 'rejected' };

  const db = loadAccountingDb(ctx.loadJson, ctx.modPath);
  const body = engine.effectToVoucherBody({
    id: effect.id,
    source: effect.source,
    amount: effect.amount,
    side: effect.side,
    description: effect.desc || effect.description || ('اثر ' + (effect.source || '')),
    dateFa: effect.date || '',
    accountHint: effect.accountHint
  });
  if (!body) return { ok: false, error: 'effect empty amount' };

  // optional accountHint as debit or credit override
  if (effect.accountHint && /^\d{3,6}$/.test(String(effect.accountHint).trim())) {
    const hint = String(effect.accountHint).trim();
    if (String(effect.side || 'debit') === 'credit') {
      body.lines[1].code = hint;
    } else {
      body.lines[0].code = hint;
    }
  }

  body.post = !!opts.post || effect.status === 'posted';
  body.source = 'auto-effect:' + (effect.source || 'unknown');

  const r = engine.createVoucher(db, body, ctx.user || 'admin');
  if (!r.ok) return r;

  if (!r.skipped) {
    saveAccountingDb(db, ctx.user || 'admin', ctx.saveJson, ctx.modPath, ctx.appendAudit);
  } else if (opts.post || effect.status === 'posted') {
    // ensure posted
    const st = engine.setVoucherStatus(db, r.voucher.id, 'posted', ctx.user || 'admin');
    if (st.ok) {
      saveAccountingDb(db, ctx.user || 'admin', ctx.saveJson, ctx.modPath, ctx.appendAudit);
      return { ok: true, skipped: false, voucher: st.voucher, posted: true };
    }
  }

  return {
    ok: true,
    skipped: !!r.skipped,
    voucher: r.voucher,
    voucherRef: r.voucher && r.voucher.id ? ('acct:' + r.voucher.id) : null
  };
}

module.exports = { applyEffectToAccounting };
