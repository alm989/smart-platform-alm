const BaseAgent = require('./BaseAgent');
const fs = require('fs');
const path = require('path');

/**
 * NotificationAgent — فقط پیش‌نویس و ذخیره محلی.
 * طبق سیاست امنیتی: بدون ارسال خودکار ایمیل/تلگرام.
 */
class NotificationAgent extends BaseAgent {
  constructor(config = {}) {
    super(
      'notification_agent',
      'ایجنت اعلان',
      ['send_notification', 'prepare_notification', 'list_notifications', 'notification_preview'],
      config
    );

    const candidates = [
      path.join(process.cwd(), 'data', 'modules'),
      path.join(process.cwd(), 'server', 'data', 'modules'),
      path.join(__dirname, '..', '..', '..', 'server', 'data', 'modules')
    ];
    this.dataDir = candidates.find(p => fs.existsSync(p)) || candidates[0];
    this.file = path.join(this.dataDir, 'orchestrator-notifications.json');
  }

  async process(message) {
    const { intent, originalRequest, userId } = message.payload || {};
    const text = originalRequest || '';

    if (intent === 'list_notifications' || /لیست|فهرست/.test(text)) {
      const items = this.load().items || [];
      return {
        action: 'list_notifications',
        status: 'generated',
        total: items.length,
        items: items.slice(0, 20),
        message: 'تعداد پیش‌نویس اعلان: ' + items.length,
        details: { file: this.file, note: 'ارسال خودکار انجام نمی‌شود.' }
      };
    }

    const draft = {
      id: 'ntf_' + Date.now().toString(36),
      createdAt: new Date().toISOString(),
      userId: userId || 'admin',
      channel: /تلگرام|telegram/i.test(text) ? 'telegram' : /ایمیل|email/i.test(text) ? 'email' : 'in_app',
      status: 'draft',
      body: text || 'اعلان بدون متن',
      autoSend: false
    };

    const saved = this.append(draft);

    return {
      action: intent === 'send_notification' ? 'prepare_notification' : intent || 'prepare_notification',
      status: 'draft',
      draft,
      saveResult: saved,
      message:
        'پیش‌نویس اعلان ذخیره شد. ارسال خودکار غیرفعال است؛ برای ارسال واقعی تأیید جداگانه و کانال دستی لازم است.',
      details: {
        policy: 'no_auto_email_no_auto_telegram',
        file: this.file,
        originalRequest: text
      }
    };
  }

  load() {
    try {
      if (!fs.existsSync(this.file)) return { version: 1, items: [] };
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (_) {
      return { version: 1, items: [] };
    }
  }

  append(item) {
    try {
      const data = this.load();
      data.items = data.items || [];
      data.items.unshift(item);
      data.updatedAt = new Date().toISOString();
      data.version = (data.version || 0) + 1;
      fs.writeFileSync(this.file, JSON.stringify(data, null, 2), 'utf8');
      return { success: true, total: data.items.length };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }
}

module.exports = NotificationAgent;
