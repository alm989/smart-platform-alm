/** Compare module operational totals vs posted GL balances */
'use strict';

const path = require('path');
const engine = require('./accounting-engine');
const dash = require('./accounting-dashboard');
const sync = require('./accounting-module-sync');

function bal(tb, code) {
  const row = (tb.rows || []).find(function (r) { return r.code === code; });
  if (!row) return 0;
  return (Number(row.debit) || 0) - (Number(row.credit) || 0);
}

function buildReconcile(db, dataDir, opts) {
  opts = opts || {};
  const tb = engine.trialBalance(db, { onlyPosted: opts.onlyPosted !== false });
  const collected = sync.collectEffects(dataDir, opts);
  const bank = dash.readBankModule(dataDir);
  const cash = dash.readCashboxModule(dataDir);

  const gl = {
    cash1101: bal(tb, '1101'),
    bank1102: bal(tb, '1102'),
    petty1103: bal(tb, '1103'),
    ar1201: bal(tb, '1201'),
    inv1301: bal(tb, '1301'),
    fa1501: bal(tb, '1501'),
    ap2101: bal(tb, '2101'),
    tax2201: bal(tb, '2201'),
    payroll2301: bal(tb, '2301'),
    revenue4101: -bal(tb, '4101'), // credit-normal shown positive
    cogs5101: bal(tb, '5101'),
    salary5102: bal(tb, '5102'),
    opex6101: bal(tb, '6101')
  };

  const rows = [
    {
      key: 'bank',
      title: 'بانک',
      module: bank.balance || 0,
      gl: gl.bank1102,
      note: 'مانده ماژول بانک در برابر حساب 1102'
    },
    {
      key: 'cashbox',
      title: 'صندوق',
      module: cash.balance || 0,
      gl: gl.cash1101,
      note: 'مانده ماژول صندوق در برابر 1101'
    },
    {
      key: 'effects',
      title: 'اثرهای آماده‌ی همگام',
      module: collected.effectCount || collected.effects.length,
      gl: null,
      note: 'تعداد رکورد قابل صدور (نه مبلغ)'
    }
  ];

  rows.forEach(function (r) {
    if (r.gl == null) {
      r.diff = null;
      r.status = 'info';
    } else {
      r.diff = Math.round((Number(r.module) || 0) - (Number(r.gl) || 0));
      r.status = Math.abs(r.diff) < 1 ? 'ok' : 'warn';
    }
  });

  return {
    ok: true,
    onlyPosted: opts.onlyPosted !== false,
    gl: gl,
    stats: collected.stats,
    effectCount: (collected.effects || []).length,
    rows: rows,
    bankModule: bank,
    cashboxModule: cash,
    message: 'تطبیق ماژول با دفتر کل'
  };
}

module.exports = { buildReconcile: buildReconcile };
