/** HTTP handlers for /api/modules* */
'use strict';

const path = require('path');
const persist = require('./module-persist');

/**
 * @returns {boolean} true if handled
 */
async function tryHandle(req, res, url, ctx) {
  const pathname = (url && url.pathname) || '';
  const method = (req.method || 'GET').toUpperCase();
  const send = ctx.send;
  const readBody = ctx.readBody;
  const DATA = ctx.DATA;
  const user = (ctx.user || 'admin');

  if (pathname === '/api/modules' && method === 'GET') {
    const dataDir = path.join(DATA, 'modules');
    send(res, 200, persist.listModules(dataDir));
    return true;
  }

  if (pathname.indexOf('/api/modules/') === 0) {
    const name = decodeURIComponent(pathname.slice('/api/modules/'.length).split('/')[0] || '');
    const dataDir = path.join(DATA, 'modules');

    if (method === 'GET') {
      const r = persist.readModule(dataDir, name);
      send(res, r.ok ? 200 : 400, r);
      return true;
    }

    if (method === 'PUT' || method === 'POST') {
      const body = await readBody(req);
      const r = persist.writeModule(dataDir, name, body, user);
      send(res, r.ok ? 200 : 400, r);
      return true;
    }
  }

  return false;
}

module.exports = { tryHandle: tryHandle };
