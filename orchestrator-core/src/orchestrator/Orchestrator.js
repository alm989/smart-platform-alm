'use strict';

const AgentRegistry = require('./AgentRegistry');
const DecisionEngine = require('./DecisionEngine');
const ConfirmationManager = require('./ConfirmationManager');
const AuditLogger = require('./AuditLogger');

class Orchestrator {
  constructor(options = {}) {
    this.userId = options.userId || 'admin';
    this.registry = new AgentRegistry(options);
    this.engine = new DecisionEngine(this.registry);
    this.confirmation = new ConfirmationManager(options.confirmationTtl || 300);
    this.logger = new AuditLogger(options.logDir);
    this.version = '2.2.0-final';
  }

  getStatus() {
    return {
      version: this.version,
      agents: this.registry.listAgents(),
      pendingConfirmations: this.confirmation.pendingCount(),
      capabilities: this.registry.getAllCapabilities()
    };
  }

  _corr() {
    return 'corr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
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

    if (decision.requiresConfirmation) {
      const conf = this.confirmation.create(decision.intent, {
        decision,
        correlationId,
        userId: uid,
        originalRequest: text
      });
      return {
        type: 'confirmation_required',
        message: 'این عملیات (' + decision.intent + ') نیاز به تأیید شما دارد.',
        token: conf.token,
        intent: decision.intent,
        confidence: decision.confidence,
        correlationId,
        expiresInSeconds: conf.expiresInSeconds,
        preview: {
          intent: decision.intent,
          agents: decision.agents,
          originalRequest: text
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
      return { type: 'error', message: 'توکن نامعتبر یا منقضی شده است.' };
    }

    const action = result.data.action;
    const data = result.data.data || result.data;
    const decision = data.decision || data;
    const correlationId = data.correlationId || decision.correlationId || this._corr();

    try {
      await this.logger.logConfirmation(token, uid, action, approved);
    } catch (_) {}

    if (!approved) {
      return {
        type: 'cancelled',
        message: 'عملیات توسط کاربر لغو شد.',
        correlationId
      };
    }

    return this.dispatchToAgents(decision, correlationId, uid);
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
