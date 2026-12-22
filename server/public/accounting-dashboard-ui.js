/** داشبورد KPI + فیلتر تاریخ گزارش‌ها */
(function () {
  'use strict';
  if (window.__acctDashUi) return;
  window.__acctDashUi = true;

  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token'];

  function token() {
    for (var i = 0; i < TOKEN_KEYS.length; i++) {
      try { var t = sessionStorage.getItem(TOKEN_KEYS[i]); if (t) return t; } catch (e) {}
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
    var fromEl = document.getElementById('dashFrom');
    var toEl = document.getElementById('dashTo');
    var from = fromEl && fromEl.value;
    var to = toEl && toEl.value;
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
      '<h2>داشبورد مدیریتی</h2>' +
      '<p class="note">خلاصه KPI حسابداری + مقایسه با ماژول بانک و صندوق</p>' +
      '<div class="filter-box" style="display:flex;flex-wrap:wrap;gap:8px;align-items:end">' +
      '<div><label>از تاریخ</label><input type="date" id="dashFrom"></div>' +
      '<div><label>تا تاریخ</label><input type="date" id="dashTo"></div>' +
      '<button type="button" class="btn btn-p" id="btnDashRun">بروزرسانی</button>' +
      '</div>' +
      '<div id="dashBox"><p class="empty">بروزرسانی را بزنید</p></div>' +
      '</div>';
    main.appendChild(panel);
    document.getElementById('btnDashExit').onclick = function () {
      panel.classList.remove('on');
      var dash = document.getElementById('p-dash');
      if (dash) dash.classList.add('on');
    };
    document.getElementById('btnDashRun').onclick = loadDash;
  }

  function ensureButtons() {
    var bar = document.getElementById('acct-engine-banner');
    if (bar && !document.getElementById('btnOpenDash')) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'btnOpenDash';
      b.textContent = 'داشبورد';
      b.style.cssText = 'margin-right:6px;padding:4px 10px;cursor:pointer;font-weight:700';
      b.onclick = showPanel;
      bar.appendChild(b);
    }
    if (!document.getElementById('btnOpenDashNav')) {
      var host = document.querySelector('header .nav') || document.querySelector('.nav') || document.querySelector('header');
      if (host) {
        var b2 = document.createElement('button');
        b2.type = 'button';
        b2.id = 'btnOpenDashNav';
        b2.textContent = 'داشبورد';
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
    if (!token()) { box.innerHTML = '<p class="empty">وارد شوید</p>'; return; }
    box.innerHTML = '<p class="empty">در حال بارگذاری…</p>';
    api('/api/accounting/dashboard' + qsDate()).then(function (r) {
      var a = r.accounting || {};
      var b = r.bankModule || {};
      var c = r.cashboxModule || {};
      var rec = r.reconciliation || {};
      var html = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:12px 0">' +
        cell('درآمد', a.income, '#34d399') +
        cell('هزینه', a.expense, '#f87171') +
        cell('سود/زیان', a.netProfit, (a.netProfit || 0) >= 0 ? '#38bdf8' : '#fb923c') +
        cell('نقدینگی حسابداری', a.liquidity, '#a78bfa') +
        cell('بانک (ماژول)', b.balance, '#60a5fa') +
        cell('صندوق (ماژول)', c.balance, '#fbbf24') +
        '</div>';

      html += '<h3 style="color:#7dd3fc;margin:12px 0 6px">حسابداری</h3>';
      html += '<table class="sheet" style="width:100%"><tbody>' +
        '<tr><td>اسناد</td><td>' + (a.vouchers || 0) + ' (قطعی ' + (a.posted || 0) + ' / موقت ' + (a.temp || 0) + ')</td></tr>' +
        '<tr><td>حساب‌ها</td><td>' + (a.accounts || 0) + '</td></tr>' +
        '<tr><td>صندوق ۱۱۰۱</td><td>' + faNum(a.cash1101) + '</td></tr>' +
        '<tr><td>بانک ۱۱۰۲</td><td>' + faNum(a.bank1102) + '</td></tr>' +
        '<tr><td>تنخواه ۱۱۰۳</td><td>' + faNum(a.petty1103) + '</td></tr>' +
        '<tr><td>تراز آزمایشی</td><td>' + (a.trialBalanced ? 'متوازن' : 'نامتوازن') + '</td></tr>' +
        '</tbody></table>';

      html += '<h3 style="color:#7dd3fc;margin:14px 0 6px">مقایسه با ماژول بانک / صندوق</h3>';
      html += '<table class="sheet" style="width:100%"><thead><tr><th>منبع</th><th>مانده</th><th>اختلاف با دفتر</th></tr></thead><tbody>' +
        '<tr><td>بانک ماژول (recv-pay)</td><td>' + faNum(b.balance) + '</td><td>' + faNum(rec.bankDiff) + '</td></tr>' +
        '<tr><td>صندوق ماژول</td><td>' + faNum(c.balance) + '</td><td>' + faNum(rec.cashDiff) + '</td></tr>' +
        '<tr><td>نقدینگی کل (ماژول‌ها)</td><td>' + faNum(rec.liquidityModules) + '</td><td>' + faNum(rec.liquidityDiff) + '</td></tr>' +
        '</tbody></table>';
      html += '<p class="note">اختلاف صفر یعنی دفتر حسابداری با ماژول عملیاتی هم‌خوان است.</p>';

      box.innerHTML = html;
    }).catch(function (e) {
      box.innerHTML = '<p class="empty">خطا: ' + (e.message || e) + '</p>';
    });
  }

  // Patch cash-flow panel date inputs if present
  function enhanceCashflowDates() {
    var filter = document.querySelector('#p-cashflow .filter-box');
    if (!filter || filter.querySelector('#cfFrom')) return;
    var wrap = document.createElement('span');
    wrap.innerHTML = '<label style="margin:0 4px">از</label><input type="date" id="cfFrom">' +
      '<label style="margin:0 4px">تا</label><input type="date" id="cfTo">';
    filter.insertBefore(wrap, filter.firstChild);
    var btn = document.getElementById('btnCfRun');
    if (btn) {
      var old = btn.onclick;
      btn.onclick = function () {
        // monkey-patch load by setting global query used if cashflow ui supports it
        window.__cfFrom = (document.getElementById('cfFrom') || {}).value;
        window.__cfTo = (document.getElementById('cfTo') || {}).value;
        if (typeof old === 'function') old();
        else btn.click();
      };
    }
  }

  function boot() {
    ensurePanel();
    ensureButtons();
    setTimeout(enhanceCashflowDates, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 800);
  setTimeout(boot, 2000);
})();
