/** گزارش‌های دوره‌ای + فیلتر تاریخ + تطبیق بانک + چاپ/CSV */
(function () {
  'use strict';
  if (window.__acctReportsUiV2) return;
  window.__acctReportsUiV2 = true;

  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token', 'suite_token', 'auth_token', 'jwt', 'token'];
  var lastReport = null;

  function token() {
    var stores = [];
    try { stores.push(sessionStorage); } catch (e) {}
    try { stores.push(localStorage); } catch (e) {}
    for (var s = 0; s < stores.length; s++) {
      for (var i = 0; i < TOKEN_KEYS.length; i++) {
        try {
          var t = stores[s].getItem(TOKEN_KEYS[i]);
          if (t && String(t).length > 10) return String(t).replace(/^Bearer\s+/i, '');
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

  function dateQs() {
    var from = (document.getElementById('repFrom') || {}).value;
    var to = (document.getElementById('repTo') || {}).value;
    var all = document.getElementById('repAll') && document.getElementById('repAll').checked;
    var q = [];
    if (from) q.push('from=' + encodeURIComponent(from));
    if (to) q.push('to=' + encodeURIComponent(to));
    if (all) q.push('all=1');
    return q.length ? ('?' + q.join('&')) : '';
  }

  function showPanel() {
    ensurePanel();
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
    var panel = document.getElementById('p-reports-unified');
    if (panel) {
      panel.classList.add('on');
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
  }

  function ensurePanel() {
    if (document.getElementById('p-reports-unified')) return;
    var main = document.querySelector('main.main') || document.querySelector('main') || document.body;
    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-reports-unified';
    panel.innerHTML =
      '<div class="card has-exit" style="padding:14px">' +
      '<button type="button" class="btn-form-exit" id="btnRepExit">خروج</button>' +
      '<h2>گزارش‌های دوره‌ای</h2>' +
      '<p class="note">تراز آزمایشی · سود و زیان · ترازنامه · تطبیق بانک — فیلتر تاریخ + چاپ</p>' +
      '<div class="filter-box" style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin-bottom:10px">' +
      '<div><label>از</label><input type="date" id="repFrom"></div>' +
      '<div><label>تا</label><input type="date" id="repTo"></div>' +
      '<label style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="repAll"> اسناد موقت</label>' +
      '<button type="button" class="btn btn-p" id="btnRepTb">تراز آزمایشی</button>' +
      '<button type="button" class="btn btn-p" id="btnRepPl">سود و زیان</button>' +
      '<button type="button" class="btn btn-p" id="btnRepBs">ترازنامه</button>' +
      '<button type="button" class="btn btn-ok" id="btnRepRec">تطبیق بانک</button>' +
      '<button type="button" class="btn" id="btnRepPrint" style="background:#1d4ed8;color:#fff">چاپ</button>' +
      '<button type="button" class="btn" id="btnRepCsv" style="background:#0f766e;color:#fff">CSV</button>' +
      '</div>' +
      '<div id="repBox"><p class="empty">یک گزارش را انتخاب کنید</p></div>' +
      '</div>';
    main.appendChild(panel);

    document.getElementById('btnRepExit').onclick = function () {
      panel.classList.remove('on');
      var d = document.getElementById('p-dash');
      if (d) d.classList.add('on');
    };
    document.getElementById('btnRepTb').onclick = function () { loadReport('trial-balance'); };
    document.getElementById('btnRepPl').onclick = function () { loadReport('profit-loss'); };
    document.getElementById('btnRepBs').onclick = function () { loadReport('balance-sheet'); };
    document.getElementById('btnRepRec').onclick = loadReconcile;
    document.getElementById('btnRepPrint').onclick = printReport;
    document.getElementById('btnRepCsv').onclick = exportCsv;
  }

  function ensureBtn() {
    if (document.getElementById('btnOpenReportsUnified')) return;
    var host = document.querySelector('header .nav') || document.querySelector('.nav') || document.querySelector('header');
    if (host) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'btnOpenReportsUnified';
      b.textContent = 'گزارش دوره';
      b.style.cssText = 'margin:0 4px;padding:7px 11px;border-radius:999px;border:1px solid #065f46;background:#059669;color:#fff;font-weight:700;cursor:pointer;font-size:.72rem';
      b.onclick = showPanel;
      host.appendChild(b);
    }
    if (!document.getElementById('acctRepFab')) {
      var fab = document.createElement('button');
      fab.id = 'acctRepFab';
      fab.type = 'button';
      fab.textContent = 'گزارش دوره';
      fab.style.cssText = 'position:fixed;bottom:70px;right:18px;z-index:99998;padding:10px 14px;border-radius:999px;border:none;background:#059669;color:#fff;font-weight:800;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,.35)';
      fab.onclick = showPanel;
      document.body.appendChild(fab);
    }
  }

  function loadReport(kind) {
    var box = document.getElementById('repBox');
    if (!token()) { box.innerHTML = '<p class="empty">وارد شوید</p>'; return; }
    box.innerHTML = '<p class="empty">در حال بارگذاری…</p>';
    api('/api/accounting/' + kind + dateQs()).then(function (r) {
      lastReport = { kind: kind, data: r };
      if (kind === 'trial-balance') renderTb(box, r);
      else if (kind === 'profit-loss') renderPl(box, r);
      else if (kind === 'balance-sheet') renderBs(box, r);
    }).catch(function (e) {
      lastReport = null;
      box.innerHTML = '<p class="empty">خطا: ' + (e.message || e) + '</p>';
    });
  }

  function renderTb(box, r) {
    var html = '<h3>تراز آزمایشی</h3>';
    html += '<p class="note">بازه: ' + (r.from || '—') + ' تا ' + (r.to || '—') +
      ' | متوازن: ' + (r.balanced ? 'بله' : 'خیر') + '</p>';
    html += '<table class="sheet" style="width:100%"><thead><tr><th>کد</th><th>نام</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr></thead><tbody>';
    (r.rows || []).forEach(function (row) {
      html += '<tr><td>' + row.code + '</td><td>' + (row.name || '') + '</td><td>' +
        faNum(row.debit) + '</td><td>' + faNum(row.credit) + '</td><td>' + faNum(row.balance) + '</td></tr>';
    });
    html += '</tbody><tfoot><tr><td colspan="2">جمع</td><td>' + faNum(r.totalDebit) +
      '</td><td>' + faNum(r.totalCredit) + '</td><td></td></tr></tfoot></table>';
    box.innerHTML = html;
  }

  function renderPl(box, r) {
    var html = '<h3>سود و زیان</h3>';
    html += '<p class="note">بازه: ' + (r.from || '—') + ' تا ' + (r.to || '—') + '</p>';
    html += '<div style="display:flex;gap:12px;flex-wrap:wrap;margin:10px 0">' +
      '<div>درآمد: <b>' + faNum(r.totalIncome) + '</b></div>' +
      '<div>هزینه: <b>' + faNum(r.totalExpense) + '</b></div>' +
      '<div>' + (r.resultLabel || 'نتیجه') + ': <b>' + faNum(r.netProfit) + '</b></div></div>';
    html += '<h4>درآمدها</h4><table class="sheet" style="width:100%"><thead><tr><th>کد</th><th>نام</th><th>مبلغ</th></tr></thead><tbody>';
    (r.income || []).forEach(function (row) {
      html += '<tr><td>' + row.code + '</td><td>' + row.name + '</td><td>' + faNum(row.amount) + '</td></tr>';
    });
    html += '</tbody></table><h4>هزینه‌ها</h4><table class="sheet" style="width:100%"><thead><tr><th>کد</th><th>نام</th><th>مبلغ</th></tr></thead><tbody>';
    (r.expense || []).forEach(function (row) {
      html += '<tr><td>' + row.code + '</td><td>' + row.name + '</td><td>' + faNum(row.amount) + '</td></tr>';
    });
    html += '</tbody></table>';
    box.innerHTML = html;
  }

  function renderBs(box, r) {
    var html = '<h3>ترازنامه</h3>';
    function sec(title, rows, total) {
      var h = '<h4>' + title + ' — ' + faNum(total) + '</h4>';
      h += '<table class="sheet" style="width:100%"><thead><tr><th>کد</th><th>نام</th><th>مانده</th></tr></thead><tbody>';
      (rows || []).forEach(function (row) {
        h += '<tr><td>' + row.code + '</td><td>' + (row.name || '') + '</td><td>' + faNum(row.balance != null ? row.balance : row.amount) + '</td></tr>';
      });
      h += '</tbody></table>';
      return h;
    }
    html += sec('دارایی‌ها', r.assets || r.asset, r.totalAssets);
    html += sec('بدهی‌ها', r.liabilities || r.liability, r.totalLiabilities);
    html += sec('حقوق صاحبان سهام', r.equity, r.totalEquity);
    box.innerHTML = html;
  }

  function loadReconcile() {
    var box = document.getElementById('repBox');
    if (!token()) { box.innerHTML = '<p class="empty">وارد شوید</p>'; return; }
    box.innerHTML = '<p class="empty">در حال تطبیق…</p>';
    api('/api/accounting/bank-reconcile/suggest').then(function (r) {
      lastReport = { kind: 'reconcile', data: r };
      var html = '<h3>تطبیق بانک / صندوق</h3>';
      html += '<table class="sheet" style="width:100%"><tbody>' +
        '<tr><td>بانک دفتر ۱۱۰۲</td><td>' + faNum(r.ledger.bank1102) + '</td></tr>' +
        '<tr><td>بانک ماژول</td><td>' + faNum(r.modules.bank) + '</td></tr>' +
        '<tr><td>اختلاف بانک</td><td>' + faNum(r.diffs.bank) + '</td></tr>' +
        '<tr><td>صندوق دفتر ۱۱۰۱</td><td>' + faNum(r.ledger.cash1101) + '</td></tr>' +
        '<tr><td>صندوق ماژول</td><td>' + faNum(r.modules.cashbox) + '</td></tr>' +
        '<tr><td>اختلاف صندوق</td><td>' + faNum(r.diffs.cash) + '</td></tr>' +
        '</tbody></table>';
      if (r.balanced) {
        html += '<p class="note">همه‌چیز هم‌خوان است.</p>';
      } else {
        (r.suggestions || []).forEach(function (s) {
          html += '<div style="margin:12px 0;padding:10px;border:1px solid #334155;border-radius:8px">' +
            '<div>' + s.message + ' — مبلغ ' + faNum(s.amount) + '</div>' +
            '<button type="button" class="btn btn-p" data-kind="' + s.kind + '">ثبت سند تعدیل ' +
            (s.kind === 'bank' ? 'بانک' : 'صندوق') + '</button></div>';
        });
      }
      box.innerHTML = html;
      box.querySelectorAll('button[data-kind]').forEach(function (btn) {
        btn.onclick = function () {
          var kind = btn.getAttribute('data-kind');
          if (!confirm('سند تعدیل ثبت و قطعی شود؟')) return;
          api('/api/accounting/bank-reconcile/apply', {
            method: 'POST',
            body: { kind: kind, confirm: true, post: true }
          }).then(function (res) {
            alert('ثبت شد: ' + (res.voucher && res.voucher.number));
            loadReconcile();
          }).catch(function (e) { alert(e.message || e); });
        };
      });
    }).catch(function (e) {
      lastReport = null;
      box.innerHTML = '<p class="empty">خطا: ' + (e.message || e) + '</p>';
    });
  }

  function printReport() {
    var box = document.getElementById('repBox');
    if (!box || !box.innerHTML || box.innerText.indexOf('انتخاب کنید') >= 0) {
      alert('ابتدا یک گزارش بارگذاری کنید');
      return;
    }
    var title = (lastReport && lastReport.kind) ? lastReport.kind : 'report';
    var w = window.open('', '_blank', 'width=900,height=700');
    if (!w) { alert('پنجره چاپ مسدود شد');
      return;
    }
    w.document.write(
      '<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8">' +
      '<title>گزارش حسابداری - ' + title + '</title>' +
      '<style>body{font-family:Tahoma,Arial,sans-serif;padding:20px;color:#111}' +
      'table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #ccc;padding:6px 8px;text-align:right}' +
      'h3,h4{margin:12px 0 6px}.note{color:#444;font-size:13px}@media print{button{display:none}}</style></head><body>' +
      '<h2>سامانه حسابداری</h2>' +
      '<div>' + box.innerHTML + '</div>' +
      '<script>window.onload=function(){window.print();}<\/script></body></html>'
    );
    w.document.close();
  }

  function exportCsv() {
    if (!lastReport || !lastReport.data) {
      alert('ابتدا یک گزارش بارگذاری کنید');
      return;
    }
    var kind = lastReport.kind;
    var rows = [];
    var r = lastReport.data;
    if (kind === 'trial-balance') {
      rows.push(['code', 'name', 'debit', 'credit', 'balance']);
      (r.rows || []).forEach(function (x) {
        rows.push([x.code, x.name || '', x.debit, x.credit, x.balance]);
      });
    } else if (kind === 'profit-loss') {
      rows.push(['section', 'code', 'name', 'amount']);
      (r.income || []).forEach(function (x) { rows.push(['income', x.code, x.name, x.amount]); });
      (r.expense || []).forEach(function (x) { rows.push(['expense', x.code, x.name, x.amount]); });
      rows.push(['summary', '', 'net', r.netProfit]);
    } else if (kind === 'balance-sheet') {
      rows.push(['section', 'code', 'name', 'balance']);
      function add(sec, list) {
        (list || []).forEach(function (x) {
          rows.push([sec, x.code, x.name || '', x.balance != null ? x.balance : x.amount]);
        });
      }
      add('asset', r.assets || r.asset);
      add('liability', r.liabilities || r.liability);
      add('equity', r.equity);
    } else if (kind === 'reconcile') {
      rows.push(['item', 'value']);
      rows.push(['bank_ledger', r.ledger.bank1102]);
      rows.push(['bank_module', r.modules.bank]);
      rows.push(['bank_diff', r.diffs.bank]);
      rows.push(['cash_ledger', r.ledger.cash1101]);
      rows.push(['cash_module', r.modules.cashbox]);
      rows.push(['cash_diff', r.diffs.cash]);
    } else {
      alert('CSV برای این نوع آماده نیست');
      return;
    }
    var csv = rows.map(function (line) {
      return line.map(function (c) {
        var s = String(c == null ? '' : c).replace(/"/g, '""');
        return '"' + s + '"';
      }).join(',');
    }).join('\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'accounting-' + kind + '.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function boot() {
    ensurePanel();
    ensureBtn();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 600);
  setTimeout(boot, 2000);
})();
