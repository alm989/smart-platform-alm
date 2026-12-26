/** Read/write module JSON under data/modules with safe merge */
'use strict';

const fs = require('fs');
const path = require('path');

const ALLOWED = {
  sales: true, purchase: true, payroll: true, bank: true, cashbox: true,
  pettycash: true, warehouse: true, fixedassets: true, production: true,
  tax: true, budget: true, contracts: true, projects: true, fleet: true,
  audit: true, employees: true, accounting: true, secretary: true,
  manager: true, tankhah: true
};

function safeName(name) {
  const n = String(name || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!n || !ALLOWED[n]) return null;
  return n;
}

function filePath(dataDir, name) {
  return path.join(dataDir, name + '.json');
}

function readModule(dataDir, name) {
  const n = safeName(name);
  if (!n) return { ok: false, error: 'module not allowed' };
  const fp = filePath(dataDir, n);
  if (!fs.existsSync(fp)) {
    return {
      ok: true,
      name: n,
      exists: false,
      data: {
        version: 1,
        updatedAt: null,
        updatedBy: null,
        payload: { version: 2, stores: {}, meta: {} }
      }
    };
  }
  try {
    const data = JSON.parse(fs.readFileSync(fp, 'utf8'));
    return { ok: true, name: n, exists: true, data: data, path: fp };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function writeModule(dataDir, name, body, user) {
  const n = safeName(name);
  if (!n) return { ok: false, error: 'module not allowed' };
  if (n === 'accounting') {
    return { ok: false, error: 'accounting must use /api/accounting endpoints' };
  }
  if (!body || typeof body !== 'object') return { ok: false, error: 'body required' };

  // Accept either full file shape or { payload: { stores } } or { stores }
  let data;
  if (body.payload && body.payload.stores) {
    data = {
      version: Number(body.version) || 1,
      updatedAt: new Date().toISOString(),
      updatedBy: user || 'admin',
      payload: body.payload
    };
  } else if (body.stores) {
    data = {
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy: user || 'admin',
      payload: {
        version: 2,
        stores: body.stores,
        meta: body.meta || {},
        updatedAt: new Date().toISOString()
      }
    };
  } else if (body.data && body.data.payload) {
    data = body.data;
    data.updatedAt = new Date().toISOString();
    data.updatedBy = user || 'admin';
  } else {
    return { ok: false, error: 'expected payload.stores or stores' };
  }

  if (!data.payload) data.payload = { stores: {} };
  if (!data.payload.stores) data.payload.stores = {};

  const fp = filePath(dataDir, n);
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    // backup
    if (fs.existsSync(fp)) {
      try {
        fs.copyFileSync(fp, fp + '.bak');
      } catch (e) {}
    }
    fs.writeFileSync(fp, JSON.stringify(data, null, 2), 'utf8');
    return { ok: true, name: n, path: fp, updatedAt: data.updatedAt };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function listModules(dataDir) {
  const out = [];
  Object.keys(ALLOWED).forEach(function (n) {
    if (n === 'accounting') return;
    const fp = filePath(dataDir, n);
    let size = 0;
    let updatedAt = null;
    if (fs.existsSync(fp)) {
      try {
        const st = fs.statSync(fp);
        size = st.size;
        const raw = JSON.parse(fs.readFileSync(fp, 'utf8'));
        updatedAt = raw.updatedAt || null;
      } catch (e) {}
    }
    out.push({ name: n, exists: fs.existsSync(fp), size: size, updatedAt: updatedAt });
  });
  return { ok: true, items: out };
}

module.exports = {
  ALLOWED: ALLOWED,
  safeName: safeName,
  readModule: readModule,
  writeModule: writeModule,
  listModules: listModules
};
