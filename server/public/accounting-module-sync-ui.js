/** UI: sync sales/purchase/payroll/bank/cashbox/petty -> accounting */
(function () {
  'use strict';
  if (window.__acctModSyncUi) return;
  window.__acctModSyncUi = true;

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

  function api(path, method, body) {
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(path, {
      method: method || 'GET',
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function ensure() {
    if (document.getElementById('btnModSyncAcct')) return;
    var host = document.querySelector('#p-dash .card') || document.querySelector('#p-dash') || document.querySelector('main');
    if (!host) return;

    var box = document.createElement('div');
    box.id = 'modSyncBox';
    box.style.cssText = 'margin:12px 0;padding:12px;border-radius:12px;border:1px solid #334155;background:#111827;color:#e5e7eb';
    box.innerHTML =
      '<div style="font-weight:800;margin-bottom:6px;color:#93c5fd">اتصال ماژول‌ها به حسابداری</div>' +
      '<div style="font-size:12px;color:#94a3b8;margin-bottom:8px">فروش · خرید · حقوق · بانک · صندوق · تنخواه → سند حسابداری (بدون تکرار)</div>' +
      '<div id="modSyncPreview" style="font-size:12px;margin-bottom:8px;color:#cbd5e1">—</div>' +
      '<button type="button" id="btnModSyncPreview" style="margin:2px;padding:8px 12px;border:none;border-radius:8px;background:#334155;color:#fff;cursor:pointer">پیش‌نمایش</button>' +
      '<button type="button" id="btnModSyncAcct" style="margin:2px;padding:8px 12px;border:none;border-radius:8px;background:#059669;color:#fff;font-weight:800;cursor:pointer">همگام‌سازی و صدور سند</button>';

    host.insertBefore(box, host.firstChild);

    document.getElementById('btnModSyncPreview').onclick = function () {
      if (!token()) return alert('وارد شوید');
      api('/api/accounting/sync-modules/preview', 'GET')
        .then(function (r) {
          var st = r.stats || {};
          document.getElementById('modSyncPreview').textContent =
            'اثرها: ' + (r.effectCount || 0) +
            ' | فروش ' + (st.sales || 0) +
            ' | خرید ' + (st.purchase || 0) +
            ' | حقوق ' + (st.payroll || 0) +
            ' | بانک ' + (st.bank || 0) +
            ' | صندوق ' + (st.cashbox || 0) +
            ' | تنخواه ' + (st.pettycash || 0);
        })
        .catch(function (e) { alert(e.message || e); });
    };

    document.getElementById('btnModSyncAcct').onclick = function () {
      if (!token()) return alert('وارد شوید');
      if (!confirm('اسناد حسابداری از ماژول‌ها صادر شود؟ (تکراری‌ها رد می‌شوند)')) return;
      var btn = document.getElementById('btnModSyncAcct');
      btn.disabled = true;
      api('/api/accounting/sync-modules', 'POST', { confirm: true })
        .then(function (r) {
          alert((r.message || 'OK') + '\nimported=' + r.imported + ' skipped=' + r.skipped + ' failed=' + r.failed);
          try { location.reload(); } catch (e) {}
        })
        .catch(function (e) { alert(e.message || e); })
        .then(function () { btn.disabled = false; });
    };
  }

  setInterval(ensure, 1200);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensure);
  else ensure();
})();
