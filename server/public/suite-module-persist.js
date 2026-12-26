/** Persist suite module localStorage DB to server data/modules */
(function () {
  'use strict';
  if (window.__suiteModulePersist) return;
  window.__suiteModulePersist = true;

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
    var map = [
      ['sales', 'sales'], ['purchase', 'purchase'], ['payroll', 'payroll'],
      ['bank', 'bank'], ['cashbox', 'cashbox'], ['petty', 'pettycash'],
      ['warehouse', 'warehouse'], ['fixedasset', 'fixedassets'], ['production', 'production'],
      ['tax', 'tax'], ['budget', 'budget'], ['contract', 'contracts'],
      ['project', 'projects'], ['fleet', 'fleet'], ['personnel', 'employees'],
      ['employee', 'employees']
    ];
    for (var i = 0; i < map.length; i++) {
      if (p.indexOf(map[i][0]) >= 0) return map[i][1];
    }
    // data-module on suite-facilities
    try {
      var sc = document.querySelector('script[data-module]');
      if (sc) {
        var m = sc.getAttribute('data-module');
        if (m === 'personnel') return 'employees';
        return m;
      }
    } catch (e) {}
    return '';
  }

  function findDbObject() {
    // common patterns in suite modules
    try {
      if (typeof window.loadDB === 'function') return window.loadDB();
    } catch (e) {}
    try {
      if (typeof loadDB === 'function') return loadDB();
    } catch (e2) {}
    // localStorage smart_mod_*_v2
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && /^smart_mod_/.test(k) && /_v2$/.test(k)) {
          var v = JSON.parse(localStorage.getItem(k));
          if (v && v.stores) return v;
        }
      }
    } catch (e3) {}
    return null;
  }

  var timer = null;
  function persistNow(reason) {
    var mod = detectModule();
    var tok = token();
    if (!mod || !tok) return;
    var db = findDbObject();
    if (!db || !db.stores) return;

    fetch('/api/modules/' + encodeURIComponent(mod), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: 'Bearer ' + tok
      },
      body: JSON.stringify({
        version: db.version || 2,
        payload: {
          version: db.version || 2,
          stores: db.stores,
          meta: db.meta || {},
          updatedAt: new Date().toISOString()
        }
      })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok) {
        try {
          console.log('[module-persist]', mod, reason || '', j.updatedAt);
          window.__lastModulePersist = { mod: mod, at: j.updatedAt, ok: true };
        } catch (e) {}
        // trigger auto-sync hook if present
        try {
          if (window.__suiteAutoSyncHook) {
            /* auto-sync listens to storage/click; fire a soft event */
          }
          fetch('/api/accounting/sync-modules/auto', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              Authorization: 'Bearer ' + tok
            },
            body: JSON.stringify({ module: mod })
          }).catch(function () {});
        } catch (e2) {}
      }
    }).catch(function () {});
  }

  function schedule(reason) {
    clearTimeout(timer);
    timer = setTimeout(function () { persistNow(reason); }, 1200);
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t) return;
    var txt = (t.textContent || '') + ' ' + (t.className || '');
    if (/ثبت|save|btn-save|btn-p|btn-ok/i.test(txt)) schedule('click-save');
  }, true);

  try {
    var _set = localStorage.setItem.bind(localStorage);
    localStorage.setItem = function (k, v) {
      _set(k, v);
      if (/smart_mod_/i.test(String(k))) schedule('localStorage');
    };
  } catch (e) {}

  // manual API
  window.suitePersistModuleNow = function () { persistNow('manual'); };
})();
