/** گزارش دوره‌ای + چاپ پایدار از داده (نه کپی DOM) */
(function () {
  'use strict';
  if (window.__acctReportsUiV4) return;
  window.__acctReportsUiV4 = true;

  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token', 'suite_token', 'auth_token', 'jwt', 'token'];
  var lastReport = null;
  var companyMeta = { name: 'سامانه حسابداری کامل', subtitle: 'گزارش مالی' };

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

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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

  function showPanel(optKind) {
    ensurePanel();
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
    var panel = document.getElementById('p-reports-unified');
    if (panel) {
      panel.classList.add('on');
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
      if (optKind === 'trial-balance' || optKind === 'profit-loss' || optKind === 'balance-sheet') loadReport(optKind);
      else if (optKind === 'reconcile') loadReconcile();
    }
  }
  window.__openUnifiedReports = showPanel;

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
      '<p class="note">تراز آزمایشی · سود و زیان · ترازنامه · تطبیق بانک</p>' +
      '<div class="filter-box" style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin-bottom:10px">' +
      '<div><label>از</label><input type="date" id="repFrom"></div>' +
      '<div><label>تا</label><input type="date" id="repTo"></div>' +
      '<label style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="repAll"> اسناد موقت</label>' +
      '<button type="button" class="btn btn-p" id="btnRepTb">تراز آزمایشی</button>' +
      '<button type="button" class="btn btn-p" id="btnRepPl">سود و زیان</button>' +
      '<button type="button" class="btn btn-p" id="btnRepBs">ترازنامه</button>' +
      '<button type="button" class="btn btn-ok" id="btnRepRec">تطبیق بانک</button>' +
      '<button type="button" class="btn" id="btnRepPrint" style="background:#1d4ed8;color:#fff">چاپ / PDF</button>' +
      '<button type="button" class="btn" id="btnRepCsv" style="background:#0f766e;color:#fff">CSV</button>' +
      '</div>' +
      '<div id="repBox" style="color:#e2e8f0;min-height:120px"><p class="empty">یک گزارش را انتخاب کنید</p></div>' +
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

  function wireSidebar() {
    var nodes = document.querySelectorAll('button, a, .nav-item, [data-panel], li, div');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.__repWired) continue;
      var t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t === 'گزارش و دفاتر' || t.indexOf('گزارش و دفاتر') === 0) {
        el.__repWired = true;
        el.addEventListener('click', function () { setTimeout(function () { showPanel(); }, 50); }, true);
      }
    }
  }

  function ensureBtn() {
    if (!document.getElementById('btnOpenReportsUnified')) {
      var host = document.querySelector('header .nav') || document.querySelector('.nav') || document.querySelector('header');
      if (host) {
        var b = document.createElement('button');
        b.type = 'button'; b.id = 'btnOpenReportsUnified'; b.textContent = 'گزارش دوره';
        b.style.cssText = 'margin:0 4px;padding:7px 11px;border-radius:999px;border:1px solid #065f46;background:#059669;color:#fff;font-weight:700;cursor:pointer;font-size:.72rem';
        b.onclick = function () { showPanel(); };
        host.appendChild(b);
      }
    }
    if (!document.getElementById('acctRepFab')) {
      var fab = document.createElement('button');
      fab.id = 'acctRepFab'; fab.type = 'button'; fab.textContent = 'گزارش دوره';
      fab.style.cssText = 'position:fixed;bottom:70px;right:18px;z-index:99998;padding:10px 14px;border-radius:999px;border:none;background:#059669;color:#fff;font-weight:800;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,.35)';
      fab.onclick = function () { showPanel(); };
      document.body.appendChild(fab);
    }
  }

  function loadCompanyMeta() {
    try {
      var h = document.querySelector('header b, .brand b');
      if (h && h.textContent) companyMeta.name = h.textContent.trim().slice(0, 80);
    } catch (e) {}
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
      box.innerHTML = '<p class="empty">خطا: ' + esc(e.message || e) + '</p>';
    });
  }

  function renderTb(box, r) {
    box.innerHTML = buildTbHtml(r);
  }
  function renderPl(box, r) {
    box.innerHTML = buildPlHtml(r);
  }
  function renderBs(box, r) {
    box.innerHTML = buildBsHtml(r);
  }

  function buildTbHtml(r) {
    r = r || {};
    var rows = r.rows || r.items || r.accounts || [];
    var html = '<h3 style="color:#0f172a">تراز آزمایشی</h3>';
    html += '<p style="color:#334155">بازه: ' + esc(r.from || '—') + ' تا ' + esc(r.to || '—') +
      ' | متوازن: ' + (r.balanced ? 'بله' : 'خیر') + ' | ردیف: ' + rows.length + '</p>';
    html += '<table style="width:100%;border-collapse:collapse"><thead><tr>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">کد</th>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">نام</th>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">بدهکار</th>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">بستانکار</th>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">مانده</th></tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr><td colspan="5" style="border:1px solid #94a3b8;padding:8px;text-align:center">ردیفی نیست</td></tr>';
    }
    rows.forEach(function (row) {
      html += '<tr><td style="border:1px solid #cbd5e1;padding:6px">' + esc(row.code) +
        '</td><td style="border:1px solid #cbd5e1;padding:6px">' + esc(row.name || '') +
        '</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(row.debit) +
        '</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(row.credit) +
        '</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(row.balance) + '</td></tr>';
    });
    html += '</tbody><tfoot><tr><td colspan="2" style="border:1px solid #94a3b8;padding:6px;font-weight:700">جمع</td>' +
      '<td style="border:1px solid #94a3b8;padding:6px;font-weight:700">' + faNum(r.totalDebit) + '</td>' +
      '<td style="border:1px solid #94a3b8;padding:6px;font-weight:700">' + faNum(r.totalCredit) + '</td>' +
      '<td style="border:1px solid #94a3b8;padding:6px"></td></tr></tfoot></table>';
    return html;
  }

  function buildPlHtml(r) {
    r = r || {};
    var html = '<h3 style="color:#0f172a">سود و زیان</h3>';
    html += '<p style="color:#334155">بازه: ' + esc(r.from || '—') + ' تا ' + esc(r.to || '—') + '</p>';
    html += '<p>درآمد: <b>' + faNum(r.totalIncome) + '</b> | هزینه: <b>' + faNum(r.totalExpense) +
      '</b> | نتیجه: <b>' + faNum(r.netProfit) + '</b></p>';
    html += '<h4>درآمدها</h4><table style="width:100%;border-collapse:collapse"><thead><tr>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">کد</th>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">نام</th>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">مبلغ</th></tr></thead><tbody>';
    (r.income || []).forEach(function (row) {
      html += '<tr><td style="border:1px solid #cbd5e1;padding:6px">' + esc(row.code) +
        '</td><td style="border:1px solid #cbd5e1;padding:6px">' + esc(row.name) +
        '</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(row.amount) + '</td></tr>';
    });
    html += '</tbody></table><h4>هزینه‌ها</h4><table style="width:100%;border-collapse:collapse"><thead><tr>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">کد</th>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">نام</th>' +
      '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">مبلغ</th></tr></thead><tbody>';
    (r.expense || []).forEach(function (row) {
      html += '<tr><td style="border:1px solid #cbd5e1;padding:6px">' + esc(row.code) +
        '</td><td style="border:1px solid #cbd5e1;padding:6px">' + esc(row.name) +
        '</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(row.amount) + '</td></tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function buildBsHtml(r) {
    r = r || {};
    function sec(title, list, total) {
      var h = '<h4>' + esc(title) + ' — ' + faNum(total) + '</h4>';
      h += '<table style="width:100%;border-collapse:collapse"><thead><tr>' +
        '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">کد</th>' +
        '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">نام</th>' +
        '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">مانده</th></tr></thead><tbody>';
      (list || []).forEach(function (row) {
        h += '<tr><td style="border:1px solid #cbd5e1;padding:6px">' + esc(row.code) +
          '</td><td style="border:1px solid #cbd5e1;padding:6px">' + esc(row.name || '') +
          '</td><td style="border:1px solid #cbd5e1;padding:6px">' +
          faNum(row.balance != null ? row.balance : row.amount) + '</td></tr>';
      });
      h += '</tbody></table>';
      return h;
    }
    return '<h3 style="color:#0f172a">ترازنامه</h3>' +
      sec('دارایی‌ها', r.assets || r.asset, r.totalAssets) +
      sec('بدهی‌ها', r.liabilities || r.liability, r.totalLiabilities) +
      sec('حقوق صاحبان سهام', r.equity, r.totalEquity);
  }

  function buildReconcileHtml(r) {
    r = r || {};
    var L = r.ledger || {};
    var M = r.modules || {};
    var D = r.diffs || {};
    return '<h3 style="color:#0f172a">تطبیق بانک / صندوق</h3>' +
      '<table style="width:100%;border-collapse:collapse">' +
      '<tr><td style="border:1px solid #cbd5e1;padding:6px">بانک دفتر</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(L.bank1102) + '</td></tr>' +
      '<tr><td style="border:1px solid #cbd5e1;padding:6px">بانک ماژول</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(M.bank) + '</td></tr>' +
      '<tr><td style="border:1px solid #cbd5e1;padding:6px">اختلاف بانک</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(D.bank) + '</td></tr>' +
      '<tr><td style="border:1px solid #cbd5e1;padding:6px">صندوق دفتر</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(L.cash1101) + '</td></tr>' +
      '<tr><td style="border:1px solid #cbd5e1;padding:6px">صندوق ماژول</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(M.cashbox) + '</td></tr>' +
      '<tr><td style="border:1px solid #cbd5e1;padding:6px">اختلاف صندوق</td><td style="border:1px solid #cbd5e1;padding:6px">' + faNum(D.cash) + '</td></tr>' +
      '</table>';
  }

  function loadReconcile() {
    var box = document.getElementById('repBox');
    if (!token()) { box.innerHTML = '<p class="empty">وارد شوید</p>'; return; }
    box.innerHTML = '<p class="empty">در حال تطبیق…</p>';
    api('/api/accounting/bank-reconcile/suggest').then(function (r) {
      lastReport = { kind: 'reconcile', data: r };
      var html = buildReconcileHtml(r);
      if (!r.balanced) {
        (r.suggestions || []).forEach(function (s) {
          html += '<div style="margin:12px 0;padding:10px;border:1px solid #64748b">' +
            esc(s.message) + ' — ' + faNum(s.amount) +
            ' <button type="button" class="btn btn-p" data-kind="' + esc(s.kind) + '">ثبت تعدیل</button></div>';
        });
      } else {
        html += '<p>همه‌چیز هم‌خوان است.</p>';
      }
      box.innerHTML = html;
      box.querySelectorAll('button[data-kind]').forEach(function (btn) {
        btn.onclick = function () {
          var kind = btn.getAttribute('data-kind');
          if (!confirm('ثبت سند تعدیل؟')) return;
          api('/api/accounting/bank-reconcile/apply', {
            method: 'POST', body: { kind: kind, confirm: true, post: true }
          }).then(function (res) {
            alert('ثبت شد: ' + ((res.voucher && res.voucher.number) || ''));
            loadReconcile();
          }).catch(function (e) { alert(e.message || e); });
        };
      });
    }).catch(function (e) {
      lastReport = null;
      box.innerHTML = '<p class="empty">خطا: ' + esc(e.message || e) + '</p>';
    });
  }

  function printReport() {
    if (!lastReport || !lastReport.data) {
      alert('ابتدا تراز آزمایشی (یا گزارش دیگر) را بارگذاری کنید');
      return;
    }
    var kind = lastReport.kind;
    var r = lastReport.data;
    var bodyHtml = '';
    if (kind === 'trial-balance') bodyHtml = buildTbHtml(r);
    else if (kind === 'profit-loss') bodyHtml = buildPlHtml(r);
    else if (kind === 'balance-sheet') bodyHtml = buildBsHtml(r);
    else if (kind === 'reconcile') bodyHtml = buildReconcileHtml(r);
    else {
      alert('این نوع گزارش برای چاپ پشتیبانی نمی‌شود');
      return;
    }

    var titleMap = {
      'trial-balance': 'تراز آزمایشی',
      'profit-loss': 'سود و زیان',
      'balance-sheet': 'ترازنامه',
      'reconcile': 'تطبیق بانک و صندوق'
    };
    var titleFa = titleMap[kind] || 'گزارش';
    var from = (document.getElementById('repFrom') || {}).value || (r.from || '—');
    var to = (document.getElementById('repTo') || {}).value || (r.to || '—');
    var printedAt = new Date().toLocaleString('fa-IR');

    var html =
      '<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8">' +
      '<title>' + esc(titleFa) + '</title>' +
      '<style>' +
      'html,body{background:#fff!important;color:#111!important;font-family:Tahoma,Arial,sans-serif;padding:20px;margin:0}' +
      'table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #94a3b8;padding:6px 8px;text-align:right;color:#111}' +
      'th{background:#e2e8f0}h3,h4{color:#0f172a;margin:12px 0 6px}' +
      '.head{border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between}' +
      '.foot{margin-top:24px;border-top:1px dashed #94a3b8;padding-top:8px;font-size:11px;color:#475569}' +
      '@media print{body{padding:8px}}' +
      '</style></head><body>' +
      '<div class="head"><div><strong style="font-size:18px">' + esc(companyMeta.name) + '</strong><div>' +
      esc(titleFa) + '</div></div><div style="text-align:left;font-size:12px">بازه: ' +
      esc(from) + ' تا ' + esc(to) + '<br>چاپ: ' + esc(printedAt) + '</div></div>' +
      bodyHtml +
      '<div class="foot">سامانه یکپارچه هوشمند مالی و اداری</div>' +
      '<script>window.onload=function(){setTimeout(function(){window.focus();window.print();},400);};<\/script>' +
      '</body></html>';

    var w = window.open('', '_blank');
    if (!w) {
      alert('پنجره چاپ مسدود است — پاپ‌آپ را برای 127.0.0.1 مجاز کنید');
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  function exportCsv() {
    if (!lastReport || !lastReport.data) {
      alert('ابتدا یک گزارش بارگذاری کنید');
      return;
    }
    var kind = lastReport.kind;
    var r = lastReport.data;
    var rows = [];
    if (kind === 'trial-balance') {
      rows.push(['code', 'name', 'debit', 'credit', 'balance']);
      (r.rows || r.items || []).forEach(function (x) {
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
    } else {
      alert('CSV آماده نیست');
      return;
    }
    var csv = rows.map(function (line) {
      return line.map(function (c) {
        return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'accounting-' + kind + '.csv';
    a.click();
  }

  function boot() {
    ensurePanel();
    ensureBtn();
    wireSidebar();
    loadCompanyMeta();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 500);
  setTimeout(boot, 2000);
})();
