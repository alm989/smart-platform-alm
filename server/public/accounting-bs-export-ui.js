/** ترازنامه + دانلود CSV */
(function () {
  'use strict';
  if (window.__acctBsExportUi) return;
  window.__acctBsExportUi = true;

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

  function downloadCsv(path, filename) {
    if (!token()) return alert('ابتدا وارد شوید');
    var headers = {};
    headers.Authorization = 'Bearer ' + token();
    fetch(path, { headers: headers }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    }).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename || 'export.csv';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 500);
    }).catch(function (e) { alert('دانلود ناموفق: ' + (e.message || e)); });
  }

  function ensurePanel() {
    if (document.getElementById('p-rep-bs')) return;
    var main = document.querySelector('main.main');
    if (!main) return;

    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-rep-bs';
    panel.innerHTML =
      '<div class="card has-exit">' +
      '<button type="button" class="btn-form-exit" data-panel="p-dash">خروج</button>' +
      '<h2>ترازنامه</h2>' +
      '<div class="filter-box">' +
      '<label style="display:inline-flex;align-items:center;gap:6px;margin:6px 0">' +
      '<input type="checkbox" id="bsIncludeTemp"> لحاظ اسناد موقت</label> ' +
      '<button type="button" class="btn btn-p" id="btnBsRun">بروزرسانی</button> ' +
      '<button type="button" class="btn btn-g" id="btnBsCsv">خروجی CSV ترازنامه</button> ' +
      '<button type="button" class="btn btn-g" id="btnTbCsv">CSV تراز آزمایشی</button> ' +
      '<button type="button" class="btn btn-g" id="btnPlCsv">CSV سود و زیان</button>' +
      '<p class="note">فایل CSV با BOM برای باز شدن صحیح در Excel</p>' +
      '</div>' +
      '<div id="bsBox"><p class="empty">برای مشاهده بروزرسانی را بزنید</p></div>' +
      '</div>';
    main.appendChild(panel);

    var side = document.querySelector('.side');
    if (side && !document.getElementById('nav-bs')) {
      var blocks = side.querySelectorAll('.block');
      for (var i = 0; i < blocks.length; i++) {
        var hd = blocks[i].querySelector('.hd');
        if (hd && /گزارش/.test(hd.textContent || '')) {
          var sub = blocks[i].querySelector('.sub');
          if (sub) {
            var b = document.createElement('button');
            b.type = 'button';
            b.id = 'nav-bs';
            b.setAttribute('data-panel', 'p-rep-bs');
            b.textContent = 'ترازنامه';
            sub.appendChild(b);
          }
          break;
        }
      }
    }

    document.querySelectorAll('.nav-item .dd').forEach(function (dd) {
      if (/تراز|روزنامه|سود/.test(dd.textContent || '') && !dd.querySelector('[data-panel="p-rep-bs"]')) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-panel', 'p-rep-bs');
        btn.textContent = 'ترازنامه / خروجی';
        dd.appendChild(btn);
      }
    });

    document.getElementById('btnBsRun').onclick = loadBs;
    document.getElementById('btnBsCsv').onclick = function () {
      var all = document.getElementById('bsIncludeTemp') && document.getElementById('bsIncludeTemp').checked;
      downloadCsv('/api/accounting/export/balance-sheet.csv' + (all ? '?all=1' : ''), 'balance-sheet.csv');
    };
    document.getElementById('btnTbCsv').onclick = function () {
      var all = document.getElementById('bsIncludeTemp') && document.getElementById('bsIncludeTemp').checked;
      downloadCsv('/api/accounting/export/trial-balance.csv' + (all ? '?all=1' : ''), 'trial-balance.csv');
    };
    document.getElementById('btnPlCsv').onclick = function () {
      var all = document.getElementById('bsIncludeTemp') && document.getElementById('bsIncludeTemp').checked;
      downloadCsv('/api/accounting/export/profit-loss.csv' + (all ? '?all=1' : ''), 'profit-loss.csv');
    };

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute('data-panel') === 'p-rep-bs') {
        document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
        panel.classList.add('on');
        loadBs();
      }
    });
  }

  function sectionTable(title, rows, total) {
    var html = '<h3 style="margin:12px 0 6px;color:#7dd3fc">' + title + '</h3>';
    html += '<table class="sheet"><thead><tr><th>کد</th><th>نام</th><th>مبلغ</th></tr></thead><tbody>';
    (rows || []).forEach(function (row) {
      html += '<tr><td>' + row.code + '</td><td>' + (row.name || '') + '</td><td>' + faNum(row.amount) + '</td></tr>';
    });
    html += '</tbody><tfoot><tr><td colspan="2">جمع</td><td>' + faNum(total) + '</td></tr></tfoot></table>';
    return html;
  }

  function loadBs() {
    var box = document.getElementById('bsBox');
    if (!box) return;
    if (!token()) {
      box.innerHTML = '<p class="empty">برای مشاهده وارد شوید</p>';
      return;
    }
    var all = document.getElementById('bsIncludeTemp') && document.getElementById('bsIncludeTemp').checked;
    box.innerHTML = '<p class="empty">در حال بارگذاری…</p>';
    api('/api/accounting/balance-sheet' + (all ? '?all=1' : '')).then(function (r) {
      var html = '<p class="note">منبع: ' + (all ? 'همه اسناد' : 'اسناد قطعی') +
        ' · تراز: <b>' + (r.balanced ? 'متوازن' : 'نامتوازن (' + faNum(r.difference) + ')') + '</b></p>';
      html += sectionTable('دارایی‌ها', r.assets, r.totalAssets);
      html += sectionTable('بدهی‌ها', r.liabilities, r.totalLiabilities);
      html += sectionTable('حقوق صاحبان سهام', r.equity, r.totalEquity);
      html += '<div style="margin-top:14px;padding:12px;border-radius:10px;background:#0f172a;border:1px solid #334155">' +
        'جمع دارایی: <b>' + faNum(r.totalAssets) + '</b> · ' +
        'جمع بدهی + حقوق: <b>' + faNum(r.totalLiabilitiesAndEquity) + '</b></div>';
      box.innerHTML = html;
    }).catch(function (e) {
      box.innerHTML = '<p class="empty">خطا: ' + (e.message || e) + '</p>';
    });
  }

  function boot() { ensurePanel(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 900);
})();
