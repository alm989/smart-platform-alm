/** Stage2: after module save, optional auto-sync to accounting */
(function () {
  'use strict';
  if (window.__suiteAutoSyncHook) return;
  window.__suiteAutoSyncHook = true;

  function token() {
    var keys = ['smart_suite_api_token', 'ss_token', 'suite_token', 'auth_token', 'jwt', 'token'];
    var stores = [];
    try { stores.push(sessionStorage); } catch (e) {}
    try { stores.push(localStorage); } catch (e) {}
    for (var s = 0; s < stores.length; s++) {
      for (var i = 0; i < keys.length; i++) {
        try {
          var t = stores[s].getItem(keys[i]);
          if (t && String(t).length > 10) return String(t).replace(/^Bearer\s+/i, '');
        } catch (e2) {}
      }
    }
    return '';
  }

  function detectModule() {
    var p = (location.pathname || '').toLowerCase();
    if (p.indexOf('sales') >= 0) return 'sales';
    if (p.indexOf('bank') >= 0) return 'bank';
    if (p.indexOf('cashbox') >= 0) return 'cashbox';
    if (p.indexOf('purchase') >= 0) return 'purchase';
    if (p.indexOf('payroll') >= 0) return 'payroll';
    if (p.indexOf('warehouse') >= 0) return 'warehouse';
    if (p.indexOf('petty') >= 0) return 'pettycash';
    return '';
  }

  var timer = null;
  function scheduleAutoSync() {
    var mod = detectModule();
    if (!mod || !token()) return;
    clearTimeout(timer);
    timer = setTimeout(function () {
      fetch('/api/accounting/sync-modules/auto', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Authorization: 'Bearer ' + token()
        },
        body: JSON.stringify({ module: mod })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.ok && j.imported > 0) {
          try { console.log('[auto-sync]', mod, j.message); } catch (e) {}
        }
      }).catch(function () {});
    }, 1500);
  }

  // Hook common save patterns
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t) return;
    var txt = (t.textContent || '') + ' ' + (t.className || '') + ' ' + (t.id || '');
    if (/ثبت|save|btn-save|btn-p/i.test(txt)) scheduleAutoSync();
  }, true);

  try {
    var _set = localStorage.setItem.bind(localStorage);
    localStorage.setItem = function (k, v) {
      _set(k, v);
      if (/smart_mod_/i.test(String(k))) scheduleAutoSync();
    };
  } catch (e) {}
})();
