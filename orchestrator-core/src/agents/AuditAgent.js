const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

class AuditAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'audit_agent',
      'ایجنت ممیزی',
      ['audit_report', 'recent_actions', 'user_activity', 'security_check'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'logs', 'audit'),
      path.join(process.cwd(), 'server', 'logs', 'audit'),
      path.join(__dirname, '..', '..', '..', 'server', 'logs', 'audit'),
      path.join(__dirname, '..', '..', '..', 'logs', 'audit')
    ];
    this.logDir = candidates.find(p => fs.existsSync(p)) || candidates[0];
  }

  async process(message) {
    const { intent, originalRequest, userId } = message.payload || {};
    const entries = this.readRecentEntries(80);

    const decisions = entries.filter(e => e.type === 'decision');
    const confirmations = entries.filter(e => e.type === 'confirmation');
    const finals = entries.filter(e => e.type === 'final_action');
    const rejected = confirmations.filter(e => e.approved === false);

    let filtered = entries;
    if (intent === 'user_activity' || /کاربر|فعالیت/.test(originalRequest || '')) {
      const uid = userId || 'admin';
      filtered = entries.filter(e => e.userId === uid);
    }

    return {
      action: intent || 'audit_report',
      status: entries.length ? 'generated' : 'empty',
      logDir: this.logDir,
      totals: {
        entries: entries.length,
        decisions: decisions.length,
        confirmations: confirmations.length,
        finalActions: finals.length,
        rejected: rejected.length
      },
      recent: filtered.slice(0, 15),
      security: {
        rejectedConfirmations: rejected.length,
        note: rejected.length
          ? 'تعدادی عملیات حساس رد شده‌اند.'
          : 'رد تأیید غیرعادی دیده نشد.'
      },
      message: entries.length
        ? ('گزارش ممیزی: ' + entries.length + ' رویداد | تأیید رد‌شده: ' + rejected.length)
        : 'لاگ ممیزی خالی است.',
      details: {
        source: this.logDir,
        originalRequest: originalRequest || ''
      }
    };
  }

  readRecentEntries(limit = 50) {
    try {
      if (!fs.existsSync(this.logDir)) return [];
      const files = fs
        .readdirSync(this.logDir)
        .filter(f => f.endsWith('.jsonl'))
        .sort()
        .reverse();
      if (!files.length) return [];

      const out = [];
      for (const f of files) {
        const lines = fs.readFileSync(path.join(this.logDir, f), 'utf8').split(/\r?\n/).filter(Boolean);
        for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
          try {
            out.push(JSON.parse(lines[i]));
          } catch (_) {}
        }
        if (out.length >= limit) break;
      }
      return out;
    } catch (_) {
      return [];
    }
  }
}

module.exports = AuditAgent;
