/** Repair mojibake in data/effects.json and normalize fields */
'use strict';

const fs = require('fs');
const path = require('path');

function looksMojibake(s) {
  return typeof s === 'string' && (/Ã.|Â.|Ø.|Ù.|Û.|Ú.|\u00C2/.test(s));
}

function repairStr(s) {
  if (typeof s !== 'string' || !s) return s || '';
  let out = s
    .replace(/\u00C2\u00B7/g, ' · ')
    .replace(/Â·/g, ' · ')
    .replace(/Ã·/g, ' · ');
  if (looksMojibake(out)) {
    try {
      const bytes = Buffer.from(out, 'binary');
      const fixed = bytes.toString('utf8');
      if (/[\u0600-\u06FF]/.test(fixed) || fixed.indexOf('Â') < 0) out = fixed;
    } catch (e) {}
  }
  return out
    .replace(/\u00C2\u00B7/g, ' · ')
    .replace(/Â·/g, ' · ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function jalaliApprox(iso) {
  try {
    const d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(d);
  } catch (e) {
    return '';
  }
}

const SOURCE_FA = {
  bank: 'بانک',
  cashbox: 'صندوق',
  sales: 'فروش',
  purchase: 'خرید',
  payroll: 'حقوق',
  warehouse: 'انبار',
  tax: 'مالیات',
  budget: 'بودجه',
  pettycash: 'تنخواه',
  tankhah: 'تنخواه',
  orchestrator: 'منشی'
};

function normalizeItem(it) {
  if (!it || typeof it !== 'object') return it;
  const src = String(it.source || '').toLowerCase();
  const amount = Number(String(it.amount || 0).replace(/,/g, '')) || 0;
  let desc = repairStr(it.desc || it.description || '');
  if (!desc || looksMojibake(desc) || desc.indexOf('Â') >= 0) {
    desc = 'عملیات ' + (SOURCE_FA[src] || src || 'مالی');
  }
  desc = repairStr(desc).replace(/Â·/g, ' · ');
  const at = it.at || it.createdAt || it.dateIso || new Date().toISOString();
  let dateFa = repairStr(it.date || it.dateFa || '');
  if (!dateFa || dateFa.length < 6 || /[ÃÂØÙ]/.test(dateFa)) {
    dateFa = jalaliApprox(at);
  }
  return Object.assign({}, it, {
    source: src || it.source,
    sourceFa: SOURCE_FA[src] || src || 'سایر',
    desc: desc,
    description: desc,
    amount: amount,
    side: String(it.side || 'debit').toLowerCase() === 'credit' ? 'credit' : 'debit',
    sideFa: String(it.side || 'debit').toLowerCase() === 'credit' ? 'بستانکار' : 'بدهکار',
    at: at,
    date: dateFa,
    dateFa: dateFa,
    status: it.status || 'pending'
  });
}

function repairFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return { ok: true, repaired: 0, message: 'no effects file' };
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return { ok: false, error: e.message };
  }
  const items = Array.isArray(raw.items) ? raw.items : (Array.isArray(raw) ? raw : []);
  let n = 0;
  const next = items.map(function (it) {
    const fixed = normalizeItem(it);
    if (JSON.stringify(fixed) !== JSON.stringify(it)) n++;
    return fixed;
  });
  const out = Array.isArray(raw.items)
    ? Object.assign({}, raw, { items: next, repairedAt: new Date().toISOString() })
    : { items: next, repairedAt: new Date().toISOString() };
  fs.writeFileSync(filePath, JSON.stringify(out, null, 2), 'utf8');
  return { ok: true, repaired: n, total: next.length, path: filePath };
}

function repairDataDir(dataDir) {
  const fp = path.join(dataDir, 'effects.json');
  return repairFile(fp);
}

module.exports = {
  repairStr: repairStr,
  normalizeItem: normalizeItem,
  repairFile: repairFile,
  repairDataDir: repairDataDir
};
