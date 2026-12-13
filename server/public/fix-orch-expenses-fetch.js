/**
 * Override loadOrchExpenses / invoice helpers to send JWT and show clear errors.
 * Include AFTER any older inline loadOrchExpenses in accounting.html:
 *   <script src="fix-orch-expenses-fetch.js"></script>
 */
(function () {
  'use strict';

  var TOKEN_KEY = 'orch_jwt_token';

  function token() {
    try {
      return localStorage.getItem(TOKEN_KEY) || localStorage.getItem('token') || localStorage.getItem('jwt') || '';
    } catch (_) {
      return '';
    }
  }

  function authHeaders() {
    var h = { Accept: 'application/json' };
    var t = token();
    if (t) h['Authorization'] = 'Bearer ' + t;
    return h;
  }

  function baseHint() {
    if (location.protocol === 'file:') {
      return 'صفحه را از file:// باز کرده‌اید. باید از طریق سرور باز شود: http://127.0.0.1:8787/accounting.html';
    }
    return '';
  }

  async function fetchJson(url, opt) {
    var res;
    try {
      res = await fetch(url, opt);
    } catch (e) {
      var msg = 'Failed to fetch';
      if (baseHint()) msg += ' — ' + baseHint();
      else msg += ' — سرور روشن است؟ http://127.0.0.1:8787/api/health';
      throw new Error(msg);
    }
    var data = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      var err = (data && (data.error || data.message)) || res.status + ' ' + res.statusText;
      if (res.status === 401) {
        err += ' — ابتدا از orchestrator.html وارد شوید تا توکن ذخیره شود.';
      }
      throw new Error(err);
    }
    return data;
  }

  window.loadOrchExpenses = async function loadOrchExpenses() {
    var box = document.getElementById('orch-expenses-box');
    var tableBody =
      document.querySelector('#orch-expenses-box tbody') ||
      document.getElementById('orch-expenses-tbody');
    var errEl =
      document.getElementById('orch-expenses-error') ||
      document.querySelector('#orch-expenses-box .err, #orch-expenses-box .error');

    function showErr(t) {
      if (errEl) errEl.textContent = t;
      else if (box) {
        var p = box.querySelector('[data-orch-err]') || document.createElement('div');
        p.setAttribute('data-orch-err', '1');
        p.style.color = '#fca5a5';
        p.style.fontSize = '12px';
        p.style.marginTop = '8px';
        p.textContent = t;
        if (!p.parentNode) box.appendChild(p);
      }
      console.warn('[orch expenses]', t);
    }

    try {
      var data = await fetchJson('/api/orchestrator/expenses', {
        method: 'GET',
        headers: authHeaders(),
        credentials: 'same-origin'
      });
      var items = data.items || [];
      if (tableBody) {
        if (!items.length) {
          tableBody.innerHTML =
            '<tr><td colspan="5" style="text-align:center;color:#94a3b8">موردی نیست</td></tr>';
        } else {
          tableBody.innerHTML = items
            .map(function (it) {
              return (
                '<tr>' +
                '<td>' +
                (it.description || '—') +
                '</td>' +
                '<td>' +
                (it.amountFormatted || it.amount || '—') +
                '</td>' +
                '<td>' +
                (it.dateFa || (it.date || '').slice(0, 10) || '—') +
                '</td>' +
                '<td>' +
                (it.confidence != null ? it.confidence : '—') +
                '</td>' +
                '<td>' +
                (it.id || '—') +
                '</td>' +
                '</tr>'
              );
            })
            .join('');
        }
      }
      if (errEl) errEl.textContent = '';
      var ok = box && box.querySelector('[data-orch-err]');
      if (ok) ok.textContent = '';
      return data;
    } catch (e) {
      showErr('خطا در بارگذاری: ' + (e.message || e));
      throw e;
    }
  };

  // auto-refresh if box exists
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (document.getElementById('orch-expenses-box')) {
        window.loadOrchExpenses().catch(function () {});
      }
    });
  } else if (document.getElementById('orch-expenses-box')) {
    window.loadOrchExpenses().catch(function () {});
  }
})();
