/** Post all temp vouchers via existing /api/accounting/vouchers/:id/post */
(function () {
  'use strict';
  if (window.__acctPostAllV2) return;
  window.__acctPostAllV2 = true;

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

  function postAll() {
    if (!token()) { alert('Login required'); return Promise.reject(new Error('auth')); }
    return api('/api/accounting/vouchers', 'GET').then(function (res) {
      var items = (res && res.items) || [];
      var temps = items.filter(function (v) {
        return v && v.status !== 'posted' && v.statusFa !== '\u0642\u0637\u0639\u06cc';
      });
      if (!temps.length) {
        alert('No temp vouchers on server (tempCount=0). Dashboard may be local-only; hard refresh.');
        return { posted: 0, failed: 0, total: 0 };
      }
      var posted = 0, failed = 0, errors = [];
      var chain = Promise.resolve();
      temps.forEach(function (v) {
        chain = chain.then(function () {
          return api('/api/accounting/vouchers/' + encodeURIComponent(v.id) + '/post', 'POST', {})
            .then(function () { posted++; })
            .catch(function (e) {
              failed++;
              errors.push((v.number || v.id) + ': ' + (e.message || e));
            });
        });
      });
      return chain.then(function () {
        var msg = 'Posted: ' + posted + ' / Failed: ' + failed + ' / Temp found: ' + temps.length;
        if (errors.length) msg += '\n' + errors.slice(0, 5).join('\n');
        alert(msg);
        return { posted: posted, failed: failed, total: temps.length };
      });
    });
  }

  window.__postAllAccountingVouchers = postAll;

  function ensureBtn() {
    if (document.getElementById('btnPostAllServer')) return;
    var host = document.querySelector('#p-dash .card') || document.querySelector('#p-dash') || document.querySelector('main');
    if (!host) return;
    var b = document.createElement('button');
    b.id = 'btnPostAllServer';
    b.type = 'button';
    b.textContent = '\u0642\u0637\u0639\u06cc\u200c\u0633\u0627\u0632\u06cc \u0647\u0645\u0647 \u0627\u0633\u0646\u0627\u062f \u0631\u0648\u06cc \u0633\u0631\u0648\u0631';
    b.style.cssText = 'margin:10px 0;padding:10px 14px;border:none;border-radius:10px;background:#b45309;color:#fff;font-weight:800;cursor:pointer;display:block';
    b.onclick = function () {
      if (!confirm('Post ALL temp vouchers on SERVER?')) return;
      b.disabled = true;
      b.textContent = '...';
      postAll().then(function () {
        try { location.reload(); } catch (e) {}
      }).catch(function (e) {
        alert(e.message || e);
      }).then(function () {
        b.disabled = false;
        b.textContent = '\u0642\u0637\u0639\u06cc\u200c\u0633\u0627\u0632\u06cc \u0647\u0645\u0647 \u0627\u0633\u0646\u0627\u062f \u0631\u0648\u06cc \u0633\u0631\u0648\u0631';
      });
    };
    host.insertBefore(b, host.firstChild);
  }

  setInterval(ensureBtn, 1000);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureBtn);
  else ensureBtn();
})();
