/** Year-end helper panel after period close */
(function () {
  'use strict';
  if (window.__acctYearEndV1) return;
  window.__acctYearEndV1 = true;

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

  function fa(n) {
    try { return Number(n || 0).toLocaleString('en-US'); } catch (e) { return String(n); }
  }

  function ensurePanel() {
    if (document.getElementById('yearEndBox')) return;
    var host = document.querySelector('#p-dash .card') || document.querySelector('#p-dash') || document.querySelector('main');
    if (!host) return;
    var box = document.createElement('div');
    box.id = 'yearEndBox';
    box.style.cssText = 'margin:12px 0;padding:14px;border-radius:12px;border:1px solid #334155;background:#0f172a;color:#e2e8f0';
    box.innerHTML =
      '<h3 style="margin:0 0 8px;color:#7dd3fc">بسته پایان دوره</h3>' +
      '<p id="yeStatus" style="font-size:13px;color:#94a3b8">آخرین بستن دوره را از سرور می‌خواند…</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">' +
      '<button type="button" id="yeRefresh" style="padding:8px 12px;border:none;border-radius:8px;background:#334155;color:#fff;cursor:pointer">بروزرسانی</button>' +
      '<button type="button" id="yePl" style="padding:8px 12px;border:none;border-radius:8px;background:#0369a1;color:#fff;cursor:pointer">سود و زیان</button>' +
      '<button type="button" id="yeBs" style="padding:8px 12px;border:none;border-radius:8px;background:#0f766e;color:#fff;cursor:pointer">ترازنامه</button>' +
      '<button type="button" id="yeOpen" style="padding:8px 12px;border:none;border-radius:8px;background:#7c3aed;color:#fff;cursor:pointer">افتتاحیه دوره جدید</button>' +
      '<button type="button" id="yeLock" style="padding:8px 12px;border:none;border-radius:8px;background:#b45309;color:#fff;cursor:pointer">قفل کل سال جاری</button>' +
      '</div>';
    host.insertBefore(box, host.firstChild);

    document.getElementById('yeRefresh').onclick = load;
    document.getElementById('yePl').onclick = function () {
      if (window.__openUnifiedReports) window.__openUnifiedReports('profit-loss');
      else alert('پنل گزارش را باز کنید');
    };
    document.getElementById('yeBs').onclick = function () {
      if (window.__openUnifiedReports) window.__openUnifiedReports('balance-sheet');
      else alert('پنل گزارش را باز کنید');
    };
    document.getElementById('yeOpen').onclick = function () {
      if (!token()) return alert('وارد شوید');
      if (!confirm('ثبت سند افتتاحیه؟')) return;
      api('/api/accounting/opening', 'POST', { confirm: true })
        .then(function (r) {
          alert('افتتاحیه: ' + ((r.voucher && (r.voucher.number || r.voucher.id)) || 'OK'));
          load();
        })
        .catch(function (e) { alert(e.message || e); });
    };
    document.getElementById('yeLock').onclick = function () {
      if (!token()) return alert('وارد شوید');
      var y = new Date().getFullYear();
      var from = y + '-01-01';
      var to = y + '-12-31';
      if (!confirm('قفل از ' + from + ' تا ' + to + '؟')) return;
      api('/api/accounting/period-locks', 'POST', { from: from, to: to, note: 'قفل سال ' + y })
        .then(function () { alert('قفل ثبت شد'); load(); })
        .catch(function (e) { alert(e.message || e); });
    };
  }

  function load() {
    ensurePanel();
    var el = document.getElementById('yeStatus');
    if (!el) return;
    if (!token()) { el.textContent = 'برای مشاهده وارد شوید'; return; }
    el.textContent = 'در حال خواندن…';
    api('/api/accounting/summary', 'GET').then(function (s) {
      var lc = (s.meta && s.meta.lastClose) || s.lastClose;
      if (!lc) {
        el.innerHTML = 'هنوز meta بستن دوره روی سرور نیست (یا قبلاً بسته شده بدون meta). ' +
          'اسناد قطعی: <b>' + (s.postedCount || 0) + '</b> | موقت: <b>' + (s.tempCount || 0) + '</b>';
        return;
      }
      el.innerHTML =
        'آخرین بستن: <b>' + (lc.resultLabel || '') + ' ' + fa(lc.absResult != null ? lc.absResult : lc.netProfit) + '</b>' +
        ' | سند: ' + (lc.voucherNumber || lc.voucherId || '—') +
        ' | زمان: ' + String(lc.at || '').replace('T', ' ').slice(0, 19) +
        '<br>درآمد ' + fa(lc.totalIncome) + ' — هزینه ' + fa(lc.totalExpense) +
        ' | قفل‌ها: ' + (s.periodLocks || 0);
    }).catch(function (e) {
      el.textContent = 'خطا: ' + (e.message || e);
    });
  }

  setInterval(ensurePanel, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
  setTimeout(load, 800);
})();
