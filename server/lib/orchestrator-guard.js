'use strict';

/**
 * محافظ APIهای /api/orchestrator/*
 * - JWT اجباری (مگر config.orchestrator.requireAuth === false)
 * - نقش‌های مجاز برای خواندن / نوشتن / confirm
 * - rate limit عمومی + جدا برای confirm
 */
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

function roleAllowed(role, list) {
  if (!role) return false;
  if (role === 'admin' || role === 'ceo') return true;
  return Array.isArray(list) && list.indexOf(role) >= 0;
}

function checkOrchestratorAccess(opts) {
  const { session, pathname, method, cfg, ip } = opts;
  const orchCfg = (cfg && cfg.orchestrator) || {};
  // پیش‌فرض امن: requireAuth روشن مگر صریحاً false
  const requireAuth = orchCfg.requireAuth !== false;

  const ipKey = String(ip || 'unknown');
  const userKey = (session && session.user) || 'anon';

  if (!rateLimit('orch:' + ipKey, orchCfg.rateLimitPerMin || 40, 60000)) {
    return { ok: false, code: 429, error: 'تعداد درخواست orchestrator زیاد است. کمی صبر کنید.' };
  }

  const isConfirm = pathname.indexOf('/confirm') >= 0 && method === 'POST';
  const isRequest = pathname.indexOf('/request') >= 0 && method === 'POST';
  const isWrite = isConfirm || isRequest;

  if (isConfirm) {
    const cLimit = orchCfg.confirmRateLimitPerMin || 20;
    if (!rateLimit('orch-confirm:' + ipKey + ':' + userKey, cLimit, 60000)) {
      return { ok: false, code: 429, error: 'تعداد تأیید بیش از حد مجاز است.' };
    }
  }

  if (!requireAuth) {
    return {
      ok: true,
      userId: (session && session.user) || 'admin',
      role: (session && session.role) || 'admin',
      relaxed: true
    };
  }

  if (!session || !session.user) {
    return {
      ok: false,
      code: 401,
      error: 'برای دسترسی به Orchestrator باید وارد شوید (Bearer token).'
    };
  }

  const role = session.role || 'user';
  const writeRoles = orchCfg.writeRoles || ['admin', 'ceo', 'manager'];
  const readRoles = orchCfg.readRoles || ['admin', 'ceo', 'manager', 'user'];
  const confirmRoles = orchCfg.confirmRoles || writeRoles;

  if (isConfirm) {
    if (!roleAllowed(role, confirmRoles)) {
      return {
        ok: false,
        code: 403,
        error: 'تأیید عملیات مالی فقط برای نقش‌های مجاز (admin/ceo/manager) است.'
      };
    }
  } else if (isWrite) {
    if (!roleAllowed(role, writeRoles)) {
      return {
        ok: false,
        code: 403,
        error: 'ارسال درخواست Orchestrator برای نقش شما مجاز نیست.'
      };
    }
  } else {
    if (!roleAllowed(role, readRoles)) {
      return {
        ok: false,
        code: 403,
        error: 'مشاهده وضعیت Orchestrator برای نقش شما مجاز نیست.'
      };
    }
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
