'use strict';

const AgentRegistry = require('./AgentRegistry');
const DecisionEngine = require('./DecisionEngine');
const ConfirmationManager = require('./ConfirmationManager');
const AuditLogger = require('./AuditLogger');

const INTENT_LABELS = {
  register_expense: 'ثبت هزینه',
  register_income: 'ثبت درآمد',
  generate_invoice: 'صدور فاکتور',
  create_invoice: 'صدور فاکتور',
  payroll_execute: 'اجرای پرداخت حقوق',
  journal_entry: 'ثبت سند حسابداری'
};

class Orchestrator {
  constructor(options = {}) {
    this.userId = options.userId || 'admin';
    this.registry = new AgentRegistry(options);
    this.engine = new DecisionEngine(this.registry);
    this.confirmation = new ConfirmationManager(options.confirmationTtl || 300);
    this.logger = new AuditLogger(options.logDir);
    this.version = '2.2.1-confirm';
  }

  getStatus() {
    return {
      version: this.version,
      agents: this.registry.listAgents(),
      pendingConfirmations: this.confirmation.pendingCount(),
      pending: this.confirmation.listPending(10),
      capabilities: this.registry.getAllCapabilities()
    };
  }

  listPendingConfirmations() {
    return {
      ok: true,
      total: this.confirmation.pendingCount(),
      items: this.confirmation.listPending(50)
    };
  }

  _corr() {
    return 'corr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
  }

  _label(intent) {
    return INTENT_LABELS[intent] || intent;
  }

  _amountHint(text) {
    const t = String(text || '')
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
    let m = t.match(/(\d+(?:[.,]\d+)?)\s*میلیون/);
    if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e6);
    m = t.match(/(\d+(?:[.,]\d+)?)\s*هزار/);
    if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e3);
    m = t.match(/(\d{4,})/);
    if (m) return parseInt(m[1], 10);
    return null;
  }

  async handleUserRequest(text, userId) {
    const uid = userId || this.userId;
    const correlationId = this._corr();
    const decision = this.engine.decide(text);

    try {
      await this.logger.logDecision(uid, correlationId, decision);
    } catch (_) {}

    if (!decision.success) {
      return {
        type: 'error',
        message: decision.message || 'لطفاً درخواست را واضح‌تر بیان کنید یا از دستورات پشتیبانی‌شده استفاده کنید.',
        reason: decision.reason || 'unknown_intent',
        suggestions: decision.suggestions || [],
        correlationId
      };
    }

    decision.correlationId = correlationId;
    decision.userId = uid;
    decision.originalRequest = text;

    if (decision.requiresConfirmation) {
      const conf = this.confirmation.create(decision.intent, {
        decision,
        correlationId,
        userId: uid,
        originalRequest: text
      });
      const amountHint = this._amountHint(text);
      const label = this._label(decision.intent);
      return {
        type: 'confirmation_required',
        message:
          'عملیات «' +
          label +
          '» نیاز به تأیید صریح شما دارد. مهلت: ' +
          conf.expiresInSeconds +
          ' ثانیه.',
        token: conf.token,
        intent: decision.intent,
        intentLabel: label,
        confidence: decision.confidence,
        correlationId,
        expiresInSeconds: conf.expiresInSeconds,
        expiresAt: conf.expiresAt,
        howToConfirm: {
          endpoint: 'POST /api/orchestrator/confirm',
          body: { token: conf.token, approved: true, userId: uid },
          rejectBody: { token: conf.token, approved: false, userId: uid }
        },
        preview: {
          intent: decision.intent,
          intentLabel: label,
          agents: decision.agents,
          originalRequest: text,
          amountHint: amountHint,
          amountHintFormatted:
            amountHint != null ? Number(amountHint).toLocaleString('fa-IR') : null
        }
      };
    }

    return this.dispatchToAgents(decision, correlationId, uid);
  }

  async confirm(token, approved = true, userId = null) {
    const uid = userId || this.userId;
    const result = approved
      ? this.confirmation.approve(token)
      : this.confirmation.reject(token);

    if (!result.success) {
      return {
        type: 'error',
        reason: result.reason || 'invalid_token',
        message: result.message || 'توکن نامعتبر یا منقضی شده است.',
        correlationId: result.correlationId || null,
        hint: 'یک درخواست جدید بفرستید تا توکن تازه بگیرید.'
      };
    }

    const action = result.data.action;
    const data = result.data.data || result.data;
    const decision = data.decision || data;
    const correlationId = data.correlationId || decision.correlationId || this._corr();
    if (!decision.originalRequest && data.originalRequest) {
      decision.originalRequest = data.originalRequest;
    }

    try {
      await this.logger.logConfirmation(token, uid, action, approved);
    } catch (_) {}

    if (!approved) {
      return {
        type: 'cancelled',
        message: 'عملیات «' + this._label(action) + '» توسط شما لغو شد.',
        intent: action,
        intentLabel: this._label(action),
        correlationId
      };
    }

    const done = await this.dispatchToAgents(decision, correlationId, uid);
    if (done && done.type === 'completed') {
      done.confirmedBy = uid;
      done.confirmation = 'approved';
    }
    return done;
  }

  async dispatchToAgents(decision, correlationId, userId) {
    const agentId = decision.agents && decision.agents[0];
    const agent = agentId ? this.registry.getAgent(agentId) : null;

    if (!agent) {
      return {
        type: 'error',
        message: 'ایجنت پیدا نشد.',
        correlationId
      };
    }

    try {
      agent.status = 'busy';
      const fakeMessage = {
        correlation_id: correlationId,
        from: 'orchestrator',
        payload: {
          intent: decision.intent,
          originalRequest: decision.originalRequest,
          userId,
          confidence: decision.confidence
        }
      };

      const agentResult = await agent.process(fakeMessage);
      agent.status = 'idle';

      try {
        await this.logger.logFinalAction(userId, correlationId, decision.intent, agentResult);
      } catch (_) {}

      return {
        type: 'completed',
        message: (agentResult && agentResult.message) || 'انجام شد.',
        intent: decision.intent,
        intentLabel: this._label(decision.intent),
        correlationId,
        agents: decision.agents,
        confidence: decision.confidence,
        result: agentResult
      };
    } catch (e) {
      agent.status = 'idle';
      return {
        type: 'error',
        message: e.message || 'خطای اجرای ایجنت',
        correlationId
      };
    }
  }
}

module.exports = Orchestrator;
