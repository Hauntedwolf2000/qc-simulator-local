/* sim.js: plays a project like a user and streams a screenshot of every step.
   - Ulipsu digital projects (window.DP + window.Coach): the scripted journey through every screen to the certificate.
   - Any other site: an explorer that clicks every control once, fills forms with synthetic data, opens and closes dialogs. */
var path = require('path'), core = require('./core');
var wait = core.wait;

async function isUlipsu(pg) { return pg.evaluate(function () { return !!(window.DP && window.Coach && document.getElementById('b-main')); }).catch(function () { return false; }); }

/* generic layout audit for any page at any size */
var LAYOUT = function (minFont) {
  var o = [], W = document.documentElement.clientWidth, H = innerHeight, d = document.documentElement;
  function vis(e) { var cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; var r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; }
  function bx(e, r) { r = r || e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }
  function nm(e) { return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : ''); }
  if (d.scrollWidth > W + 1) { var wide = [].slice.call(document.body.querySelectorAll('*')).filter(function (e) { if (!vis(e)) return false; var r = e.getBoundingClientRect(); return r.right > W + 1 && getComputedStyle(e).position !== 'fixed' && r.top < H && r.bottom > 0; }).slice(-1)[0]; /* an overflowing element that is on screen, so the screenshot can show it */ o.push({ k: 'hscroll', m: 'page scrolls sideways (' + d.scrollWidth + ' > ' + W + ')' + (wide ? ', widest: ' + nm(wide) : ''), b: wide ? (function () { var r0 = wide.getBoundingClientRect(), x0 = Math.max(0, r0.left); return { x: Math.round(Math.min(x0, W - 40)), y: Math.round(Math.max(0, r0.top)), w: Math.round(Math.max(40, Math.min(r0.right, W) - Math.min(x0, W - 40))), h: Math.round(Math.min(r0.height, H)) }; })() : { x: W - 40, y: 0, w: 40, h: H } }); /* box the part that pushes past the right edge */ }
  var VA = W * H; function overlayOf(e) { for (var p = e; p && p !== document.body; p = p.parentElement) { var cs2 = getComputedStyle(p); if ((cs2.position === 'fixed' || cs2.position === 'absolute') && +cs2.zIndex > 0) { var rr = p.getBoundingClientRect(); if (rr.width * rr.height > 0.4 * VA) return p; } } return null; }
  function covered(e, r) { var x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x > W || y > H) return false; var t = document.elementFromPoint(x, y); if (!t || e.contains(t) || t.contains(e)) return false; return !!overlayOf(t) && !overlayOf(e); } /* under a full-screen overlay (dialog, start gate): not a layout overlap */
  function moving(e) { for (var p = e; p && p !== document.body; p = p.parentElement) { if (p.getAnimations && p.getAnimations().some(function (a) { return a.playState === 'running'; })) return true; } return false; }
  function clippedOut(e, r) { for (var p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { var c3 = getComputedStyle(p); if (c3.overflow !== 'visible' || c3.overflowX !== 'visible') { var pr = p.getBoundingClientRect(); if (r.right <= pr.left + 1 || r.left >= pr.right - 1 || r.bottom <= pr.top + 1 || r.top >= pr.bottom - 1) return true; } } return false; } /* hidden by a clipping parent: the user never sees it */
  var all = document.body ? document.body.querySelectorAll('*') : [], ints = [];
  for (var i = 0; i < all.length && i < 6000; i++) { var e = all[i]; if (!vis(e) || e.closest('svg')) continue; var r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    var own = ''; for (var c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) own += c.nodeValue; own = own.trim(); if (own && covered(e, r)) own = ''; /* text hidden under a full-screen overlay (rotate message, dialog) is not on show */
    if (own) { var f = parseFloat(cs.fontSize); if (f < minFont - 0.01) o.push({ k: 'small', m: 'text ' + f + 'px: "' + own.slice(0, 30) + '"', b: bx(e, r) });
      if ((cs.overflow !== 'visible' || cs.textOverflow === 'ellipsis') && (e.scrollWidth > e.clientWidth + 3 || e.scrollHeight > e.clientHeight + 3) && !/^(TEXTAREA|SELECT|INPUT)$/.test(e.tagName)) o.push({ k: 'clip', m: 'text clipped in ' + nm(e) + ': "' + own.slice(0, 30) + '"', b: bx(e, r) }); }
    if (r.left < -2 && cs.position !== 'fixed' && r.right > 0 && !moving(e) && !clippedOut(e, r)) o.push({ k: 'offleft', m: nm(e) + ' cut off at the left edge', b: bx(e, r) });
    if (e.tagName === 'IMG') { if (e.complete && !e.naturalWidth) o.push({ k: 'img', m: 'broken image ' + (e.getAttribute('src') || '').split('/').pop(), b: bx(e, r) }); else if (e.naturalWidth && cs.objectFit === 'fill') { var a = e.naturalWidth / e.naturalHeight, b = r.width / r.height; if (Math.abs(a / b - 1) > 0.05) o.push({ k: 'distort', m: 'image stretched ' + (e.getAttribute('src') || '').split('/').pop() + ' (' + a.toFixed(2) + ' vs ' + b.toFixed(2) + ')', b: bx(e, r) }); } }
    if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(e.tagName) || e.getAttribute('role') === 'button') { if (!covered(e, r)) ints.push({ e: e, r: r }); } }
  for (var a1 = 0; a1 < ints.length; a1++) for (var b1 = a1 + 1; b1 < ints.length; b1++) { var A = ints[a1], B = ints[b1]; if (A.e.contains(B.e) || B.e.contains(A.e)) continue; var x = Math.min(A.r.right, B.r.right) - Math.max(A.r.left, B.r.left), y = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top); if (x > 4 && y > 4 && x * y > 0.15 * Math.min(A.r.width * A.r.height, B.r.width * B.r.height)) o.push({ k: 'overlap', m: 'controls overlap: ' + (A.e.textContent || nm(A.e)).trim().slice(0, 18) + ' / ' + (B.e.textContent || nm(B.e)).trim().slice(0, 18), b: { x: Math.round(Math.max(A.r.left, B.r.left)), y: Math.round(Math.max(A.r.top, B.r.top)), w: Math.round(x), h: Math.round(y) } }); }
  var smallQ = ints.filter(function (q) { return (q.r.width < 24 || q.r.height < 24) && q.e.tagName !== 'A' || (q.e.tagName === 'A' && q.r.height < 16); }), small = smallQ.map(function (q) { return nm(q.e) + ' ' + Math.round(q.r.width) + 'x' + Math.round(q.r.height); });
  if (small.length) o.push({ k: 'target', m: small.length + ' tap targets under 24px: ' + small.slice(0, 4).join(', '), b: bx(smallQ[0].e, smallQ[0].r) });
  var seen = {}; return o.filter(function (q) { if (seen[q.m]) return false; seen[q.m] = 1; return true; }).slice(0, 25);
};

