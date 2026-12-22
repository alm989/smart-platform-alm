/** جریان وجوه نقد + چاپ + فیلتر تاریخ */
(function () {
  'use strict';
  if (window.__acctCashflowUiV2) return;
  window.__acctCashflowUiV2 = true;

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

  function queryString() {
    var q = [];
    var all = document.getElementById('cfIncludeTemp') && document.getElementById('cfIncludeTemp').checked;
    if (all) q.push('all=1');
    var from = (document.getElementById('cfFrom') || {}).value;
    var to = (document.getElementById('cfTo') || {}).value;
    if (from) q.push('from=' + encodeURIComponent(from));
    if (to) q.push('to=' + encodeURIComponent(to));
    return q.length ? ('?' + q.join('&')) : '';
  }

  function downloadCsv() {
    if (!token()) return alert('وارد شوید');
    var headers = { Authorization: 'Bearer ' + token() };
    fetch('/api/accounting/export/cash-flow.csv' + queryString(), { headers: headers }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    }).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'cash-flow.csv';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    }).catch(function (e) { alert(e.message || e); });
  }

  function ensurePrintCss() {
    if (document.getElementById('acct-print-css')) return;
    var st = document.createElement('style');
    st.id = 'acct-print-css';
    st.textContent =
      '@media print {' +
      ' body * { visibility: hidden !important; }' +
      ' #p-cashflow, #p-cashflow * { visibility: visible !important; }' +
      ' #p-cashflow { position: absolute; left: 0; top: 0; width: 100%; background: #fff; color: #000; }' +
      ' .btn, .btn-form-exit, #acct-engine-banner, header, .side, .nav { display: none !important; }' +
      ' table { border-collapse: collapse; width: 100%; }' +
      ' th, td { border: 1px solid #333; padding: 4px 6px; font-size: 12px; }' +
      '}';
    document.head.appendChild(st);
  }

  function showPanel() {
    ensurePanel();
    ensurePrintCss();
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
    var panel = document.getElementById('p-cashflow');
    if (panel) {
      panel.classList.add('on');
      loadCf();
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
  }

  function ensurePanel() {
    if (document.getElementById('p-cashflow')) return;
    var main = document.querySelector('main.main') || document.querySelector('main') || document.body;

    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-cashflow';
    panel.innerHTML =
      '<div class="card has-exit" style="padding:14px">' +
      '<button type="button" class="btn-form-exit" id="btnCfExit">خروج</button>' +
      '<h2>جریان وجوه نقد</h2>' +
      '<p class="note">بر اساس گردش حساب‌های صندوق (۱۱۰۱)، بانک (۱۱۰۲) و تنخواه (۱۱۰۳)</p>' +
      '<div class="filter-box">' +
      '<label style="margin:0 4px">از</label><input type="date" id="cfFrom">' +
      '<label style="margin:0 4px">تا</label><input type="date" id="cfTo">' +
      '<label style="display:inline-flex;align-items:center;gap:6px;margin:6px 8px">' +
      '<input type="checkbox" id="cfIncludeTemp"> اسناد موقت</label> ' +
      '<button type="button" class="btn btn-p" id="btnCfRun">بروزرسانی</button> ' +
      '<button type="button" class="btn btn-g" id="btnCfCsv">خروجی CSV</button> ' +
      '<button type="button" class="btn btn-ok" id="btnCfPrint">چاپ</button>' +
      '</div>' +
      '<div id="cfBox"><p class="empty">بروزرسانی را بزنید</p></div>' +
      '</div>';
    main.appendChild(panel);

    document.getElementById('btnCfExit').onclick = function () {
      panel.classList.remove('on');
      var dash = document.getElementById('p-dash');
      if (dash) dash.classList.add('on');
    };
    document.getElementById('btnCfRun').onclick = loadCf;
    document.getElementById('btnCfCsv').onclick = downloadCsv;
    document.getElementById('btnCfPrint').onclick = function () {
      ensurePrintCss();
      window.print();
    };
  }

  function ensureButtons() {
    var bar = document.getElementById('acct-engine-banner');
    if (bar && !document.getElementById('btnOpenCashflow')) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'btnOpenCashflow';
      b.textContent = 'جریان نقد';
      b.style.cssText = 'margin-right:6px;padding:4px 10px;cursor:pointer;font-weight:700';
      b.onclick = showPanel;
      bar.appendChild(b);
    }
    if (!document.getElementById('btnOpenCashflowNav')) {
      var host = document.querySelector('header .nav') || document.querySelector('.nav') || document.querySelector('header');
      if (host) {
        var b2 = document.createElement('button');
        b2.type = 'button';
        b2.id = 'btnOpenCashflowNav';
        b2.textContent = 'جریان نقد';
        b2.style.cssText = 'margin:0 4px;padding:7px 11px;border-radius:999px;border:1px solid #334155;background:#0369a1;color:#fff;font-weight:700;cursor:pointer;font-size:.72rem';
        b2.onclick = showPanel;
        host.appendChild(b2);
      }
    }
  }

  function rowsTable(title, items) {
    var html = '<h3 style="margin:14px 0 6px;color:#7dd3fc">' + title + '</h3>';
    if (!items || !items.length) {
      html += '<p class="empty">موردی نیست</p>';
      return html;
    }
    html += '<table class="sheet" style="width:100%"><thead><tr><th>سند</th><th>تاریخ</th><th>طرف حساب</th><th>شرح</th><th>مبلغ</th></tr></thead><tbody>';
    items.forEach(function (m) {
      html += '<tr><td>' + (m.number || '') + '</td><td>' + (m.dateFa || '') + '</td><td>' +
        (m.counterCode || '') + ' ' + (m.counterName || '') + '</td><td>' +
        (m.description || '') + '</td><td>' + faNum(m.amount) + '</td></tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function loadCf() {
    var box = document.getElementById('cfBox');
    if (!box) return;
    if (!token()) {
      box.innerHTML = '<p class="empty">وارد شوید</p>';
      return;
    }
    box.innerHTML = '<p class="empty">در حال بارگذاری…</p>';
    api('/api/accounting/cash-flow' + queryString()).then(function (r) {
      var html = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:14px">' +
        cell('موجودی اول', r.openingCash, '#94a3b8') +
        cell('ورودی', r.totalInflow, '#34d399') +
        cell('خروجی', r.totalOutflow, '#f87171') +
        cell('تغییر خالص', r.netChange, r.netChange >= 0 ? '#38bdf8' : '#fb923c') +
        cell('موجودی پایان', r.closingCash, '#a78bfa') +
        '</div>';

      if (r.from || r.to) {
        html += '<p class="note">بازه: ' + (r.from || '…') + ' تا ' + (r.to || '…') + '</p>';
      }

      html += '<h3 style="margin:8px 0;color:#7dd3fc">موجودی حساب‌های نقدی</h3>';
      html += '<table class="sheet" style="width:100%;margin-bottom:12px"><thead><tr><th>کد</th><th>نام</th><th>مانده</th></tr></thead><tbody>';
      (r.cashBalances || []).forEach(function (c) {
        html += '<tr><td>' + c.code + '</td><td>' + (c.name || '') + '</td><td>' + faNum(c.balance) + '</td></tr>';
      });
      html += '</tbody></table>';

      var op = r.sections && r.sections.operating;
      if (op) {
        html += rowsTable('عملیاتی — ورودی', op.inflow);
        html += rowsTable('عملیاتی — خروجی', op.outflow);
        html += '<p class="note">خالص عملیاتی: <b>' + faNum(op.net) + '</b></p>';
      }
      if (r.sections && r.sections.investing) {
        html += rowsTable('سرمایه‌گذاری', r.sections.investing.items);
        html += '<p class="note">خالص سرمایه‌گذاری: <b>' + faNum(r.sections.investing.net) + '</b></p>';
      }
      if (r.sections && r.sections.financing) {
        html += rowsTable('تأمین مالی', r.sections.financing.items);
        html += '<p class="note">خالص تأمین مالی: <b>' + faNum(r.sections.financing.net) + '</b></p>';
      }

      box.innerHTML = html;
    }).catch(function (e) {
      box.innerHTML = '<p class="empty">خطا: ' + (e.message || e) + '</p>';
    });
  }

  function cell(label, n, color) {
    return '<div style="padding:10px 12px;border-radius:10px;background:#0f172a;border:1px solid #334155">' +
      '<div style="font-size:18px;font-weight:700;color:' + (color || '#e2e8f0') + '">' + faNum(n) + '</div>' +
      '<div style="font-size:12px;opacity:.85">' + label + '</div></div>';
  }

  function boot() {
    ensurePanel();
    ensureButtons();
    ensurePrintCss();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 700);
  setTimeout(boot, 2000);
})();
