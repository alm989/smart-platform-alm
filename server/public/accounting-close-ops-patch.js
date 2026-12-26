/** Close-period button hard bind - always visible feedback */
(function () {
  'use strict';
  if (window.__acctCloseOpsPatchV2) return;
  window.__acctCloseOpsPatchV2 = true;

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

  function api(path, body) {
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(path, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.text().then(function (txt) {
        var j = {};
        try { j = txt ? JSON.parse(txt) : {}; } catch (e) {
          throw new Error('Bad JSON HTTP ' + r.status + ': ' + String(txt).slice(0, 120));
        }
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function status(msg, bad) {
    var box = document.getElementById('repBox');
    var el = document.getElementById('opsStatusBar');
    if (!el && box) {
      el = document.createElement('div');
      el.id = 'opsStatusBar';
      el.style.cssText = 'margin:8px 0;padding:12px;border-radius:8px;font-weight:800;font-size:14px';
      box.insertBefore(el, box.firstChild);
    }
    if (!el) {
      try { console.log('[close-period]', msg); } catch (e) {}
      return;
    }
    el.style.background = bad ? '#7f1d1d' : '#14532d';
    el.style.color = '#fff';
    el.textContent = msg;
  }

  function onCloseClick(ev) {
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    }
    try {
      status('Click received...', false);
      if (!token()) {
        status('LOGIN REQUIRED', true);
        alert('LOGIN REQUIRED - enter accounting first');
        return;
      }
      if (!window.confirm('Close period now?')) {
        status('Cancelled by user', true);
        return;
      }
      status('Sending close-period request...', false);
      var btn = document.getElementById('btnClosePeriod');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Working...';
      }
      api('/api/accounting/close-period', { confirm: true })
        .then(function (r) {
          var msg = (r && (r.message || r.error)) || 'OK';
          if (r && r.voucher) msg += ' | voucher ' + (r.voucher.number || r.voucher.id || '');
          if (r && r.ok === false) {
            status('FAIL: ' + msg, true);
            alert('FAIL: ' + msg);
            return;
          }
          status('OK: ' + msg, false);
          alert('OK: ' + msg);
        })
        .catch(function (e) {
          var err = (e && e.message) ? e.message : String(e);
          status('ERROR: ' + err, true);
          alert('ERROR: ' + err);
        })
        .then(function () {
          if (btn) {
            btn.disabled = false;
            btn.textContent = 'Close period (confirm)';
          }
        });
    } catch (ex) {
      status('JS ERROR: ' + (ex.message || ex), true);
      alert('JS ERROR: ' + (ex.message || ex));
    }
  }

  function onOpeningClick(ev) {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); }
    if (!token()) { alert('LOGIN REQUIRED'); return; }
    if (!window.confirm('Create opening voucher?')) return;
    status('Opening...', false);
    api('/api/accounting/opening', { confirm: true })
      .then(function (r) {
        var msg = 'Opening OK ' + ((r.voucher && (r.voucher.number || r.voucher.id)) || '');
        status(msg, false);
        alert(msg);
      })
      .catch(function (e) {
        status('Opening error: ' + (e.message || e), true);
        alert('Opening error: ' + (e.message || e));
      });
  }

  function bind() {
    var btn = document.getElementById('btnClosePeriod');
    if (btn && !btn.__hardClose) {
      btn.__hardClose = true;
      btn.onclick = onCloseClick;
      btn.addEventListener('click', onCloseClick, true);
      btn.style.cursor = 'pointer';
      btn.style.pointerEvents = 'auto';
      btn.removeAttribute('disabled');
    }
    var op = document.getElementById('btnOpening');
    if (op && !op.__hardOpen) {
      op.__hardOpen = true;
      op.onclick = onOpeningClick;
      op.addEventListener('click', onOpeningClick, true);
    }
  }

  // Capture any button whose text looks like close-period (Persian or English)
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t) return;
    var id = t.id || '';
    var text = (t.textContent || '').replace(/\s+/g, ' ').trim();
    if (id === 'btnClosePeriod' || /\u0628\u0633\u062a\u0646\s*\u062f\u0648\u0631\u0647|Close period/i.test(text)) {
      if (t.tagName === 'BUTTON' || t.closest('button')) {
        var b = t.tagName === 'BUTTON' ? t : t.closest('button');
        if (b && !b.__viaCapture) {
          b.__viaCapture = true;
          setTimeout(function () { b.__viaCapture = false; }, 500);
          onCloseClick(ev);
        }
      }
    }
  }, true);

  setInterval(bind, 800);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
  try { console.log('[accounting-close-ops-patch] loaded'); } catch (e) {}
})();
