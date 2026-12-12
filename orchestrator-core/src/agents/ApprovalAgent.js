const BaseAgent = require('./BaseAgent');

/**
 * ApprovalAgent — لایه توضیحی/کمکی برای گردش تأیید.
 * تأیید واقعی همچنان با ConfirmationManager + /api/orchestrator/confirm است.
 */
class ApprovalAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'approval_agent',
      'ایجنت تأیید',
      ['approval_status', 'pending_approvals', 'approval_policy', 'request_approval'],
      config
    );
  }

  async process(message) {
    const { intent, originalRequest, pendingConfirmations } = message.payload || {};

    const policy = [
      { action: 'register_expense', requiresConfirmation: true, reason: 'تغییر داده مالی' },
      { action: 'register_income', requiresConfirmation: true, reason: 'تغییر داده مالی' },
      { action: 'generate_invoice', requiresConfirmation: true, reason: 'صدور سند فروش' },
      { action: 'payroll_execute', requiresConfirmation: true, reason: 'پرداخت حقوق' },
      { action: 'check_tax', requiresConfirmation: false, reason: 'فقط محاسبه' },
      { action: 'report_financial', requiresConfirmation: false, reason: 'فقط گزارش' }
    ];

    const pending = Array.isArray(pendingConfirmations) ? pendingConfirmations : [];

    return {
      action: intent || 'approval_status',
      status: 'generated',
      pendingCount: pending.length,
      pending,
      policy,
      message:
        pending.length > 0
          ? ('تعداد تأییدهای در انتظار: ' + pending.length + ' — از /api/orchestrator/confirm استفاده کنید.')
          : 'تأیید معلقی وجود ندارد. سیاست تأیید برای عملیات حساس فعال است.',
      details: {
        note: 'تأیید نهایی فقط با token و تأیید صریح کاربر در همان نشست.',
        originalRequest: originalRequest || ''
      }
    };
  }
}

module.exports = ApprovalAgent;
