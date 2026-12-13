'use strict';

const fs = require('fs');
const path = require('path');
const fsp = fs.promises;

class AuditLogger {
  constructor(logDir) {
    this.logDir = logDir || path.join(process.cwd(), 'logs', 'audit');
  }

  async ensureDir() {
    await fsp.mkdir(this.logDir, { recursive: true });
  }

  fileForToday() {
    const d = new Date();
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return path.join(this.logDir, 'audit-' + y + '-' + m + '-' + day + '.jsonl');
  }

  async append(entry) {
    await this.ensureDir();
    const row = Object.assign(
      {
        id: 'audit_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        timestamp: new Date().toISOString()
      },
      entry
    );
    await fsp.appendFile(this.fileForToday(), JSON.stringify(row) + '\n', 'utf8');
    return row;
  }

  logDecision(userId, correlationId, decision) {
    return this.append({ type: 'decision', userId, correlationId, decision });
  }

  logConfirmation(token, userId, action, approved) {
    return this.append({ type: 'confirmation', userId, token, action, approved: !!approved });
  }

  logFinalAction(userId, correlationId, action, result) {
    return this.append({ type: 'final_action', userId, correlationId, action, result });
  }
}

module.exports = AuditLogger;
