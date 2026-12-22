/** داشبورد KPI + بانک/صندوق — دکمه شناور همیشه可见 */
(function () {
  'use strict';
  if (window.__acctDashUiV2) return;
  window.__acctDashUiV2 = true;

  var TOKEN_KEYS = [
    'smart_suite_api_token', 'ss_token', 'suite_token',
    'auth_token', 'jwt', 'token'
  ];

  function token() {
    var i, t, stores = [];
    try { stores.push(sessionStorage); } catch (e) {}
    try { stores.push(localStorage); } catch (e) {}
    for (var s = 0; s < stores.length; s++) {
      for (i = 0; i < TOKEN_KEYS.length; i++) {
        try {
          t = stores[s].getItem(TOKEN_KEYS[i]);
          if (t && t.length > 10) return t.replace(/^Bearer\s+/i, '');
        } catch (e2) {}
      }
    }
    return '';
  }

  function faNum(n) {
    var x = Math.round(Number(String(n).replace(/,/g, '')) || 0);
    try { return x.toLocaleString('en-US'); } catch (e) {
      return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
  }

  function api(path) {
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(path, { headers: headers }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function qsDate() {
    var from = (document.getElementById('dashFrom') || {}).value;
    var to = (document.getElementById('dashTo') || {}).value;
    var q = [];
    if (from) q.push('from=' + encodeURIComponent(from));
    if (to) q.push('to=' + encodeURIComponent(to));
    return q.length ? ('?' + q.join('&')) : '';
  }

  function showPanel() {
    ensurePanel();
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
    var panel = document.getElementById('p-dashboard');
    if (panel) {
      panel.classList.add('on');
      loadDash();
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
  }

  function ensurePanel() {
    if (document.getElementById('p-dashboard')) return;
    var main = document.querySelector('main.main') || document.querySelector('main') || document.body;
    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-dashboard';
    panel.innerHTML =
      '<div class="card has-exit" style="padding:14px">' +
      '<button type="button" class="btn-form-exit" id="btnDashExit">خروج</button>' +
      '<h2>داشبورد KPI — بانک / صندوق / تنخواه</h2>' +
      '<p class="note">خلاصه حسابداری + مقایسه با ماژول بانک و صندوق</p>' +
      '<div class="filter-box" style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin-bottom:10px">' +
      '<div><label>از تاریخ</label><input type="date" id="dashFrom"></div>' +
      '<div><label>تا تاریخ</label><input type="date" id="dashTo"></div>' +
      '<button type="button" class="btn btn-p" id="btnDashRun">بروزرسانی KPI</button>' +
      '</div>' +
      '<div id="dashBox"><p class="empty">در حال آماده‌سازی…</p></div>' +
      '</div>';
    main.appendChild(panel);
    document.getElementById('btnDashExit').onclick = function () {
      panel.classList.remove('on');
      var dash = document.getElementById('p-dash');
      if (dash) dash.classList.add('on');
    };
    document.getElementById('btnDashRun').onclick = loadDash;
  }

  function ensureFab() {
    if (document.getElementById('acctDashFab')) return;
    var fab = document.createElement('button');
    fab.id = 'acctDashFab';
    fab.type = 'button';
    fab.textContent = 'KPI بانک/صندوق';
    fab.title = 'داشبورد مدیریتی';
    fab.style.cssText =
      'position:fixed;bottom:18px;left:18px;z-index:99999;' +
      'padding:12px 16px;border-radius:999px;border:none;' +
      'background:#b45309;color:#fff;font-weight:800;font-size:14px;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.35);cursor:pointer';
    fab.onclick = showPanel;
    document.body.appendChild(fab);
  }

  function ensureButtons() {
    ensureFab();
    var bar = document.getElementById('acct-engine-banner');
    if (bar && !document.getElementById('btnOpenDash')) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'btnOpenDash';
      b.textContent = 'داشبورد KPI';
      b.style.cssText = 'margin-right:6px;padding:4px 10px;cursor:pointer;font-weight:700;background:#b45309;color:#fff;border:none;border-radius:6px';
      b.onclick = showPanel;
      bar.appendChild(b);
    }
    if (!document.getElementById('btnOpenDashNav')) {
      var host = document.querySelector('header .nav') || document.querySelector('.nav') || document.querySelector('header');
      if (host) {
        var b2 = document.createElement('button');
        b2.type = 'button';
        b2.id = 'btnOpenDashNav';
        b2.textContent = 'داشبورد KPI';
        b2.style.cssText = 'margin:0 4px;padding:7px 11px;border-radius:999px;border:1px solid #334155;background:#b45309;color:#fff;font-weight:700;cursor:pointer;font-size:.72rem';
        b2.onclick = showPanel;
        host.appendChild(b2);
      }
    }
  }

  function cell(label, n, color) {
    return '<div style="padding:10px 12px;border-radius:10px;background:#0f172a;border:1px solid #334155">' +
      '<div style="font-size:18px;font-weight:700;color:' + (color || '#e2e8f0') + '">' + faNum(n) + '</div>' +
      '<div style="font-size:12px;opacity:.85">' + label + '</div></div>';
  }

  function loadDash() {
    var box = document.getElementById('dashBox');
    if (!box) return;
    if (!token()) {
      box.innerHTML = '<p class="empty">ابتدا از صفحه اصلی Suite وارد شوید تا توکن ذخیره شود.</p>';
      return;
    }
    box.innerHTML = '<p class="empty">در حال بارگذاری KPI…</p>';
    api('/api/accounting/dashboard' + qsDate()).then(function (r) {
      var a = r.accounting || {};
      var b = r.bankModule || {};
      var c = r.cashboxModule || {};
      var rec = r.reconciliation || {};

      var html = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:12px 0">' +
        cell('درآمد', a.income, '#34d399') +
        cell('هزینه', a.expense, '#f87171') +
        cell('سود/زیان', a.netProfit, (a.netProfit || 0) >= 0 ? '#38bdf8' : '#fb923c') +
        cell('نقدینگی دفتر', a.liquidity, '#a78bfa') +
        cell('بانک ماژول', b.balance, '#60a5fa') +
        cell('صندوق ماژول', c.balance, '#fbbf24') +
        cell('تنخواه دفتر ۱۱۰۳', a.petty1103, '#e879f9') +
        '</div>';

      html += '<h3 style="color:#7dd3fc;margin:12px 0 6px">حسابداری (دفتر)</h3>';
      html += '<table class="sheet" style="width:100%"><tbody>' +
        '<tr><td>اسناد</td><td>' + (a.vouchers || 0) + ' (قطعی ' + (a.posted || 0) + ' / موقت ' + (a.temp || 0) + ')</td></tr>' +
        '<tr><td>صندوق ۱۱۰۱</td><td>' + faNum(a.cash1101) + '</td></tr>' +
        '<tr><td>بانک ۱۱۰۲</td><td>' + faNum(a.bank1102) + '</td></tr>' +
        '<tr><td>تنخواه ۱۱۰۳</td><td>' + faNum(a.petty1103) + '</td></tr>' +
        '<tr><td>تراز آزمایشی</td><td>' + (a.trialBalanced ? 'متوازن' : 'نامتوازن') + '</td></tr>' +
        '</tbody></table>';

      html += '<h3 style="color:#7dd3fc;margin:14px 0 6px">اتصال بانک / صندوق (ماژول عملیاتی)</h3>';
      if (b.ok === false && c.ok === false) {
        html += '<p class="empty">فایل bank.json یا cashbox.json پیدا نشد — در data/modules چک کنید.</p>';
      }
      html += '<table class="sheet" style="width:100%"><thead><tr><th>منبع</th><th>مانده</th><th>اختلاف با دفتر</th></tr></thead><tbody>' +
        '<tr><td>بانک ماژول</td><td>' + faNum(b.balance) + (b.ok === false ? ' (ندارد)' : '') + '</td><td>' + faNum(rec.bankDiff) + '</td></tr>' +
        '<tr><td>صندوق ماژول</td><td>' + faNum(c.balance) + (c.ok === false ? ' (ندارد)' : '') + '</td><td>' + faNum(rec.cashDiff) + '</td></tr>' +
        '<tr><td>نقدینگی کل ماژول‌ها</td><td>' + faNum(rec.liquidityModules) + '</td><td>' + faNum(rec.liquidityDiff) + '</td></tr>' +
        '</tbody></table>';
      html += '<p class="note">اختلاف نزدیک صفر = همخوانی دفتر با بانک/صندوق.</p>';

      box.innerHTML = html;
    }).catch(function (e) {
      box.innerHTML = '<p class="empty">خطا API: ' + (e.message || e) +
        '<br>اگر 404 است، سرور را بعد از git pull ری‌استارت کنید.</p>';
    });
  }

  function boot() {
    ensurePanel();
    ensureButtons();
    ensureFab();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 500);
  setTimeout(boot, 1500);
  setTimeout(boot, 3000);
})();
