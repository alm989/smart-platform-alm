'use strict';

/**
 * محافظ APIهای /api/orchestrator/*
 * - JWT اجباری (مگر config.orchestrator.requireAuth === false)
 * - نقش‌های مجاز برای عملیات حساس
 * - rate limit ساده در حافظه
 */
const crypto = require('crypto');

const buckets = new Map();

function rateLimit(key, limit = 40, windowMs = 60000) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.until) {
    b = { count: 0, until: now + windowMs };
  }
  b.count += 1;
  buckets.set(key, b);
  return b.count <= limit;
}

/**
 * @param {object} opts
 * @param {object|null} opts.session - از tokenGet(req)
 * @param {string} opts.pathname
 * @param {string} opts.method
 * @param {object} opts.cfg - config.json
 * @param {string} opts.ip
 */
function checkOrchestratorAccess(opts) {
  const { session, pathname, method, cfg, ip } = opts;
  const orchCfg = (cfg && cfg.orchestrator) || {};
  const requireAuth = orchCfg.requireAuth !== false; // پیش‌فرض: روشن

  const ipKey = String(ip || 'unknown');
  if (!rateLimit('orch:' + ipKey, orchCfg.rateLimitPerMin || 60, 60000)) {
    return { ok: false, code: 429, error: 'تعداد درخواست orchestrator زیاد است. کمی صبر کنید.' };
  }

  if (!requireAuth) {
    return { ok: true, userId: (session && session.user) || 'admin', role: (session && session.role) || 'admin', relaxed: true };
  }

  if (!session || !session.user) {
    return { ok: false, code: 401, error: 'برای دسترسی به Orchestrator باید وارد شوید (Bearer token).' };
  }

  const role = session.role || 'user';
  const writeRoles = orchCfg.writeRoles || ['admin', 'ceo', 'manager'];
  const readRoles = orchCfg.readRoles || ['admin', 'ceo', 'manager', 'user'];

  const isWrite =
    method === 'POST' &&
    (pathname.indexOf('/confirm') >= 0 || pathname.indexOf('/request') >= 0);

  const allowed = isWrite ? writeRoles : readRoles;
  if (allowed.indexOf(role) < 0 && role !== 'admin' && role !== 'ceo') {
    return { ok: false, code: 403, error: 'نقش شما مجاز به این عملیات Orchestrator نیست.' };
  }

  // confirm فقط نقش‌های write
  if (pathname.indexOf('/confirm') >= 0 && writeRoles.indexOf(role) < 0 && role !== 'admin') {
    return { ok: false, code: 403, error: 'تأیید عملیات مالی فقط برای نقش‌های مجاز است.' };
  }

  return {
    ok: true,
    userId: session.user,
    role,
    name: session.name || session.user
  };
}

module.exports = {
  checkOrchestratorAccess,
  rateLimit
};
