const BaseAgent = require('./BaseAgent');

/**
 * LegalAgent — راهنمای ساخت‌یافته (غیر وکالت).
 * پاسخ‌ها جنبه اطلاع‌رسانی دارند و جایگزین مشاوره حقوقی تخصصی نیستند.
 */
class LegalAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'legal_agent',
      'ایجنت مشاور حقوقی',
      ['legal_advice', 'contract_check', 'compliance_check', 'labor_law_check'],
      config
    );
  }

  async process(message) {
    const { intent, originalRequest } = message.payload || {};
    const text = (originalRequest || '').toLowerCase();

    let topic = 'general';
    if (intent === 'labor_law_check' || /کارگر|کارمند|حقوق|اخراج|مرخصی|بیمه/.test(text)) topic = 'labor';
    else if (intent === 'contract_check' || /قرارداد|عقد|فسخ/.test(text)) topic = 'contract';
    else if (intent === 'compliance_check' || /مالیات|ارزش افزوده|اظهارنامه|قانون/.test(text)) topic = 'compliance';

    const playbooks = {
      labor: {
        title: 'روابط کار',
        points: [
          'قرارداد کار بهتر است کتبی و شامل شرح شغل، مزد، ساعات و محل کار باشد.',
          'پرداخت حقوق و بیمه طبق مقررات جاری و مواعد اعلام‌شده پیگیری شود.',
          'فسخ/خاتمه همکاری نیازمند رعایت تشریفات قانونی و مستندسازی است.'
        ]
      },
      contract: {
        title: 'قراردادها',
        points: [
          'طرفین، موضوع، مبلغ، مدت، تعهدات و ضمانت اجرا را صریح بنویسید.',
          'شرط فسخ، داوری/مرجع حل اختلاف و فورس‌ماژور را مشخص کنید.',
          'نسخه امضاشده و پیوست‌ها را بایگانی کنید.'
        ]
      },
      compliance: {
        title: 'رعایت مقررات مالی/مالیاتی',
        points: [
          'اظهار و پرداخت مالیات/ارزش افزوده طبق مواعد سازمان امور مالیاتی پیگیری شود.',
          'اسناد فروش و خرید و دفاتر باید قابل ارائه باشند.',
          'برای تصمیم‌های حساس از مشاور مالیاتی/حقوقی تأیید بگیرید.'
        ]
      },
      general: {
        title: 'راهنمای عمومی',
        points: [
          'این پاسخ جنبه اطلاع‌رسانی دارد و مشاوره حقوقی موردی نیست.',
          'برای اختلاف یا قرارداد مهم به متخصص مراجعه کنید.',
          'مستندات و مکاتبات را نگهداری کنید.'
        ]
      }
    };

    const pb = playbooks[topic];

    return {
      action: intent || 'legal_advice',
      status: 'advisory',
      topic,
      title: pb.title,
      points: pb.points,
      disclaimer: 'این خروجی جایگزین وکیل یا مشاور رسمی نیست.',
      message: 'راهنمای «' + pb.title + '» آماده شد (' + pb.points.length + ' نکته).',
      details: { originalRequest: originalRequest || '' }
    };
  }
}

module.exports = LegalAgent;
