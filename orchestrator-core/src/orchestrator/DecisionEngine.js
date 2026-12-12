/**
 * DecisionEngine - نسخه کامل با پوشش همه ایجنت‌ها
 */
class DecisionEngine {
  constructor(registry) {
    this.registry = registry;
    this.intentMap = {
      register_expense:        { capability: 'register_expense',        requiresConfirmation: true,  priority: 9,  agentHint: 'accounting_agent' },
      register_income:         { capability: 'register_income',         requiresConfirmation: true,  priority: 8,  agentHint: 'accounting_agent' },
      generate_invoice:        { capability: 'generate_invoice',        requiresConfirmation: true,  priority: 8,  agentHint: 'invoice_agent' },
      create_invoice:          { capability: 'create_invoice',          requiresConfirmation: true,  priority: 8,  agentHint: 'invoice_agent' },
      list_invoices:           { capability: 'list_invoices',           requiresConfirmation: false, priority: 4,  agentHint: 'invoice_agent' },
      check_tax:               { capability: 'check_tax',               requiresConfirmation: false, priority: 6,  agentHint: 'tax_compliance_agent' },
      calculate_vat:           { capability: 'calculate_vat',           requiresConfirmation: false, priority: 6,  agentHint: 'tax_compliance_agent' },
      tax_declaration_preview: { capability: 'tax_declaration_preview', requiresConfirmation: false, priority: 5,  agentHint: 'tax_compliance_agent' },
      payroll_preview:         { capability: 'payroll_preview',         requiresConfirmation: false, priority: 6,  agentHint: 'payroll_agent' },
      payroll_execute:         { capability: 'payroll_execute',         requiresConfirmation: true,  priority: 10, agentHint: 'payroll_agent' },
      report_financial:        { capability: 'financial_report',        requiresConfirmation: false, priority: 5,  agentHint: 'report_agent' },
      financial_report:        { capability: 'financial_report',        requiresConfirmation: false, priority: 5,  agentHint: 'report_agent' },
      cashflow_report:         { capability: 'cashflow_report',         requiresConfirmation: false, priority: 5,  agentHint: 'cashflow_agent' },
      inventory_report:        { capability: 'inventory_report',        requiresConfirmation: false, priority: 5,  agentHint: 'inventory_agent' },
      check_stock:             { capability: 'check_stock',             requiresConfirmation: false, priority: 5,  agentHint: 'inventory_agent' },
      low_stock_alert:         { capability: 'low_stock_alert',         requiresConfirmation: false, priority: 6,  agentHint: 'inventory_agent' },
      document_summary:        { capability: 'document_summary',        requiresConfirmation: false, priority: 4,  agentHint: 'document_agent' },
      request_approval:        { capability: 'request_approval',        requiresConfirmation: false, priority: 5,  agentHint: 'approval_agent' },
      audit_report:            { capability: 'audit_report',            requiresConfirmation: false, priority: 4,  agentHint: 'audit_agent' },
      prepare_notification:    { capability: 'prepare_notification',    requiresConfirmation: false, priority: 5,  agentHint: 'notification_agent' },
      legal_check:             { capability: 'legal_advice',            requiresConfirmation: false, priority: 6,  agentHint: 'legal_agent' },
      legal_advice:            { capability: 'legal_advice',            requiresConfirmation: false, priority: 6,  agentHint: 'legal_agent' },
      labor_law_check:         { capability: 'labor_law_check',         requiresConfirmation: false, priority: 6,  agentHint: 'legal_agent' },
      bank_reconcile:          { capability: 'bank_reconcile',          requiresConfirmation: false, priority: 6,  agentHint: 'bank_agent' },
      bank_status:             { capability: 'bank_status',             requiresConfirmation: false, priority: 5,  agentHint: 'bank_agent' },
      customer_status:         { capability: 'customer_status',         requiresConfirmation: false, priority: 5,  agentHint: 'customer_agent' },
      customer_debt:           { capability: 'customer_debt',           requiresConfirmation: false, priority: 5,  agentHint: 'customer_agent' },
      purchase_report:         { capability: 'purchase_report',         requiresConfirmation: false, priority: 5,  agentHint: 'purchase_agent' },
      supplier_status:         { capability: 'supplier_status',         requiresConfirmation: false, priority: 5,  agentHint: 'purchase_agent' },
      open_orders:             { capability: 'open_orders',             requiresConfirmation: false, priority: 5,  agentHint: 'purchase_agent' },
      purchase_receipts:       { capability: 'purchase_receipts',       requiresConfirmation: false, priority: 5,  agentHint: 'purchase_agent' }
    };
  }

