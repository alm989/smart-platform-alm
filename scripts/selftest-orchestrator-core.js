'use strict';

const path = require('path');
const root = path.join(__dirname, '..');
process.chdir(root);

const { createSmartPlatformOrchestrator } = require('../orchestrator-core');

async function run() {
  const orch = createSmartPlatformOrchestrator({
    userId: 'admin',
    logDir: path.join(root, 'server', 'logs', 'audit')
  });
  const st = orch.getStatus();
  console.log('version', st.version);
  console.log('agents', st.agents.length);
  if (!st.agents.length) throw new Error('no agents');

  const samples = [
    'گزارش مالی ماه جاری را بده',
    'مالیات ارزش افزوده این ماه را محاسبه کن',
    'وضعیت انبار را نشان بده',
    'پیش‌نمایش حقوق این ماه را نشان بده'
  ];

  for (const text of samples) {
    const res = await orch.handleUserRequest(text, 'admin');
    console.log('-', text.slice(0, 40), '=>', res.type, res.intent || res.reason || '');
    if (res.type === 'error' && res.reason === 'no_agent_available') {
      throw new Error('no agent for: ' + text);
    }
  }

  const conf = await orch.handleUserRequest('یک هزینه ۲ میلیون تومانی برای خرید کاغذ ثبت کن', 'admin');
  if (conf.type !== 'confirmation_required') {
    console.warn('expected confirmation_required, got', conf.type);
  } else {
    const done = await orch.confirm(conf.token, true, 'admin');
    console.log('confirm =>', done.type, done.message);
  }

  console.log('SELFTEST OK');
}

run().catch((e) => {
  console.error('SELFTEST FAIL', e);
  process.exit(1);
});
