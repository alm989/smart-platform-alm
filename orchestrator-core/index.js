'use strict';

/**
 * orchestrator-core/index.js
 * ثبت یک‌بار از طریق AgentRegistry — جلوگیری از double-bind روی MessageBus
 */
const Orchestrator = require('./src/orchestrator/Orchestrator');
const AgentRegistry = require('./src/orchestrator/AgentRegistry');

function createSmartPlatformOrchestrator(options = {}) {
  const orch = new Orchestrator({
    userId: options.userId || 'admin',
    logDir: options.logDir || './logs/audit',
    confirmationTtl: 300
  });

  // اگر Orchestrator خودش registry دارد، از همان استفاده شود
  if (orch.registry && typeof orch.registry.registerDefaults === 'function') {
    // فرض: سازنده قبلاً registerDefaults را زده؛ فقط agents را bind کن
    if (typeof orch.bindAllAgents === 'function') {
      orch.bindAllAgents();
    }
    return orch;
  }

  // مسیر سازگار: ثبت از AgentRegistry بدون تکرار دستی
  const registry = orch.registry || new AgentRegistry(options);
  if (!orch.registry) {
    orch.registry = registry;
  }

  for (const agent of registry.agents.values()) {
    if (typeof orch.registerAgent === 'function') {
      // registerAgent نباید دوباره listener اضافه کند اگر قبلاً bind شده
      orch.registerAgent(agent);
    }
  }

  return orch;
}

if (require.main === module) {
  const orch = createSmartPlatformOrchestrator();
  console.log('Orchestrator آماده است.');
  console.log(JSON.stringify(orch.getStatus(), null, 2));
}

module.exports = { createSmartPlatformOrchestrator, Orchestrator };
