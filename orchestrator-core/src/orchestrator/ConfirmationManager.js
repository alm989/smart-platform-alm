'use strict';

const crypto = require('crypto');

class ConfirmationManager {
  constructor(ttlSeconds = 300) {
    this.ttlMs = (ttlSeconds || 300) * 1000;
    this.pending = new Map();
  }

  create(action, data = {}) {
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + this.ttlMs;
    this.pending.set(token, {
      action,
      data,
      expiresAt,
      correlationId: data.correlationId || null
    });
    return {
      token,
      expiresInSeconds: Math.floor(this.ttlMs / 1000),
      action,
      correlationId: data.correlationId || null
    };
  }

  _take(token) {
    const row = this.pending.get(token);
    if (!row) return { success: false, reason: 'missing' };
    this.pending.delete(token);
    if (Date.now() > row.expiresAt) return { success: false, reason: 'expired' };
    return { success: true, data: row };
  }

  approve(token) {
    return this._take(token);
  }

  reject(token) {
    return this._take(token);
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
