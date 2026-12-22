/** تطبیق مانده بانک/صندوق دفتر با ماژول عملیاتی */
'use strict';

const path = require('path');
const engine = require('./accounting-engine');
const dash = require('./accounting-dashboard');

function suggest(db, dataDir) {
  const d = dash.buildDashboard(db, dataDir, {});
  const a = d.accounting || {};
  const bankDiff = Number((d.reconciliation && d.reconciliation.bankDiff) || 0);
  const cashDiff = Number((d.reconciliation && d.reconciliation.cashDiff) || 0);

  const suggestions = [];

  // bankDiff = ledger1102 - moduleBank
  // if positive: ledger higher than module → need credit 1102 (reduce asset) or investigate
  if (Math.abs(bankDiff) >= 1) {
    if (bankDiff > 0) {
      suggestions.push({
        kind: 'bank',
        code: '1102',
        amount: bankDiff,
        message: 'مانده بانک در دفتر بیشتر از ماژول بانک است',
        lines: [
          { code: '6101', desc: 'تطبیق بانک — هزینه/تعدیل', debit: bankDiff, credit: 0 },
          { code: '1102', desc: 'تعدیل مانده بانک', debit: 0, credit: bankDiff }
        ]
      });
    } else {
      const amt = -bankDiff;
      suggestions.push({
        kind: 'bank',
        code: '1102',
        amount: amt,
        message: 'مانده بانک در دفتر کمتر از ماژول بانک است',
        lines: [
          { code: '1102', desc: 'تعدیل مانده بانک', debit: amt, credit: 0 },
          { code: '4201', desc: 'تطبیق بانک — سایر درآمدها', debit: 0, credit: amt }
        ]
      });
    }
  }

  if (Math.abs(cashDiff) >= 1) {
    if (cashDiff > 0) {
      suggestions.push({
        kind: 'cash',
        code: '1101',
        amount: cashDiff,
        message: 'مانده صندوق در دفتر بیشتر از ماژول صندوق است',
        lines: [
          { code: '6101', desc: 'تطبیق صندوق — هزینه/تعدیل', debit: cashDiff, credit: 0 },
          { code: '1101', desc: 'تعدیل مانده صندوق', debit: 0, credit: cashDiff }
        ]
      });
    } else {
      const amt = -cashDiff;
      suggestions.push({
        kind: 'cash',
        code: '1101',
        amount: amt,
        message: 'مانده صندوق در دفتر کمتر از ماژول صندوق است',
        lines: [
          { code: '1101', desc: 'تعدیل مانده صندوق', debit: amt, credit: 0 },
          { code: '4201', desc: 'تطبیق صندوق — سایر درآمدها', debit: 0, credit: amt }
        ]
      });
    }
  }

  return {
    ok: true,
    ledger: {
      cash1101: a.cash1101 || 0,
      bank1102: a.bank1102 || 0,
      petty1103: a.petty1103 || 0
    },
    modules: {
      bank: (d.bankModule && d.bankModule.balance) || 0,
      cashbox: (d.cashboxModule && d.cashboxModule.balance) || 0
    },
    diffs: { bank: bankDiff, cash: cashDiff },
    suggestions: suggestions,
    balanced: suggestions.length === 0
  };
}

function applySuggestion(db, body, user) {
  body = body || {};
  const kind = String(body.kind || '');
  const dataDir = body.dataDir;
  const info = suggest(db, dataDir);
  const hit = (info.suggestions || []).find(function (s) { return s.kind === kind; });
  if (!hit) return { ok: false, error: 'پیشنهادی برای kind=' + kind + ' نیست' };
  if (body.confirm !== true) {
    return { ok: false, error: 'confirm:true لازم است', preview: hit };
  }
  const r = engine.createVoucher(db, {
    description: body.description || ('سند تطبیق ' + (kind === 'bank' ? 'بانک' : 'صندوق')),
    type: 'تطبیق',
    post: body.post !== false,
    source: 'bank-reconcile',
    lines: hit.lines
  }, user || 'admin');
  if (!r.ok) return r;
  return { ok: true, voucher: r.voucher, skipped: !!r.skipped, applied: hit };
}

module.exports = { suggest, applySuggestion };
