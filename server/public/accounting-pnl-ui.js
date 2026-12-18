/** UI: صورت سود و زیان + بستن دوره */
(function () {
  'use strict';
  if (window.__acctPnlUi) return;
  window.__acctPnlUi = true;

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

  function ensurePanel() {
    if (document.getElementById('p-rep-pl')) return;
    var main = document.querySelector('main.main');
    if (!main) return;

    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-rep-pl';
    panel.innerHTML =
      '<div class="card has-exit">' +
      '<button type="button" class="btn-form-exit" data-panel="p-dash">خروج</button>' +
      '<h2>صورت سود و زیان</h2>' +
      '<div class="filter-box">' +
      '<label style="display:inline-flex;align-items:center;gap:6px;margin:6px 0">' +
      '<input type="checkbox" id="plIncludeTemp"> لحاظ اسناد موقت</label> ' +
      '<button type="button" class="btn btn-p" id="btnPlRun">بروزرسانی</button> ' +
      '<button type="button" class="btn btn-ok" id="btnClosePeriod">بستن دوره (قطعی)</button>' +
      '<p class="note">بستن دوره: درآمد و هزینه صفر می‌شوند و خالص به حساب ۳۲۰۱ (سود انباشته) منتقل می‌شود. فقط مدیر.</p>' +
      '</div>' +
      '<div id="plBox"><p class="empty">برای مشاهده بروزرسانی را بزنید</p></div>' +
      '</div>';
    main.appendChild(panel);

    // side menu under reports if possible
    var side = document.querySelector('.side');
    if (side && !document.getElementById('nav-pl')) {
      var blocks = side.querySelectorAll('.block');
      for (var i = 0; i < blocks.length; i++) {
        var hd = blocks[i].querySelector('.hd');
        if (hd && /گزارش/.test(hd.textContent || '')) {
          var sub = blocks[i].querySelector('.sub');
          if (sub) {
            var b = document.createElement('button');
            b.type = 'button';
            b.id = 'nav-pl';
            b.setAttribute('data-panel', 'p-rep-pl');
            b.textContent = 'سود و زیان';
            sub.appendChild(b);
          }
          break;
        }
      }
    }

    // top nav dropdown reports
    document.querySelectorAll('.nav-item .dd').forEach(function (dd) {
      if (/تراز|روزنامه|دفتر/.test(dd.textContent || '') && !dd.querySelector('[data-panel="p-rep-pl"]')) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-panel', 'p-rep-pl');
        btn.textContent = 'سود و زیان';
        dd.appendChild(btn);
      }
    });

    document.getElementById('btnPlRun').onclick = function () { loadPl(); };
    document.getElementById('btnClosePeriod').onclick = function () { closePeriod(); };

    // panel navigation for dynamically added buttons
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      if (t.getAttribute('data-panel') === 'p-rep-pl') {
        document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
        panel.classList.add('on');
        loadPl();
      }
    });
  }

  function loadPl() {
    var box = document.getElementById('plBox');
    if (!box) return;
    if (!token()) {
      box.innerHTML = '<p class="empty">برای مشاهده وارد شوید</p>';
      return;
    }
    var all = document.getElementById('plIncludeTemp') && document.getElementById('plIncludeTemp').checked;
    box.innerHTML = '<p class="empty">در حال بارگذاری…</p>';
    api('/api/accounting/profit-loss' + (all ? '?all=1' : '')).then(function (r) {
      var html = '<p class="note">منبع: اسناد ' + (all ? 'همه' : 'قطعی') +
        ' · نتیجه: <b>' + (r.resultLabel || '') + ' ' + faNum(r.absResult || 0) + '</b></p>';

      html += '<h3 style="margin:12px 0 6px;color:#7dd3fc">درآمدها</h3>';
      html += '<table class="sheet"><thead><tr><th>کد</th><th>نام</th><th>مبلغ</th></tr></thead><tbody>';
      (r.income || []).forEach(function (row) {
        html += '<tr><td>' + row.code + '</td><td>' + (row.name || '') + '</td><td>' + faNum(row.amount) + '</td></tr>';
      });
      html += '</tbody><tfoot><tr><td colspan="2">جمع درآمد</td><td>' + faNum(r.totalIncome) + '</td></tr></tfoot></table>';

      html += '<h3 style="margin:12px 0 6px;color:#7dd3fc">هزینه‌ها</h3>';
      html += '<table class="sheet"><thead><tr><th>کد</th><th>نام</th><th>مبلغ</th></tr></thead><tbody>';
      (r.expense || []).forEach(function (row) {
        html += '<tr><td>' + row.code + '</td><td>' + (row.name || '') + '</td><td>' + faNum(row.amount) + '</td></tr>';
      });
      html += '</tbody><tfoot><tr><td colspan="2">جمع هزینه</td><td>' + faNum(r.totalExpense) + '</td></tr></tfoot></table>';

      html += '<div style="margin-top:14px;padding:12px;border-radius:10px;background:' +
        ((r.netProfit >= 0) ? '#064e3b' : '#7f1d1d') + ';color:#fff;font-weight:700">' +
        (r.resultLabel || '') + ' خالص: ' + faNum(r.absResult || 0) + '</div>';

      box.innerHTML = html;
    }).catch(function (e) {
      box.innerHTML = '<p class="empty">خطا: ' + (e.message || e) + '</p>';
    });
  }

  function closePeriod() {
    if (!token()) return alert('ابتدا وارد شوید');
    if (!confirm('بستن دوره انجام شود؟\nدرآمد و هزینه صفر و خالص به سود انباشته (3201) منتقل می‌شود.')) return;
    api('/api/accounting/close-period', {
      method: 'POST',
      body: { confirm: true, description: 'سند بستن دوره مالی' }
    }).then(function (r) {
      alert('بستن دوره انجام شد. سند: ' + ((r.voucher && r.voucher.number) || '') +
        '\n' + (r.profitLoss && r.profitLoss.resultLabel) + ': ' + faNum(r.profitLoss && r.profitLoss.absResult));
      loadPl();
    }).catch(function (e) {
      alert('خطا: ' + (e.message || e));
    });
  }

  function boot() {
    ensurePanel();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 800);
})();
