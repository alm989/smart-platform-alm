/**
 * AgentRegistry - ثبت و مدیریت تمام ایجنت‌ها
 */
const AccountingAgent = require('../agents/AccountingAgent');
const InvoiceAgent = require('../agents/InvoiceAgent');
const TaxComplianceAgent = require('../agents/TaxComplianceAgent');
const CashFlowAgent = require('../agents/CashFlowAgent');
const ReportAgent = require('../agents/ReportAgent');
const DocumentAgent = require('../agents/DocumentAgent');
const ApprovalAgent = require('../agents/ApprovalAgent');
const InventoryAgent = require('../agents/InventoryAgent');
const PayrollAgent = require('../agents/PayrollAgent');
const AuditAgent = require('../agents/AuditAgent');
const NotificationAgent = require('../agents/NotificationAgent');
const CustomerAgent = require('../agents/CustomerAgent');
const PurchaseAgent = require('../agents/PurchaseAgent');

let LegalAgent = null;
let BankAgent = null;
try { LegalAgent = require('../agents/LegalAgent'); } catch (_) {}
try { BankAgent = require('../agents/BankAgent'); } catch (_) {}

class AgentRegistry {
  constructor(config = {}) {
    this.agents = new Map();
    this.config = config;
    this.registerDefaults();
  }

  registerDefaults() {
    const cfg = this.config;

    this.register(new AccountingAgent(cfg));
    this.register(new InvoiceAgent(cfg));
    this.register(new TaxComplianceAgent(cfg));
    this.register(new CashFlowAgent(cfg));
    this.register(new ReportAgent(cfg));
    this.register(new DocumentAgent(cfg));
    this.register(new ApprovalAgent(cfg));
    this.register(new InventoryAgent(cfg));
    this.register(new PayrollAgent(cfg));
    this.register(new AuditAgent(cfg));
    this.register(new NotificationAgent(cfg));
    this.register(new CustomerAgent(cfg));
    this.register(new PurchaseAgent(cfg));

    if (LegalAgent) this.register(new LegalAgent(cfg));
    if (BankAgent) this.register(new BankAgent(cfg));
  }

  register(agent) {
    if (!agent || !agent.agentId) {
      throw new Error('Agent must have agentId');
    }
    this.agents.set(agent.agentId, agent);
  }

  getAgent(agentId) {
    return this.agents.get(agentId) || null;
  }

  getAgentByCapability(capability) {
    for (const agent of this.agents.values()) {
      if (agent.capabilities && agent.capabilities.includes(capability)) {
        return agent;
      }
    }
    return null;
  }

  listAgents() {
    return Array.from(this.agents.values()).map(a => a.getStatus());
  }

  getAllCapabilities() {
    const caps = new Set();
    for (const agent of this.agents.values()) {
      (agent.capabilities || []).forEach(c => caps.add(c));
    }
    return Array.from(caps);
  }
}

module.exports = AgentRegistry;
