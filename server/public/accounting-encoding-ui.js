/** Client: fix mojibake keys when listing vouchers in classic UI */
(function () {
  'use strict';
  if (window.__acctEncUi) return;
  window.__acctEncUi = true;

  var KEY_FIX = {
    'Ø´Ù…Ø§Ø±Ù‡': 'شماره',
    'ØªØ§Ø±ÛŒØ®': 'تاریخ',
    'Ù†ÙˆØ¹': 'نوع',
    'ÙˆØ¶Ø¹ÛŒØª': 'وضعیت',
    'Ø´Ø±Ø­': 'شرح',
    'Ø¨Ø¯Ù‡Ú©Ø§Ø±': 'بدهکار',
    'Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±': 'بستانکار',
    'Ú©Ø¯ Ø­Ø³Ø§Ø¨': 'کد حساب',
    'Ú©Ø¯': 'کد',
    'Ù†Ø§Ù…': 'نام'
  };

  function looks(s) {
    return typeof s === 'string' && /Ã.|Â.|Ø.|Ù.|Û.|Ú./.test(s);
  }

  function repairStr(s) {
    if (!looks(s)) return s;
    try {
      var bytes = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff;
      var fixed = new TextDecoder('utf-8').decode(bytes);
      if (/[\u0600-\u06FF]/.test(fixed)) return fixed;
    } catch (e) {}
    return s;
  }

  function fixObj(o) {
    if (!o || typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.map(fixObj);
    var out = {};
    Object.keys(o).forEach(function (k) {
      var nk = KEY_FIX[k] || repairStr(k);
      out[nk] = typeof o[k] === 'string' ? repairStr(o[k]) : fixObj(o[k]);
    });
    return out;
  }

  function patchLocalStorage() {
    try {
      var KEY = 'smart_mod_accounting_v2';
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      if (!looks(raw) && raw.indexOf('Ø') < 0) return;
      var db = JSON.parse(raw);
      var fixed = fixObj(db);
      localStorage.setItem(KEY, JSON.stringify(fixed));
      console.info('[acct-enc-ui] localStorage repaired');
    } catch (e) {
      console.warn('[acct-enc-ui]', e);
    }
  }

  patchLocalStorage();
  document.addEventListener('DOMContentLoaded', patchLocalStorage);
})();
