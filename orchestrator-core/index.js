'use strict';

/**
 * نقطه ورود orchestrator-core
 * فقط یک Orchestrator ساخته می‌شود؛ ثبت ایجنت‌ها داخل سازنده/AgentRegistry است.
 * ثبت دوباره اینجا باعث MaxListenersExceeded می‌شد.
 */
const Orchestrator = require('./src/orchestrator/Orchestrator');

function createSmartPlatformOrchestrator(options = {}) {
  const orch = new Orchestrator({
    userId: options.userId || 'admin',
    logDir: options.logDir || './logs/audit',
    confirmationTtl: options.confirmationTtl || 300,
    ...options
  });
  return orch;
}

if (require.main === module) {
  const orch = createSmartPlatformOrchestrator();
  console.log('Orchestrator آماده است.');
  console.log(JSON.stringify(orch.getStatus(), null, 2));
}

module.exports = {
  createSmartPlatformOrchestrator,
  Orchestrator
};
