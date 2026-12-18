/**
 * Readable clock/dates/numbers — locks header clock so original tick cannot blink garbled digits.
 */
(function () {
  'use strict';
  if (window.__acctReadableFixV2) return;
  window.__acctReadableFixV2 = true;

  function onlyLatinDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      // mojibake UTF-8 of Persian digits as Latin1
      .replace(/\u00DB([\u00B0-\u00B9])/g, function (_, c) {
        return String(c.charCodeAt(0) - 0xB0);
      })
      .replace(/Â·/g, ' · ')
      .replace(/\u00C2\u00B7/g, ' · ');
  }

  function toFaSafe(n) {
    return onlyLatinDigits(n);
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

  function looksBroken(s) {
    if (!s) return true;
    return /\u00DB[\u00B0-\u00B9]|Ã.|Â.|[\uFFFD]/.test(s) || /[\u06F0-\u06F9]/.test(s);
  }

  function writeClock() {
    var n = new Date();
    var j = g2j(n.getFullYear(), n.getMonth() + 1, n.getDate());
    var jStr = j.jy + '/' + pad2(j.jm) + '/' + pad2(j.jd);
    var gStr = n.getFullYear() + '/' + pad2(n.getMonth() + 1) + '/' + pad2(n.getDate());
    var cStr = pad2(n.getHours()) + ':' + pad2(n.getMinutes()) + ':' + pad2(n.getSeconds());
    var elJ = document.getElementById('dtJ');
    var elG = document.getElementById('dtG');
    var elC = document.getElementById('dtC');
    if (elJ) elJ.textContent = jStr;
    if (elG) {
      elG.textContent = gStr;
      elG.style.direction = 'ltr';
      elG.style.unicodeBidi = 'isolate';
    }
    if (elC) elC.textContent = cStr;
  }

  // Lock clock: rewrite 10x/sec so original 1Hz tick cannot stay garbled
  setInterval(writeClock, 100);
  writeClock();

  // If original tick mutates nodes, immediately rewrite
  function observeClock() {
    ['dtJ', 'dtG', 'dtC'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || el.__acctClockObs) return;
      el.__acctClockObs = true;
      try {
        new MutationObserver(function () {
          if (looksBroken(el.textContent)) writeClock();
          else if (id === 'dtJ' || id === 'dtC') writeClock();
        }).observe(el, { childList: true, characterData: true, subtree: true });
      } catch (e) {}
    });
  }
  observeClock();
  setTimeout(observeClock, 500);

  function patchApi() {
    if (window.__acctAPI) {
      window.__acctAPI.toFa = toFaSafe;
      try {
        if (typeof window.__acctAPI.renderDash === 'function') window.__acctAPI.renderDash();
      } catch (e) {}
    }
    window.toFa = toFaSafe;
  }
  patchApi();
  setTimeout(patchApi, 400);
  setTimeout(patchApi, 1200);

  function fixJdateInputs() {
    document.querySelectorAll('input.jdate').forEach(function (inp) {
      if (!inp.value) return;
      var v = onlyLatinDigits(inp.value);
      // if still broken pattern, set today j
      if (looksBroken(v) || !/\d{4}\/\d{1,2}\/\d{1,2}/.test(v)) {
        var n = new Date();
        var j = g2j(n.getFullYear(), n.getMonth() + 1, n.getDate());
        v = j.jy + '/' + pad2(j.jm) + '/' + pad2(j.jd);
      }
      if (inp.value !== v) inp.value = v;
    });
  }
  setTimeout(fixJdateInputs, 800);
  setInterval(fixJdateInputs, 3000);

  function fixVisibleMojibake() {
    try {
      var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = w.nextNode())) {
        var t = node.nodeValue;
        if (!t) continue;
        if (/Â·|\u00C2\u00B7|\u00DB[\u00B0-\u00B9]/.test(t)) {
          node.nodeValue = onlyLatinDigits(t);
        }
      }
    } catch (e) {}
  }
  setTimeout(fixVisibleMojibake, 1000);
  setInterval(fixVisibleMojibake, 5000);
})();
