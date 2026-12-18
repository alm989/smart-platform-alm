/** Normalize mojibake Persian keys/values in accounting payloads */
'use strict';

const KEY_FIX = {
  'Ø´Ù…Ø§Ø±Ù‡': 'شماره',
  'ØªØ§Ø±ÛŒØ®': 'تاریخ',
  'Ù†ÙˆØ¹': 'نوع',
  'ÙˆØ¶Ø¹ÛŒØª': 'وضعیت',
  'Ø´Ø±Ø­': 'شرح',
  'Ø¨Ø¯Ù‡Ú©Ø§Ø±': 'بدهکار',
  'Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±': 'بستانکار',
  'Ú©Ø¯ Ø­Ø³Ø§Ø¨': 'کد حساب',
  'Ø±Ø¯ÛŒÙ‡â€ŒÙ‡Ø§': 'ردیف‌ها',
  'Ø±Ø¯ÛŒÙ‡\u200cÙ‡Ø§': 'ردیف‌ها',
  'Ú©Ø¯': 'کد',
  'Ù†Ø§Ù…': 'نام',
  'Ø¹Ù†ÙˆØ§Ù†': 'عنوان',
  'Ø§Ø² ØªØ§Ø±ÛŒØ®': 'از تاریخ',
  'ØªØ§ ØªØ§Ø±ÛŒØ®': 'تا تاریخ',
  'Ø³Ø§Ù„': 'سال'
};

function looksMojibake(s) {
  if (typeof s !== 'string' || !s) return false;
  return /Ã.|Â.|Ø.|Ù.|Û.|Ú./.test(s);
}

function repairString(s) {
  if (typeof s !== 'string' || !s) return s;
  if (!looksMojibake(s)) return s;
  try {
    const fixed = Buffer.from(s, 'latin1').toString('utf8');
    if (/[\u0600-\u06FF]/.test(fixed)) return fixed;
    return s;
  } catch (e) {
    return s;
  }
}

function repairKey(k) {
  if (KEY_FIX[k]) return KEY_FIX[k];
  return repairString(k);
}

function deepRepair(val) {
  if (val == null) return val;
  if (typeof val === 'string') return repairString(val);
  if (Array.isArray(val)) return val.map(deepRepair);
  if (typeof val === 'object') {
    const out = {};
    Object.keys(val).forEach((k) => {
      out[repairKey(k)] = deepRepair(val[k]);
    });
    return out;
  }
  return val;
}

function normalizeAccountingFile(raw) {
  return deepRepair(raw);
}

module.exports = {
  repairString,
  deepRepair,
  normalizeAccountingFile,
  KEY_FIX
};