/* shows on the live screen what is about to happen: a red box and a label on the target */
async function mark(pg, R, sel, label) { if (R && R.action) R.action(label); try { await pg.evaluate(function (a) { var e = typeof a.sel === 'string' ? document.querySelector(a.sel) : null; var old = document.getElementById('__qchl'); if (old) old.remove(); if (!e) return; var r = e.getBoundingClientRect(), d = document.createElement('div'); d.id = '__qchl'; d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;left:' + (r.left - 4) + 'px;top:' + (r.top - 4) + 'px;width:' + (r.width + 8) + 'px;height:' + (r.height + 8) + 'px;border:4px solid #E53935;border-radius:8px;box-shadow:0 0 0 4px rgba(229,57,53,.25);transition:none'; var t = document.createElement('span'); t.textContent = a.label; t.style.cssText = 'position:absolute;left:-4px;' + (r.top > 40 ? 'top:-34px' : 'bottom:-34px') + ';background:#E53935;color:#fff;font:700 15px/1.2 Segoe UI,Arial;padding:5px 9px;border-radius:6px;white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis'; d.appendChild(t); document.documentElement.appendChild(d); setTimeout(function () { if (d.parentNode) d.remove(); }, 700); }, { sel: sel, label: label }); await wait(260); } catch (e) {} }
async function unmark(pg) { try { await pg.evaluate(function () { var o = document.getElementById('__qchl'); if (o) o.remove(); }); } catch (e) {} }
async function shot(pg, R, dir, caption, stage) { await unmark(pg); var n = String(R.frames.length + 1).padStart(3, '0'), f = path.join(dir, n + '.jpg'); try { await pg.screenshot({ path: f, type: 'jpeg', quality: 60 }); R.frame(path.basename(f), caption, stage); } catch (e) {} return f; }

/* ---------- Ulipsu journey ---------- */
async function skipCoach(pg) { for (var i = 0; i < 80; i++) { var a = await pg.evaluate(function () { return window.Coach && window.Coach.active(); }).catch(function () { return false; }); if (!a) return; await pg.evaluate(function () { window.Coach.skip(); }); await wait(50); } }
var USTATE = function () { var m = document.getElementById('b-main'); return { t: m.textContent.trim(), dis: m.disabled, hid: m.hidden, pl: (document.getElementById('plabel') || {}).textContent || '', layer: !document.getElementById('layer').hidden, cert: /Page \d+ of/.test((document.getElementById('tries') || {}).textContent || '') }; };
async function playUlipsu(pg, R, o) {
  o = o || {}; var screens = [], last = '', k = 0;
  for (var g = 0; g < 160; g++) {
    await skipCoach(pg); await pg.evaluate(function (vi) { var p = document.querySelectorAll('.pick')[vi]; if (p && !document.querySelector('.pick.sel')) p.click(); }, o.variant || 0); await wait(120);
    var s = await pg.evaluate(USTATE); if (s.layer) { await pg.evaluate(function () { var b = document.querySelector('#layer [data-close]'); if (b) b.click(); }); continue; }
    var sig = s.pl + '|' + s.t; if (sig !== last) { last = sig; var lay = o.layout ? await pg.evaluate(o.layout) : []; screens.push({ label: s.pl, button: s.t, problems: lay }); if (o.dir) await shot(pg, R, o.dir, (o.tag || 'Journey') + ': ' + s.pl, o.stage || 2); if (o.onScreen) await o.onScreen(s, lay); }
    if (o.stopLabel && o.stopLabel.test(s.pl)) return { screens: screens, tasks: k, end: 'stopped at ' + s.pl };
    if (s.t === 'Submit') { if (!o.submit) return { screens: screens, tasks: k, end: 'review' }; await pg.click('#b-main'); await wait(300); var yes = await pg.$('#yes'); if (yes) await yes.click(); await pg.waitForFunction(function () { return /Page \d+ of/.test(document.getElementById('tries').textContent); }, null, { timeout: 15000 }).catch(function () {}); await wait(400); continue; }
    if (s.cert) { var lay2 = o.layout ? await pg.evaluate(o.layout) : []; screens.push({ label: 'Certificate ' + (await pg.evaluate(function () { return document.getElementById('tries').textContent; })), button: s.t, problems: lay2 }); if (o.dir) await shot(pg, R, o.dir, (o.tag || 'Journey') + ': certificate', o.stage || 2); if (/Next page/.test(s.t)) { await pg.click('#b-main'); await wait(400); continue; } return { screens: screens, tasks: k, end: 'certificate' }; }
    if (o.stopAfter != null && k >= o.stopAfter && s.t === 'Check') return { screens: screens, tasks: k, end: 'stopped' };
    if (s.t === 'Check') { if (R && R.action) R.action('Task ' + (k + 1) + ': building the answer on "' + s.pl + '"'); var d = await pg.evaluate(function (k) { var it = window.DP.C().items[k]; return it ? it.id : null; }, k); if (!d) return { screens: screens, tasks: k, end: 'extra check' };
      var wrong = o.wrong ? o.wrong(k) : 0; await pg.evaluate(function (w) { window.__AUDIT = { wrong: w }; }, wrong);
      for (var a = 0; a < 6; a++) { if (await pg.evaluate(function (id) { return window.DP.done(id); }, d)) break; await pg.evaluate(function () { window.DP.solve && window.DP.solve(); }); await wait(150); if (await pg.evaluate(function () { return document.getElementById('b-main').disabled; })) { await wait(1800); await pg.evaluate(function () { window.DP.solve(); }); await wait(200); } await mark(pg, R, '#b-main', wrong ? 'Check (a deliberately wrong try)' : 'Check'); await pg.click('#b-main'); await wait(wrong ? 1900 : 500); }
      k++; continue; }
    if (s.dis || s.hid) { await wait(250); if (g > 150) return { screens: screens, tasks: k, end: 'stuck on ' + s.pl }; continue; }
    await mark(pg, R, '#b-main', s.t + ' (' + s.pl + ')'); await pg.click('#b-main'); await wait(260);
  }
  return { screens: screens, tasks: k, end: 'did not finish' };
}

/* ---------- generic explorer ---------- */
var CANDS = function () {
  function vis(e) { var cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0 || e.disabled) return false; var r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0; }
  [].forEach.call(document.querySelectorAll('[data-qcsim]'), function (e) { e.removeAttribute('data-qcsim'); }); /* markers from an earlier screen must not point at hidden controls */
  var els = [].slice.call(document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=menuitem], input[type=checkbox], input[type=radio], summary, select, [onclick], [tabindex]:not([tabindex="-1"])')).filter(vis);
  return els.map(function (e, i) { e.setAttribute('data-qcsim', i); var r = e.getBoundingClientRect(); return { i: i, tag: e.tagName.toLowerCase(), sig: e.tagName + '|' + (e.id || '') + '|' + (e.getAttribute('aria-label') || e.textContent || e.value || '').trim().slice(0, 40) + '|' + (e.getAttribute('href') || '') + '|' + [].map.call(e.attributes, function (a) { return /^data-(?!qcsim)/.test(a.name) ? a.name + '=' + a.value : ''; }).join(''), href: e.getAttribute('href') || '', target: e.getAttribute('target') || '', text: (e.getAttribute('aria-label') || e.textContent || e.value || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40), danger: /delete|remove|reset|clear all|erase|logout|sign out|restart/i.test(e.textContent || '') }; });
};
var FILL = function () { var n = 0; [].slice.call(document.querySelectorAll('input, textarea, select')).forEach(function (e) { if (e.disabled || e.readOnly || e.offsetParent === null) return; var t = (e.type || '').toLowerCase(); if (/hidden|submit|button|file|image|reset/.test(t)) return;
  if (e.tagName === 'SELECT') { if (e.options.length > 1) { e.selectedIndex = 1; n++; } } else if (t === 'checkbox' || t === 'radio') { if (!e.checked) { e.click(); n++; } } else { e.value = t === 'email' ? 'test.user@example.com' : t === 'number' || t === 'range' ? String(Math.min(+e.max || 5, Math.max(+e.min || 1, 5))) : t === 'date' ? '2026-01-15' : t === 'tel' ? '9876543210' : t === 'url' ? 'https://example.com' : t === 'color' ? '#336699' : t === 'time' ? '10:30' : 'Sample text'; n++; }
  e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }); return n; };
async function explore(pg, R, o) {
  var done = {}, steps = [], base = o.base, maxSteps = o.max || 40, startUrl = pg.url();
  for (var s = 0; s < maxSteps; s++) {
    var c = await pg.evaluate(CANDS).catch(function () { return []; }), next = c.filter(function (q) { return !done[q.sig] && !(o.safe && q.danger); })[0];
    if (!next) break; done[next.sig] = 1;
    if (next.tag === 'a') { if (/^(https?:)?\/\//.test(next.href) && next.href.indexOf(base) !== 0 || /^(mailto|tel|javascript):/i.test(next.href)) { steps.push({ action: 'skip external link', target: next.text }); continue; } }
    var filled = await pg.evaluate(FILL).catch(function () { return 0; }); if (filled && R.action) R.action('Filled ' + filled + ' form field(s) with test data');
    await mark(pg, R, '[data-qcsim="' + next.i + '"]', 'Click: ' + next.text);
    var before = pg.url(), err0 = (pg.qcErrors || []).length;
    try { var popup = null; pg.context().once('page', function (p) { popup = p; }); await pg.click('[data-qcsim="' + next.i + '"]', { timeout: 3000 }); await wait(450); if (popup) { await popup.close().catch(function () {}); }
      var dlg = await pg.evaluate(function () { var d = document.querySelector('dialog[open], [role=dialog]:not([hidden]), [aria-modal=true]'); return d && d.offsetParent !== null ? true : false; });
      var step = { action: 'click', target: next.text, filled: filled, url: pg.url(), newErrors: (pg.qcErrors || []).length - err0, dialog: dlg };
      if (dlg) { await pg.keyboard.press('Escape'); await wait(250); step.escCloses = await pg.evaluate(function () { var d = document.querySelector('dialog[open], [role=dialog]:not([hidden]), [aria-modal=true]'); return !(d && d.offsetParent !== null); }); }
      steps.push(step); if (o.dir) await shot(pg, R, o.dir, 'Explore: ' + next.text, 2);
      if (pg.url() !== before) { var st = await pg.evaluate(function () { return { title: document.title, len: (document.body && document.body.innerText || '').length }; }).catch(function () { return { len: 0 }; }); step.navigated = true; step.blank = st.len < 5; if (pg.url().indexOf(base) === 0) { await pg.goBack().catch(function () {}); await wait(300); } else { await pg.goto(startUrl); await wait(300); } }
    } catch (e) { steps.push({ action: 'click failed', target: next.text, error: e.message.split('\n')[0] }); }
  }
  return steps;
}
/* ---------- map every navigation path: breadth-first over page states, up to a depth; each state is reached again by replaying its route ---------- */
var SIG = function () { var t = (document.body && document.body.innerText || '').replace(/\s+/g, ' ').trim(); var c = [].slice.call(document.querySelectorAll('button, a[href], [role=button], [role=tab], input, select, textarea, dialog[open], [role=dialog]')).filter(function (e) { var r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; }).map(function (e) { return e.tagName + (e.id || '') + (e.textContent || '').trim().slice(0, 20); }).join('|');
  var h = 0, str = location.pathname + location.hash + '#' + c + '#' + t.slice(0, 400); for (var i = 0; i < str.length; i++) { h = (h * 31 + str.charCodeAt(i)) | 0; } return { sig: String(h), title: document.title, text: t.slice(0, 80), url: location.href }; };
async function mapPaths(pg, R, o) {
  var start = o.start, maxStates = o.maxStates || 30, maxDepth = o.maxDepth || 4, budget = Date.now() + (o.ms || 240000), states = {}, edges = [], queue = [[]], actions = 0, errs = [];
  async function goto(route) { await pg.goto(start, { waitUntil: 'load' }).catch(function () {}); try { await pg.evaluate(function () { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} }); await pg.goto(start, { waitUntil: 'load' }); } catch (e) {} await wait(350);
    for (var i = 0; i < route.length; i++) { var c = await pg.evaluate(CANDS).catch(function () { return []; }), hit = c.filter(function (q) { return q.sig === route[i].sig; })[0]; if (!hit) return false; await pg.evaluate(FILL).catch(function () {}); try { await pg.click('[data-qcsim="' + hit.i + '"]', { timeout: 2500 }); } catch (e) { return false; } await wait(400); if (pg.url().indexOf(o.base) !== 0) return false; } return true; }
  var first = await pg.evaluate(SIG).catch(function () { return { sig: 'start' }; }); states[first.sig] = { depth: 0, route: [], title: first.text || first.title, url: first.url, out: 0 }; queue = [[]];
  while (queue.length && Object.keys(states).length < maxStates && Date.now() < budget) {
    var route = queue.shift(); if (route.length >= maxDepth) continue; if (!(await goto(route))) continue;
    var here = await pg.evaluate(SIG).catch(function () { return null; }); if (!here) continue; var cands = (await pg.evaluate(CANDS).catch(function () { return []; })).filter(function (q) { return !(o.safe && q.danger) && !(q.tag === 'a' && (/^(mailto|tel|javascript):/i.test(q.href) || /^(https?:)?\/\//.test(q.href) && q.href.indexOf(o.base) !== 0)) && q.target !== '_blank'; });
    if (states[here.sig]) states[here.sig].out = cands.length;
    for (var ci = 0; ci < cands.length && Object.keys(states).length < maxStates && Date.now() < budget; ci++) { var cd = cands[ci]; if (ci > 0 && !(await goto(route))) break; actions++;
      var e0 = (pg.qcErrors || []).length; if (R && R.action) R.action('Map: ' + (route.length ? route.map(function (r) { return r.text; }).join(' > ') + ' > ' : '') + cd.text);
      var c2 = await pg.evaluate(CANDS).catch(function () { return []; }), hit = c2.filter(function (q) { return q.sig === cd.sig; })[0]; if (!hit) continue;
      await pg.evaluate(FILL).catch(function () {}); var ok = true; try { await mark(pg, R, '[data-qcsim="' + hit.i + '"]', 'Click: ' + cd.text); await pg.click('[data-qcsim="' + hit.i + '"]', { timeout: 2500 }); } catch (e) { ok = false; } await wait(450);
      var after = await pg.evaluate(SIG).catch(function () { return { sig: 'error', text: '' }; }), newErr = (pg.qcErrors || []).slice(e0), blank = !(after.text || '').length, left = pg.url().indexOf(o.base) !== 0;
      var nr = route.concat([{ sig: cd.sig, text: cd.text }]); edges.push({ from: here.sig, to: after.sig, via: cd.text, route: nr.map(function (r) { return r.text; }).join(' > '), errors: newErr, blank: blank, failed: !ok, left: left });
      if (newErr.length || blank || !ok) errs.push(edges[edges.length - 1]);
      if (!states[after.sig] && !left) { states[after.sig] = { depth: nr.length, route: nr, title: after.text || after.title, url: after.url, out: 0 }; if (o.dir) await shot(pg, R, o.dir, 'Map state ' + Object.keys(states).length + ': ' + nr.map(function (r) { return r.text; }).join(' > '), 2); queue.push(nr); } } }
  var list = Object.keys(states).map(function (k) { return Object.assign({ sig: k }, states[k]); });
  return { states: list, edges: edges, actions: actions, problems: errs, deadEnds: list.filter(function (x) { return x.out === 0 && x.depth > 0; }), deepest: Math.max.apply(null, list.map(function (x) { return x.depth; })), timedOut: Date.now() >= budget, full: !queue.length };
}
module.exports = { mapPaths: mapPaths, mark: mark, unmark: unmark, isUlipsu: isUlipsu, playUlipsu: playUlipsu, skipCoach: skipCoach, explore: explore, LAYOUT: LAYOUT, shot: shot, USTATE: USTATE };
