/**
 * Fix unreadable dates/numbers in classic accounting UI.
 * Cause: corrupted FA digit chars (shown as Û°) and mojibake middot (Â·).
 * Strategy: correct Unicode Persian digits + optional Latin mode.
 */
(function () {
  'use strict';
  if (window.__acctReadableFix) return;
  window.__acctReadableFix = true;

  // Prefer Latin digits for maximum readability across all fonts/OS
  // Set localStorage smart_acct_fa_digits = '1' to force Persian digits
  var USE_FA = false;
  try {
    USE_FA = localStorage.getItem('smart_acct_fa_digits') === '1';
  } catch (e) {}

  var FA = [
    '\u06F0', '\u06F1', '\u06F2', '\u06F3', '\u06F4',
    '\u06F5', '\u06F6', '\u06F7', '\u06F8', '\u06F9'
  ];

  function toFaSafe(n) {
    var s = String(n == null ? '' : n);
    // strip already-broken mojibake digit sequences like Û°
    s = s.replace(/\u00DB\u00B0/g, '0')
      .replace(/\u00DB\u00B1/g, '1')
      .replace(/\u00DB\u00B2/g, '2')
      .replace(/\u00DB\u00B3/g, '3')
      .replace(/\u00DB\u00B4/g, '4')
      .replace(/\u00DB\u00B5/g, '5')
      .replace(/\u00DB\u00B6/g, '6')
      .replace(/\u00DB\u00B7/g, '7')
      .replace(/\u00DB\u00B8/g, '8')
      .replace(/\u00DB\u00B9/g, '9');
    // also repair if string already has real Persian digits mixed
    if (!USE_FA) {
      return s.replace(/[\u06F0-\u06F9]/g, function (d) {
        return String(d.charCodeAt(0) - 0x06F0);
      }).replace(/[\u0660-\u0669]/g, function (d) {
        return String(d.charCodeAt(0) - 0x0660);
      });
    }
    return s.replace(/\d/g, function (d) { return FA[+d]; });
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

  function tickClockSafe() {
    var n = new Date();
    var j = g2j(n.getFullYear(), n.getMonth() + 1, n.getDate());
    var jStr = toFaSafe(j.jy) + '/' + toFaSafe(pad2(j.jm)) + '/' + toFaSafe(pad2(j.jd));
    var gStr = n.getFullYear() + '/' + pad2(n.getMonth() + 1) + '/' + pad2(n.getDate());
    var cStr = toFaSafe(pad2(n.getHours())) + ':' + toFaSafe(pad2(n.getMinutes())) + ':' + toFaSafe(pad2(n.getSeconds()));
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

  function patchApiToFa() {
    if (window.__acctAPI && typeof window.__acctAPI.toFa === 'function') {
      window.__acctAPI.toFa = toFaSafe;
    }
    // also patch global used by later scripts
    window.toFa = toFaSafe;
  }

  function cleanTextNodes() {
    // fix common mojibake separator in visible text
    try {
      var walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walk.nextNode())) {
        if (node.nodeValue && (node.nodeValue.indexOf('\u00C2\u00B7') >= 0 || node.nodeValue.indexOf('Â·') >= 0 || /\u00DB[\u00B0-\u00B9]/.test(node.nodeValue))) {
          node.nodeValue = node.nodeValue
            .replace(/Â·/g, ' · ')
            .replace(/\u00C2\u00B7/g, ' · ');
          node.nodeValue = toFaSafe(node.nodeValue);
        }
      }
    } catch (e) {}
  }

  function reRenderDash() {
    try {
      if (window.__acctAPI && typeof window.__acctAPI.renderDash === 'function') {
        window.__acctAPI.renderDash();
      }
    } catch (e) {}
  }

  function installToggle() {
    if (document.getElementById('acct-digit-toggle')) return;
    var bar = document.getElementById('acct-engine-banner');
    if (!bar) return;
    var btn = document.createElement('button');
    btn.id = 'acct-digit-toggle';
    btn.type = 'button';
    btn.style.cssText = 'margin-right:6px;padding:4px 10px;cursor:pointer';
    btn.textContent = USE_FA ? 'ارقام: فارسی' : 'ارقام: لاتین';
    btn.onclick = function () {
      try {
        localStorage.setItem('smart_acct_fa_digits', USE_FA ? '0' : '1');
      } catch (e) {}
      location.reload();
    };
    bar.appendChild(btn);
  }

  function boot() {
    patchApiToFa();
    tickClockSafe();
    setInterval(tickClockSafe, 1000);
    setTimeout(function () {
      patchApiToFa();
      reRenderDash();
      cleanTextNodes();
      installToggle();
    }, 600);
    setTimeout(function () {
      patchApiToFa();
      reRenderDash();
      cleanTextNodes();
      installToggle();
    }, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
