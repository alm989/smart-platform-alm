/**
 * Readable dates/numbers + thousand separators for amounts.
 * Lightweight — no MutationObserver (avoids page freeze).
 */
(function () {
  'use strict';
  if (window.__acctReadableFixV4) return;
  window.__acctReadableFixV4 = true;

  function onlyLatinDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/\u00DB([\u00B0-\u00B9])/g, function (_, c) {
        return String(c.charCodeAt(0) - 0xB0);
      })
      .replace(/Â·/g, ' · ')
      .replace(/\u00C2\u00B7/g, ' · ');
  }

  /** Group every 3 digits: 69410000 -> 69,410,000 */
  function group3(s) {
    s = onlyLatinDigits(String(s == null ? '' : s)).replace(/,/g, '').replace(/[^\d.-]/g, '');
    if (!s || s === '-' || s === '.') return s || '0';
    var neg = s.charAt(0) === '-';
    if (neg) s = s.slice(1);
    var parts = s.split('.');
    var intPart = parts[0] || '0';
    var dec = parts.length > 1 ? '.' + parts[1].replace(/\D/g, '') : '';
    intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + intPart + dec;
  }

  function toFaSafe(n) {
    // dates / short counts: no grouping if looks like date path
    var s = onlyLatinDigits(n);
    if (/^\d{4}\/\d{1,2}\/\d{1,2}/.test(s)) return s;
    if (/^\d{1,2}:\d{2}/.test(s)) return s;
    // pure integer length >= 4 -> group
    if (/^-?\d+$/.test(s) && s.replace('-', '').length >= 4) return group3(s);
    return s;
  }

  function formatAmount(n) {
    return group3(Math.round(Number(String(n).replace(/,/g, '')) || 0));
  }

  function g2j(gy, gm, gd) {
    var g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    var gy2 = (gm > 2) ? (gy + 1) : gy;
    var days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) +
      Math.floor((gy2 + 399) / 400) + gd + g_d_m[gm - 1];
    var jy = -1595 + (33 * Math.floor(days / 12053));
    days %= 12053;
    jy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) {
      jy += Math.floor((days - 1) / 365);
      days = (days - 1) % 365;
    }
    var jm, jd;
    if (days < 186) {
      jm = 1 + Math.floor(days / 31);
      jd = 1 + (days % 31);
    } else {
      jm = 7 + Math.floor((days - 186) / 30);
      jd = 1 + ((days - 186) % 30);
    }
    return { jy: jy, jm: jm, jd: jd };
  }

  function pad2(n) {
    n = String(n);
    return n.length < 2 ? '0' + n : n;
  }

  var lastClock = '';
  function writeClock() {
    var n = new Date();
    var j = g2j(n.getFullYear(), n.getMonth() + 1, n.getDate());
    var jStr = j.jy + '/' + pad2(j.jm) + '/' + pad2(j.jd);
    var gStr = n.getFullYear() + '/' + pad2(n.getMonth() + 1) + '/' + pad2(n.getDate());
    var cStr = pad2(n.getHours()) + ':' + pad2(n.getMinutes()) + ':' + pad2(n.getSeconds());
    var key = jStr + '|' + gStr + '|' + cStr;
    if (key === lastClock) return;
    lastClock = key;
    var elJ = document.getElementById('dtJ');
    var elG = document.getElementById('dtG');
    var elC = document.getElementById('dtC');
    if (elJ && elJ.textContent !== jStr) elJ.textContent = jStr;
    if (elG && elG.textContent !== gStr) {
      elG.textContent = gStr;
      elG.style.direction = 'ltr';
      elG.style.unicodeBidi = 'isolate';
    }
    if (elC && elC.textContent !== cStr) elC.textContent = cStr;
  }

  writeClock();
  setInterval(writeClock, 1000);

  function enhanceDashMeta() {
    var el = document.getElementById('dashMeta');
    if (!el || !el.textContent) return;
    // بدهکار: 69410000 → بدهکار: 69,410,000
    el.textContent = el.textContent.replace(/(بدهکار|بستانکار)\s*:\s*([\d,]+)/g, function (_, label, num) {
      return label + ': ' + formatAmount(num);
    });
  }

  function patchApi() {
    if (window.__acctAPI) {
      window.__acctAPI.toFa = toFaSafe;
      window.__acctAPI.formatAmount = formatAmount;
      var origDash = window.__acctAPI.renderDash;
      if (typeof origDash === 'function' && !origDash.__sepWrapped) {
        var wrapped = function () {
          var r = origDash.apply(this, arguments);
          setTimeout(enhanceDashMeta, 0);
          return r;
        };
        wrapped.__sepWrapped = true;
        window.__acctAPI.renderDash = wrapped;
      }
    }
    window.toFa = toFaSafe;
    window.formatAmount = formatAmount;
  }

  function boot() {
    patchApi();
    try {
      if (window.__acctAPI && window.__acctAPI.renderDash) window.__acctAPI.renderDash();
    } catch (e) {}
    enhanceDashMeta();
  }

  patchApi();
  setTimeout(boot, 500);
  setTimeout(boot, 1500);

  function fixJdateInputs() {
    document.querySelectorAll('input.jdate').forEach(function (inp) {
      if (!inp || !inp.value) return;
      var v = onlyLatinDigits(inp.value).replace(/,/g, '');
      if (!/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(v)) {
        var n = new Date();
        var j = g2j(n.getFullYear(), n.getMonth() + 1, n.getDate());
        v = j.jy + '/' + pad2(j.jm) + '/' + pad2(j.jd);
      }
      if (inp.value !== v) inp.value = v;
    });
  }
  setTimeout(fixJdateInputs, 1000);

  // Format amount-like inputs on blur (debit/credit)
  document.addEventListener('blur', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'INPUT') return;
    var name = ((t.getAttribute('data-f') || t.name || t.className || '') + '').toLowerCase();
    if (name.indexOf('بدهکار') >= 0 || name.indexOf('بستانکار') >= 0 || name.indexOf('debit') >= 0 || name.indexOf('credit') >= 0 || name.indexOf('مبلغ') >= 0) {
      var raw = String(t.value || '').replace(/,/g, '').replace(/[^\d.-]/g, '');
      if (raw && /\d/.test(raw)) t.value = formatAmount(raw);
    }
  }, true);

  setTimeout(function () {
    try {
      var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = w.nextNode())) {
        var t = node.nodeValue;
        if (t && (/Â·|\u00C2\u00B7|\u00DB[\u00B0-\u00B9]/.test(t))) {
          node.nodeValue = onlyLatinDigits(t);
        }
      }
    } catch (e) {}
  }, 1500);
})();