  decide(userRequest) {
    const text = (userRequest || '').trim();
    const intent = this.detectIntent(text);
    const mapping = this.intentMap[intent];

    if (!mapping) {
      return {
        success: false,
        reason: 'unknown_intent',
        intent: 'unknown',
        confidence: 0.15,
        message: 'درخواست شناسایی نشد. لطفاً واضح‌تر بیان کنید.',
        suggestions: [
          'یک هزینه 5 میلیون تومانی ثبت کن',
          'مالیات ارزش افزوده را محاسبه کن',
          'گزارش مالی ماه جاری را بده',
          'وضعیت انبار را نشان بده',
          'یک اعلان یادآوری جلسه آماده کن',
          'گزارش خرید را نشان بده'
        ]
      };
    }

    let agent = mapping.agentHint ? this.registry.getAgent(mapping.agentHint) : null;
    if (!agent) agent = this.registry.getAgentByCapability(mapping.capability);

    if (!agent) {
      return {
        success: false,
        reason: 'no_agent_available',
        intent,
        capability: mapping.capability,
        confidence: 0.4,
        message: 'ایجنت مناسب برای «' + intent + '» پیدا نشد.'
      };
    }

    const confidence = this.calculateConfidence(text, intent);

    return {
      success: true,
      intent,
      capability: mapping.capability,
      agents: [agent.agentId],
      requiresConfirmation: mapping.requiresConfirmation,
      priority: mapping.priority,
      confidence,
      originalRequest: text,
      reasoning: {
        detectedIntent: intent,
        confidence,
        explanation: 'درخواست به عنوان «' + intent + '» با اطمینان ' + Math.round(confidence * 100) + '٪ شناسایی شد.'
      }
    };
  }

  detectIntent(text) {
    const t = String(text || '').toLowerCase();

    if (/(اعلان|نوتیف|notification|یادآوری)/.test(t)) return 'prepare_notification';
    if (/(استخراج\s*سند|استخراج|مدرک|ocr|document_summary)/.test(t)) return 'document_summary';
    if (/(هزینه|خرج|پرداخت\s*هزینه|ثبت\s*هزینه)/.test(t)) return 'register_expense';
    if (/(درآمد|واریز|دریافت\s*وجه|ثبت\s*درآمد)/.test(t)) return 'register_income';
    if (/(فاکتور|صورتحساب|invoice)/.test(t)) {
      if (/(لیست|فهرست|نمایش|همه)/.test(t)) return 'list_invoices';
      return 'generate_invoice';
    }
    if (/(اظهارنامه)/.test(t)) return 'tax_declaration_preview';
    if (/(ارزش\s*افزوده|vat)/.test(t)) return 'calculate_vat';
    if (/(مالیات|tax)/.test(t)) return 'check_tax';
    if (/(حقوق|دستمزد|payroll)/.test(t) && !/(حقوقی)/.test(t)) {
      if (/(پرداخت|اجرا|واریز|نهایی)/.test(t)) return 'payroll_execute';
      return 'payroll_preview';
    }
    if (/(جریان\s*نقد|نقدینگی|cash\s*flow|موجودی\s*نقد)/.test(t)) return 'cashflow_report';
    if (/(گزارش\s*مالی|سود\s*و\s*زیان|ترازنامه)/.test(t)) return 'report_financial';
    if (/(انبار|موجودی\s*کالا|کالا|stock|inventory)/.test(t) && !/(خرید|تأمین|سفارش\s*خرید)/.test(t)) {
      if (/(کم|هشدار|پایین|کمبود)/.test(t)) return 'low_stock_alert';
      return 'inventory_report';
    }
    if (/(خرید|تأمین\s*کننده|تامین\s*کننده|سفارش\s*خرید|purchase|supplier)/.test(t)) {
      if (/(تأمین|تامین|supplier)/.test(t)) return 'supplier_status';
      if (/(رسید)/.test(t)) return 'purchase_receipts';
      if (/(باز|باز\s*مانده)/.test(t)) return 'open_orders';
      return 'purchase_report';
    }
    if (/(سند|مدرک|ocr|استخراج|document)/.test(t)) return 'document_summary';
    if (/(تأیید|تایید|approval|درخواست\s*تأیید|سیاست\s*تأیید|سیاست\s*تایید)/.test(t)) return 'request_approval';
    if (/(ممیزی|لاگ|audit|فعالیت\s*کاربر)/.test(t)) return 'audit_report';
    if (/(قرارداد\s*کار|کارگر|مرخصی)/.test(t)) return 'labor_law_check';
    if (/(قانون|حقوقی|legal|قرارداد|ماده)/.test(t)) return 'legal_check';

    // بانک: تطبیق جدا از وضعیت/موجودی
    if (/(تطبیق|reconcile|مغایرت|صورتحساب\s*بانک)/.test(t)) return 'bank_reconcile';
    if (/(بانک|موجودی\s*بانک|bank)/.test(t)) return 'bank_status';

    if (/(مشتری|بدهکار|بستانکار|مطالبات|customer)/.test(t)) return 'customer_status';

    return 'unknown';
  }

  calculateConfidence(text, intent) {
    if (intent === 'unknown') return 0.15;
    const t = String(text || '').toLowerCase();
    let score = 0.55;
    ['ثبت', 'محاسبه', 'گزارش', 'صادر', 'نمایش', 'بررسی', 'وضعیت'].forEach(w => {
      if (t.includes(w)) score += 0.08;
    });
    if (text && text.length > 12 && text.length < 120) score += 0.1;
    if (/\d/.test(String(text || '')) && ['register_expense', 'register_income', 'generate_invoice', 'calculate_vat'].includes(intent)) {
      score += 0.12;
    }
    return Math.min(0.97, Math.round(score * 100) / 100);
  }
}

module.exports = DecisionEngine;
