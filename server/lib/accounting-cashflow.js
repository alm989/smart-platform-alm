/** جریان وجوه نقد — از گردش حساب‌های نقدی + فیلتر تاریخ */
'use strict';

const engine = require('./accounting-engine');

const DEFAULT_CASH_CODES = ['1101', '1102', '1103'];

function classifyCounter(code, type) {
  if (type === 'income') return 'operating_in';
  if (type === 'expense') return 'operating_out';
  if (type === 'asset' && String(code).charAt(0) === '1' && DEFAULT_CASH_CODES.indexOf(code) < 0) {
    if (String(code).startsWith('15') || String(code).startsWith('14')) return 'investing';
    return 'operating_out';
  }
  if (type === 'liability') return 'financing';
  if (type === 'equity') return 'financing';
  return 'other';
}

function cashFlow(db, opts) {
  opts = opts || {};
  const onlyPosted = opts.onlyPosted !== false;
  const cashCodes = Array.isArray(opts.cashCodes) && opts.cashCodes.length
    ? opts.cashCodes.map(String)
    : DEFAULT_CASH_CODES.slice();

  const accounts = engine.listAccounts(db);
  const typeByCode = {};
  accounts.forEach(function (a) { typeByCode[a.code] = a.type; });

  const cashSet = {};
  cashCodes.forEach(function (c) { cashSet[c] = true; });

  const movements = [];
  let inflow = 0;
  let outflow = 0;

  const bySection = {
    operating_in: [], operating_out: [], investing: [], financing: [], other: []
  };
  const sectionTotals = {
    operating_in: 0, operating_out: 0, investing: 0, financing: 0, other: 0
  };

  const vouchers = engine.listVouchersFiltered
    ? engine.listVouchersFiltered(db, opts)
    : engine.listVouchers(db);

  vouchers.forEach(function (v) {
    if (onlyPosted && v.status !== 'posted') return;
    const lines = v.lines || [];
    lines.forEach(function (cashLine) {
      if (!cashSet[cashLine.code]) return;
      const cashDebit = cashLine.debit || 0;
      const cashCredit = cashLine.credit || 0;
      lines.forEach(function (other) {
        if (cashSet[other.code]) return;
        if (!other.debit && !other.credit) return;
        let amount = 0;
        let direction = '';
        if (cashDebit > 0 && other.credit > 0) {
          amount = Math.min(cashDebit, other.credit);
          direction = 'in';
        } else if (cashCredit > 0 && other.debit > 0) {
          amount = Math.min(cashCredit, other.debit);
          direction = 'out';
        } else {
          return;
        }
        if (amount <= 0) return;

        const otype = typeByCode[other.code] || 'other';
        let section = classifyCounter(other.code, otype);
        if (direction === 'in' && section === 'operating_out') section = 'operating_in';
        if (direction === 'out' && section === 'operating_in') section = 'operating_out';

        const row = {
          voucherId: v.id,
          number: v.number,
          dateFa: v.dateFa,
          description: v.description || other.desc || '',
          cashCode: cashLine.code,
          counterCode: other.code,
          counterName: (accounts.find(function (a) { return a.code === other.code; }) || {}).name || other.code,
          amount: amount,
          direction: direction,
          section: section
        };
        movements.push(row);
        bySection[section].push(row);
        if (direction === 'in') {
          sectionTotals[section] += amount;
          inflow += amount;
        } else {
          sectionTotals[section] -= amount;
          outflow += amount;
        }
      });
    });
  });

  const tb = engine.trialBalance(db, {
    onlyPosted: onlyPosted,
    includeZero: true,
    from: opts.from,
    to: opts.to
  });
  let closingCash = 0;
  const cashBalances = [];
  (tb.rows || []).forEach(function (r) {
    if (!cashSet[r.code]) return;
    const bal = (r.debit || 0) - (r.credit || 0);
    closingCash += bal;
    cashBalances.push({ code: r.code, name: r.name, balance: bal });
  });

  const netChange = inflow - outflow;
  const openingCash = closingCash - netChange;

  return {
    ok: true,
    onlyPosted: onlyPosted,
    from: opts.from || null,
    to: opts.to || null,
    cashCodes: cashCodes,
    cashBalances: cashBalances,
    openingCash: openingCash,
    closingCash: closingCash,
    totalInflow: inflow,
    totalOutflow: outflow,
    netChange: netChange,
    sections: {
      operating: {
        label: 'فعالیت‌های عملیاتی',
        inflow: bySection.operating_in,
        outflow: bySection.operating_out,
        net: sectionTotals.operating_in + sectionTotals.operating_out
      },
      investing: {
        label: 'فعالیت‌های سرمایه‌گذاری',
        items: bySection.investing,
        net: sectionTotals.investing
      },
      financing: {
        label: 'فعالیت‌های تأمین مالی',
        items: bySection.financing,
        net: sectionTotals.financing
      },
      other: {
        label: 'سایر',
        items: bySection.other,
        net: sectionTotals.other
      }
    },
    movements: movements
  };
}

function exportCashFlowCsv(db, opts) {
  const cf = cashFlow(db, opts);
  function esc(v) {
    var s = String(v == null ? '' : v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  const headers = ['section', 'direction', 'number', 'dateFa', 'cashCode', 'counterCode', 'counterName', 'description', 'amount'];
  const lines = [headers.join(',')];
  (cf.movements || []).forEach(function (m) {
    lines.push([
      m.section, m.direction, m.number, m.dateFa, m.cashCode,
      m.counterCode, m.counterName, m.description, m.amount
    ].map(esc).join(','));
  });
  lines.push(['summary', '', '', '', '', '', 'موجودی اول دوره', '', cf.openingCash].map(esc).join(','));
  lines.push(['summary', '', '', '', '', '', 'جمع ورودی', '', cf.totalInflow].map(esc).join(','));
  lines.push(['summary', '', '', '', '', '', 'جمع خروجی', '', cf.totalOutflow].map(esc).join(','));
  lines.push(['summary', '', '', '', '', '', 'موجودی پایان دوره', '', cf.closingCash].map(esc).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

module.exports = {
  cashFlow: cashFlow,
  exportCashFlowCsv: exportCashFlowCsv,
  DEFAULT_CASH_CODES: DEFAULT_CASH_CODES
};
