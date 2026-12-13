'use strict';

/**
 * BaseAgent - قرارداد مشترک همه ایجنت‌ها
 */
class BaseAgent {
  constructor(agentId, name, capabilities = [], config = {}) {
    this.agentId = agentId;
    this.name = name;
    this.capabilities = capabilities;
    this.config = config || {};
    this.status = 'idle';
    this.lastError = null;
    this.processedCount = 0;
  }

  async process(message) {
    throw new Error(this.agentId + ': process() not implemented');
  }

  getStatus() {
    return {
      agentId: this.agentId,
      name: this.name,
      status: this.status,
      capabilities: this.capabilities,
      processedCount: this.processedCount,
      lastError: this.lastError
    };
  }

  ok(action, extra = {}) {
    this.status = 'idle';
    this.processedCount += 1;
    return Object.assign(
      {
        action,
        status: 'ok',
        agentId: this.agentId,
        message: extra.message || 'انجام شد.'
      },
      extra
    );
  }

  fail(action, message, extra = {}) {
    this.status = 'idle';
    this.lastError = message;
    return Object.assign(
      {
        action,
        status: 'error',
        agentId: this.agentId,
        message: message || 'خطا'
      },
      extra
    );
  }

  toEnglishDigits(str) {
    const persian = '۰۱۲۳۴۵۶۷۸۹';
    const arabic = '٠١٢٣٤٥٦٧٨٩';
    return String(str || '').replace(/[۰-۹٠-٩]/g, (d) => {
      const i = persian.indexOf(d);
      if (i >= 0) return String(i);
      const j = arabic.indexOf(d);
      return j >= 0 ? String(j) : d;
    });
  }

  formatAmount(n) {
    return Number(n || 0).toLocaleString('fa-IR');
  }

  getPersianDate(date = new Date()) {
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(date);
    } catch (_) {
      return date.toISOString().slice(0, 10);
    }
  }
}

module.exports = BaseAgent;
