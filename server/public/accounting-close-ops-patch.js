/** v8.1 — تقویت واکنش دکمه بستن دوره / عملیات دوره (پس از accounting-reports-ui.js) */
(function () {
  'use strict';
  if (window.__acctCloseOpsPatch) return;
  window.__acctCloseOpsPatch = true;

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

  function api(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function setOpsStatus(msg, isErr) {
    var el = document.getElementById('opsStatusBar');
    if (!el) {
      var box = document.getElementById('repBox');
      if (!box) return;
      el = document.createElement('div');
      el.id = 'opsStatusBar';
      el.style.cssText = 'margin:8px 0;padding:10px;border-radius:8px;font-weight:700';
      box.insertBefore(el, box.firstChild);
    }
    el.style.background = isErr ? '#7f1d1d' : '#14532d';
    el.style.color = '#fff';
    el.textContent = msg;
  }

  function bindCloseButton() {
    var btn = document.getElementById('btnClosePeriod');
    if (!btn || btn.__closeBound) return;
    btn.__closeBound = true;
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();

      if (!token()) {
        setOpsStatus('ابتدا وارد شوید', true);
        alert('وارد نشده‌اید');
        return;
      }

      var ok = window.confirm('بستن دوره قطعی شود؟\nاسناد درآمد/هزینه قطعی صفر می‌شوند و نتیجه به 3201 می‌رود.');
      if (!ok) {
        setOpsStatus('لغو شد توسط کاربر', true);
        return;
      }

      btn.disabled = true;
      var oldText = btn.textContent;
      btn.textContent = 'در حال بستن…';
      setOpsStatus('درخواست بستن دوره ارسال شد…', false);

      api('/api/accounting/close-period', {
        method: 'POST',
        body: { confirm: true }
      }).then(function (r) {
        var msg = (r && (r.message || r.error)) || 'انجام شد';
        if (r && r.voucher) {
          msg += ' | سند: ' + (r.voucher.number || r.voucher.id || '');
        }
        if (r && r.profitLoss) {
          msg += ' | نتیجه: ' + (r.profitLoss.resultLabel || '') + ' ' +
            (r.profitLoss.absResult != null ? r.profitLoss.absResult : r.profitLoss.netProfit);
        }
        setOpsStatus('✓ ' + msg, false);
        alert(msg);
        try {
          if (typeof window.__openUnifiedReports === 'function') {
            /* stay on ops */
          }
        } catch (e) {}
      }).catch(function (e) {
        var err = (e && e.message) ? e.message : String(e);
        setOpsStatus('✗ ' + err, true);
        alert('خطای بستن دوره:\n' + err);
      }).finally(function () {
        btn.disabled = false;
        btn.textContent = oldText || 'بستن دوره (confirm)';
      });
    }, true);
  }

  function bindOpening() {
    var btn = document.getElementById('btnOpening');
    if (!btn || btn.__openBound) return;
    btn.__openBound = true;
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (!confirm('ثبت سند افتتاحیه؟')) return;
      btn.disabled = true;
      setOpsStatus('ثبت افتتاحیه…', false);
      api('/api/accounting/opening', { method: 'POST', body: { confirm: true } })
        .then(function (r) {
          var msg = 'افتتاحیه ثبت شد ' + ((r.voucher && (r.voucher.number || r.voucher.id)) || '');
          setOpsStatus('✓ ' + msg, false);
          alert(msg);
        })
        .catch(function (e) {
          setOpsStatus('✗ ' + (e.message || e), true);
          alert('خطا: ' + (e.message || e));
        })
        .finally(function () { btn.disabled = false; });
    }, true);
  }

  function observe() {
    bindCloseButton();
    bindOpening();
  }

  var obs = new MutationObserver(function () { observe(); });
  if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  setInterval(observe, 1500);
  observe();
})();
