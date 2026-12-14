'use strict';

const crypto = require('crypto');

class ConfirmationManager {
  constructor(ttlSeconds = 300) {
    this.ttlMs = (ttlSeconds || 300) * 1000;
    this.pending = new Map();
    this.used = new Map(); // token -> { at, approved } برای پیام دقیق‌تر
    this.usedMax = 200;
  }

  create(action, data = {}) {
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + this.ttlMs;
    const entry = {
      action,
      data,
      expiresAt,
      createdAt: Date.now(),
      correlationId: data.correlationId || null,
      userId: data.userId || null
    };
    this.pending.set(token, entry);
    return {
      token,
      expiresInSeconds: Math.floor(this.ttlMs / 1000),
      expiresAt: new Date(expiresAt).toISOString(),
      action,
      correlationId: entry.correlationId
    };
  }

  _rememberUsed(token, approved, reason) {
    this.used.set(token, { at: Date.now(), approved, reason });
    if (this.used.size > this.usedMax) {
      const first = this.used.keys().next().value;
      this.used.delete(first);
    }
  }

  _take(token) {
    if (!token || typeof token !== 'string') {
      return { success: false, reason: 'invalid_token', message: 'توکن تأیید ارسال نشده یا نامعتبر است.' };
    }
    const t = token.trim();
    if (this.used.has(t)) {
      const u = this.used.get(t);
      return {
        success: false,
        reason: 'already_used',
        message: 'این توکن قبلاً مصرف شده است (تأیید یا لغو قبلی).',
        previous: u
      };
    }
    const row = this.pending.get(t);
    if (!row) {
      return {
        success: false,
        reason: 'missing',
        message: 'توکن پیدا نشد. ممکن است سرور ری‌استارت شده باشد یا توکن اشتباه باشد.'
      };
    }
    this.pending.delete(t);
    if (Date.now() > row.expiresAt) {
      this._rememberUsed(t, null, 'expired');
      return {
        success: false,
        reason: 'expired',
        message: 'مهلت تأیید تمام شده است. درخواست را دوباره بفرستید.',
        correlationId: row.correlationId
      };
    }
    return { success: true, data: row };
  }

  approve(token) {
    const r = this._take(token);
    if (r.success) this._rememberUsed(token.trim(), true, 'approved');
    return r;
  }

  reject(token) {
    const r = this._take(token);
    if (r.success) this._rememberUsed(token.trim(), false, 'rejected');
    return r;
  }

  /** مشاهده بدون مصرف */
  peek(token) {
    if (!token) return null;
    const row = this.pending.get(String(token).trim());
    if (!row) return null;
    if (Date.now() > row.expiresAt) {
      this.pending.delete(String(token).trim());
      return null;
    }
    return {
      action: row.action,
      correlationId: row.correlationId,
      userId: row.userId,
      expiresAt: new Date(row.expiresAt).toISOString(),
      expiresInSeconds: Math.max(0, Math.floor((row.expiresAt - Date.now()) / 1000)),
      preview: this._previewFromData(row.data)
    };
  }

  listPending(limit = 20) {
    this.pendingCount();
    const out = [];
    for (const [token, row] of this.pending) {
      out.push({
        tokenHint: token.slice(0, 8) + '…',
        token,
        action: row.action,
        correlationId: row.correlationId,
        userId: row.userId,
        expiresAt: new Date(row.expiresAt).toISOString(),
        expiresInSeconds: Math.max(0, Math.floor((row.expiresAt - Date.now()) / 1000)),
        preview: this._previewFromData(row.data)
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  _previewFromData(data) {
    const d = data || {};
    const decision = d.decision || {};
    return {
      intent: decision.intent || d.action,
      originalRequest: d.originalRequest || decision.originalRequest || '',
      agents: decision.agents || [],
      confidence: decision.confidence
    };
  }

  pendingCount() {
    const now = Date.now();
    for (const [k, v] of this.pending) {
      if (now > v.expiresAt) this.pending.delete(k);
    }
    return this.pending.size;
  }
}

module.exports = ConfirmationManager;
