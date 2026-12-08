/*
 * How far readers get in the guide: which notebook sheets they reach, whether they write, whether they
 * reach the form. Each step is sent once per page load, under a random visit id that is kept nowhere.
 * Nothing the reader writes is sent: "wrote" only says that something was written.
 * This file must never get in the way of the page: every failure is swallowed.
 * The form script reports its own steps through window.guideProgress.step(name).
 */
(function () {
  'use strict';

  var ENDPOINT = 'https://tlrvrenvebekdvqnmyzg.supabase.co/rest/v1/rpc/track_guide_step';
  var KEY = 'sb_publishable_SEcX-BkIX9_VzdtEg2pTug_E2cUzESt'; // public browser key, same as the form's
  // Another guide names itself on <html data-guide-page="...">; the goals guide is the default.
  var PAGE = document.documentElement.getAttribute('data-guide-page') || 'matara';
  var MAX_SOURCE_LENGTH = 40;
  var SEEN_AFTER_MS = 1000; // a sheet flown past by a jump link or a fast flick is not counted
  var READING_LINE = '0px 0px -50% 0px'; // a sheet counts once it reaches the middle of the screen

  var sent = {};
  var visit = newVisitId();
  var source = readSource();

  function newVisitId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  // Same rules as the form uses for the lead, so steps and leads group by the same source.
  function readSource() {
    var query = new URLSearchParams(location.search);
    var raw = query.get('src') || query.get('utm_source') || (query.has('fbclid') ? 'meta' : 'direct');
    return raw.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, MAX_SOURCE_LENGTH) || 'direct';
  }

  function step(name) {
    if (sent[name]) return;
    sent[name] = true;
    try {
      fetch(ENDPOINT, {
        method: 'POST',
        keepalive: true, // still goes out if the reader closes the page right after
        headers: { 'Content-Type': 'application/json', 'apikey': KEY },
        body: JSON.stringify({ p_visit: visit, p_page: PAGE, p_step: name, p_source: source })
      }).catch(function (error) {
        console.warn('guide step not recorded', { step: name, error: String(error) });
      });
    } catch (error) {
      console.warn('guide step not recorded', { step: name, error: String(error) });
    }
  }

  function watchReached(element, name) {
    var timer = null;
    var observer = new IntersectionObserver(function (entries) {
      var isIn = entries[entries.length - 1].isIntersecting;
      clearTimeout(timer);
      if (!isIn) return;
      timer = setTimeout(function () {
        step(name);
        observer.disconnect();
      }, SEEN_AFTER_MS);
    }, { rootMargin: READING_LINE });
    observer.observe(element);
  }

  function watchWriting() {
    function onWrite(event) {
      if (!event.target.closest || !event.target.closest('.sheet')) return;
      step('wrote');
      document.removeEventListener('input', onWrite, true);
      document.removeEventListener('change', onWrite, true);
    }
    document.addEventListener('input', onWrite, true);
    document.addEventListener('change', onWrite, true);
  }

  function watchFormTyping() {
    var form = document.getElementById('lead');
    if (!form) return;
    // Tapped a field but typed nothing is a different stop than never touching the form.
    form.addEventListener('focusin', function () { step('form-focus'); }, { once: true });
    form.addEventListener('input', function () { step('form-typed'); }, { once: true });
  }

  window.guideProgress = { step: step };

  try {
    step('open');
    watchWriting();
    watchFormTyping();
    if (!('IntersectionObserver' in window)) return;
    document.querySelectorAll('.sheet[data-sheet]').forEach(function (sheet) {
      watchReached(sheet, 'sheet-' + sheet.getAttribute('data-sheet'));
    });
    var formBox = document.getElementById('lead-form');
    if (formBox) watchReached(formBox, 'form');
  } catch (error) {
    console.warn('guide progress off', String(error));
  }
})();
