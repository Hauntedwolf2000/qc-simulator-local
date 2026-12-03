/* pwsuite.js: the Playwright feature suite. Uses what Playwright offers beyond the four stages:
   - other browser engines: WebKit (Safari) and Firefox, when they are installed and start on this PC
   - real device profiles (touch, mobile user agent, pixel ratio): Android phones, iPhone, iPad, portrait and landscape
   - emulation: dark mode, high contrast (forced colours), print layout + PDF, other languages and time zones
   - clock control: jump the page's time past midnight and two hours of idle
   - downloads, every internal link checked with the API request client
   - accessibility tree snapshot (compared with the last run)
   - the main journey recorded with trace (open in Trace Viewer), video and a HAR network log
   - a generated Playwright Test suite for the project, run with Playwright Test across browsers and devices (HTML report kept) */
var fs = require('fs'), path = require('path'), pw = require('playwright-core'), core = require('./core'), sim = require('./sim'), s2 = require('./stage2'), T = require('./pwtests');
var wait = core.wait;

var SEED = function () { var a = 0x2F6B3C1D; function r() { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; } Math.random = r; };
var DEVICES = [{ name: 'Pixel 7', engine: 'chromium' }, { name: 'Galaxy S24', engine: 'chromium' }, { name: 'iPhone 15', engine: 'webkit' }, { name: 'iPhone 15 landscape', engine: 'webkit' }, { name: 'iPad (gen 7)', engine: 'webkit' }, { name: 'iPad Pro 11 landscape', engine: 'webkit' }];

/* which engines start on this PC (cached for the life of the server) */
var ENG = {};
async function engine(name) {
  if (ENG[name]) return ENG[name];
  var st = { ok: false, why: '' };
  try { var exe = pw[name].executablePath(); if (!exe || !fs.existsSync(exe)) st.why = 'not installed (press "Install browser engines")'; else { var b = await pw[name].launch({ timeout: 45000 }); st.ok = true; st.version = b.version(); await b.close(); } }
  catch (e) { st.why = 'does not start on this PC: ' + e.message.split('\n')[0].replace(/^browserType\.launch: /, ''); }
  return (ENG[name] = st);
}
function status() { return Promise.all(['webkit', 'firefox'].map(engine)).then(function (r) { var ffmpeg = (function () { try { var d = path.join(process.env.LOCALAPPDATA || path.join(require('os').homedir(), '.cache'), 'ms-playwright'); return fs.existsSync(d) && fs.readdirSync(d).some(function (x) { return /^ffmpeg/.test(x); }); } catch (e) { return false; } })();
  return { webkit: r[0], firefox: r[1], ffmpeg: ffmpeg, runner: require('@playwright/test/package.json').version }; }); }
function resetEngines() { ENG = {}; }

async function openIn(browser, ctxOpts) {
  var c = await browser.newContext(ctxOpts || {}); await c.addInitScript(SEED);
  var pg = s2.attach(await c.newPage()); pg.ctxRef = c; await core.live(pg); return pg;
}
/* the first control a person could really press: visible, not inert or disabled, and on top at its centre (not under an overlay) */
async function topControl(pg) { var i = await pg.evaluate(function () { var els = [].slice.call(document.querySelectorAll('button, a[href], [role=button], input[type=submit], input[type=button]')); for (var k = 0; k < els.length; k++) { var e = els[k]; if (e.disabled || e.closest('[inert]') || e.closest('[aria-hidden=true]')) continue; var r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue; var h = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); if (h && (h === e || e.contains(h))) { document.querySelectorAll('[data-qcpw]').forEach(function (x) { x.removeAttribute('data-qcpw'); }); e.setAttribute('data-qcpw', '1'); return 1; } } return 0; }).catch(function () { return 0; }); return i ? pg.locator('[data-qcpw]').first() : null; }
/* press a control like a person; when Playwright refuses because the control never stops moving (endless animation), force the press and remember it */
var UNSTABLE = {};
async function press(loc, how) { try { await loc[how || 'click']({ timeout: 3000 }); return 'ok'; } catch (e) { if (!/not stable/.test(e.message)) throw e; var nm = await loc.evaluate(function (x) { return (x.innerText || x.getAttribute('aria-label') || x.tagName).trim().slice(0, 40); }).catch(function () { return '?'; }); UNSTABLE[nm] = (UNSTABLE[nm] || 0) + 1; await loc[how || 'click']({ timeout: 3000, force: true }); return 'forced'; } }
async function passGate(pg) { try { var g = pg.locator('.gate button:visible').first(); if (await g.count()) { await press(g); await wait(400); } } catch (e) {} try { await sim.skipCoach(pg); } catch (e) {} }
function layoutProblems(pg) { return pg.evaluate(sim.LAYOUT, 12).then(function (l) { return l.filter(function (q) { return q.k !== 'target'; }); }).catch(function () { return []; }); }
function textLen(pg) { return pg.evaluate(function () { return (document.body && document.body.innerText || '').trim().length; }).catch(function () { return 0; }); }
async function evidence(pg, R, dir, caption, probs) {
  var f = await sim.shot(pg, R, dir, caption, 2), boxes = (probs || []).filter(function (q) { return q.b; }).map(function (q) { return Object.assign({ label: q.m }, q.b); });
  if (boxes.length) { try { var m = f.replace(/\.jpg$/, '_marked.jpg'); await core.annotate(f, m, boxes, 1); return path.basename(m); } catch (e) {} }
  return path.basename(f);
}

module.exports = async function pwsuite(R, ctx, runDir, signal) {
  UNSTABLE = {};
  var S = 2, A = function (id, area, title, st, detail) { return R.check(id, S, area, title, st, detail); }, dir = ctx.framesDir, u = ctx.entryUrl, out = path.join(runDir, 'playwright');
  fs.mkdirSync(out, { recursive: true }); ctx.pw = { dir: 'playwright', engines: {}, devices: [], tests: null };
  var edge = ctx.br || await pw.chromium.launch({ executablePath: ctx.browser, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] }); ctx.br = edge;
  var stopped = function () { return signal && signal.stopped; };

  /* ---------- 1. other engines ---------- */
  var wk = null;
  for (var name of ['webkit', 'firefox']) {
    if (stopped()) return; var label = name === 'webkit' ? 'Safari engine (WebKit)' : 'Firefox', id = 'PW-ENGINE-' + name.toUpperCase();
    R.action('Playwright: starting ' + label); var es = await engine(name); ctx.pw.engines[name] = es;
    if (!es.ok) { A(id, 'Playwright: browsers', label + ': loads, no errors, no layout problems', 'Not Tested', label + ' ' + es.why); continue; }
    var br = await pw[name].launch({ headless: true }); if (name === 'webkit') wk = br;
    var bad = [], notes = [];
    for (var vp of [{ width: 1366, height: 768 }, { width: 844, height: 390 }]) { /* desktop and a landscape phone (portrait phones are covered by the device profiles) */
      R.action('Playwright: ' + label + ' ' + es.version + ' at ' + vp.width + 'x' + vp.height); var pg = await openIn(br, { viewport: vp }); var ok = true;
      await s2.ready(pg, u).catch(function (e) { ok = false; notes.push(e.message.split('\n')[0]); });
      if (ok && ctx.ulipsu) { try { await passGate(pg); await sim.playUlipsu(pg, R, { stopAfter: 3 }); } catch (e) { pg.qcErrors.push('Journey: ' + e.message.split('\n')[0]); } }
      var lp = ok ? await layoutProblems(pg) : [], tl = ok ? await textLen(pg) : 0, ev = await evidence(pg, R, dir, label + ' ' + es.version + ' at ' + vp.width + 'px' + (lp.length || pg.qcErrors.length ? ' - problems' : ''), lp);
      pg.qcErrors.slice(0, 4).forEach(function (e) { bad.push(e); R.issue({ check: id, stage: S, category: 'Browser compatibility', title: label + ' error: ' + e.slice(0, 90), where: ctx.entry, environment: label + ' ' + es.version + ', ' + vp.width + 'x' + vp.height, severity: /Uncaught/.test(e) ? 'P1' : 'P2', steps: 'Open the project in ' + label + (ctx.ulipsu ? ' and play the first screens' : ''), expected: 'No errors', actual: e, recommendation: 'Fix for ' + label + ' (Safari on Mac, iPhone and iPad all use WebKit).', evidence: [ev] }); });
      lp.forEach(function (q) { bad.push(q.m); R.issue({ check: id, stage: S, category: 'Browser compatibility', title: label + ' at ' + vp.width + 'px: ' + q.m.slice(0, 90), where: ctx.entry, environment: label + ' ' + es.version + ', ' + vp.width + 'x' + vp.height, severity: q.k === 'hscroll' || q.k === 'img' ? 'P2' : 'P3', steps: 'Open in ' + label + ' at ' + vp.width + 'px', expected: 'Same layout as in Edge', actual: q.m, recommendation: 'Check the CSS in ' + label + '.', evidence: [ev] }); });
      if (ok && !tl) { bad.push('blank'); R.issue({ check: id, stage: S, category: 'Browser compatibility', title: label + ' shows a blank page', where: ctx.entry, severity: 'P1', steps: 'Open in ' + label, expected: 'Content', actual: 'Blank', recommendation: 'Check for unsupported JavaScript or CSS.', evidence: [ev] }); }
      await pg.ctxRef.close();
    }
    A(id, 'Playwright: browsers', label + ': loads, no errors, no layout problems', bad.length || notes.length ? 'Fail' : 'Pass', label + ' ' + es.version + ' at 1366x768 and a 844x390 phone' + (ctx.ulipsu ? ', first screens played' : '') + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : '') + (notes.length ? ' ' + notes.join(' | ') : ''));
    if (name !== 'webkit') await br.close();
  }

  /* ---------- 2. real device profiles: touch, mobile user agent, pixel ratio ---------- */
  var devBad = [];
  for (var d of DEVICES) {
    if (stopped()) break; var desc = Object.assign({}, pw.devices[d.name]); delete desc.defaultBrowserType; var useWk = d.engine === 'webkit' && wk, b2 = useWk ? wk : edge;
    var tag = d.name + (useWk ? ' (WebKit)' : d.engine === 'webkit' ? ' (profile in Edge, WebKit not available)' : ' (Chromium)');
    R.action('Playwright device: ' + tag); var pd = await openIn(b2, desc), dok = true; await s2.ready(pd, u).catch(function () { dok = false; });
    var lp2 = dok ? await layoutProblems(pd) : [{ k: 'load', m: 'did not load' }], tapNote = '';
    if (dok) { var tgt = await topControl(pd); if (tgt) { var before = pd.qcErrors.length; try { var how = await press(tgt, 'tap'); await wait(600); tapNote = (how === 'forced' ? 'tapped (forced: it never stops moving) "' : 'tapped "') + ((await tgt.textContent().catch(function () { return ''; })) || '').trim().slice(0, 30) + '"'; } catch (e) { tapNote = 'tap failed: ' + e.message.split('\n')[0].slice(0, 80); lp2.push({ k: 'tap', m: 'First control could not be tapped: ' + e.message.split('\n')[0].slice(0, 80) }); } if (pd.qcErrors.length > before) tapNote += ', errors after tap'; } }
    var ev2 = await evidence(pd, R, dir, 'Device ' + tag + (lp2.length || pd.qcErrors.length ? ' - problems' : ''), lp2);
    ctx.pw.devices.push({ name: d.name, engine: useWk ? 'WebKit' : 'Chromium', size: desc.viewport.width + 'x' + desc.viewport.height + ' @' + desc.deviceScaleFactor + 'x', touch: !!desc.hasTouch, problems: lp2.length, errors: pd.qcErrors.length, tap: tapNote, shot: ev2 });
    lp2.forEach(function (q) { devBad.push(d.name); R.issue({ check: 'PW-DEVICES', stage: S, category: 'Visual alignment', title: d.name + ': ' + q.m.slice(0, 90), where: ctx.entry, environment: tag + ', ' + desc.viewport.width + 'x' + desc.viewport.height + ' @' + desc.deviceScaleFactor + 'x, touch', severity: q.k === 'hscroll' || q.k === 'load' || q.k === 'tap' ? 'P2' : 'P3', steps: 'Open on ' + d.name + ' (Playwright device profile)', expected: 'Fits the device, controls can be tapped', actual: q.m, recommendation: 'Fix the layout for this device size.', evidence: [ev2] }); });
    pd.qcErrors.slice(0, 3).forEach(function (e) { devBad.push(d.name); R.issue({ check: 'PW-DEVICES', stage: S, category: 'JavaScript errors', title: d.name + ' error: ' + e.slice(0, 90), where: ctx.entry, environment: tag, severity: /Uncaught/.test(e) ? 'P1' : 'P2', steps: 'Open on ' + d.name + ', tap the first control', expected: 'No errors', actual: e, recommendation: 'Fix the script error (touch events, mobile user agent).', evidence: [ev2] }); });
    await pd.ctxRef.close();
  }
  var wkOk = ctx.pw.engines.webkit && ctx.pw.engines.webkit.ok, ffOk = ctx.pw.engines.firefox && ctx.pw.engines.firefox.ok;
  R.check('S2-C-OTHER', S, 'Browser and environment', 'Firefox, Safari, Android and iOS devices', 'Not Tested', 'Covered by the Playwright suite as far as possible: ' + (wkOk ? 'Safari engine (WebKit) tested' : 'WebKit not available') + ', ' + (ffOk ? 'Firefox tested' : 'Firefox not available') + ', Android and iOS device profiles tested (touch, user agent, pixel ratio). Real phones and real Safari still need a hand check.');
  A('PW-DEVICES', 'Playwright: devices', 'Real device profiles (touch, mobile user agent, pixel ratio): fits and taps work', devBad.length ? 'Fail' : 'Pass', ctx.pw.devices.map(function (x) { return x.name + ' ' + x.engine + (x.problems || x.errors ? ' (' + (x.problems + x.errors) + ' problem(s))' : ' ok'); }).join(', '));

  /* ---------- 3. emulation ---------- */
  async function axeContrast(pg) { try { await pg.addScriptTag({ path: require.resolve('axe-core/axe.min.js') }); return await pg.evaluate(function () { return window.axe.run(document, { runOnly: ['color-contrast'] }).then(function (r) { return r.violations.reduce(function (a, v) { return a + v.nodes.length; }, 0); }); }); } catch (e) { return null; } }
  if (!stopped()) {
    R.action('Playwright: dark mode (prefers-color-scheme: dark)'); var pl = await openIn(edge, { viewport: { width: 1366, height: 768 }, colorScheme: 'light' }); await s2.ready(pl, u).catch(function () {}); var cl = await axeContrast(pl); var lightPx = await pl.screenshot({ type: 'jpeg', quality: 50 }).catch(function () { return null; }); await pl.ctxRef.close();
    var pk = await openIn(edge, { viewport: { width: 1366, height: 768 }, colorScheme: 'dark' }); await s2.ready(pk, u).catch(function () {}); var cd = await axeContrast(pk); var darkPx = await pk.screenshot({ type: 'jpeg', quality: 50 }).catch(function () { return null; });
    var hasDark = !!(lightPx && darkPx && Buffer.compare(lightPx, darkPx) !== 0), evd = await evidence(pk, R, dir, 'Dark mode (prefers-color-scheme: dark)' + (cd > cl ? ' - contrast problems' : ''));
    A('PW-DARK', 'Playwright: emulation', 'Dark mode: no new colour-contrast failures', cd != null && cl != null && cd > cl ? 'Fail' : 'Pass', (hasDark ? 'The page changes in dark mode. ' : 'The page has no dark style (looks the same). ') + 'Contrast failures: light ' + cl + ', dark ' + cd);
    if (cd != null && cl != null && cd > cl) R.issue({ check: 'PW-DARK', stage: S, category: 'Accessibility', title: 'Dark mode adds ' + (cd - cl) + ' colour-contrast failure(s)', where: ctx.entry, environment: 'Edge, colorScheme dark', severity: 'P2', steps: 'Turn on dark mode in the operating system, open the page', expected: 'Text readable (WCAG 1.4.3)', actual: cd + ' contrast failures in dark, ' + cl + ' in light', recommendation: 'Fix colours under @media (prefers-color-scheme: dark).', evidence: [evd] });
    await pk.ctxRef.close();

    R.action('Playwright: high contrast (forced colours)'); var pfc = await openIn(edge, { viewport: { width: 1366, height: 768 }, forcedColors: 'active', colorScheme: 'dark' }); await s2.ready(pfc, u).catch(function () {});
    var fc = await pfc.evaluate(function () { var n = 0, ex = []; document.querySelectorAll('button, [role=button], a[href]').forEach(function (e) { var r = e.getBoundingClientRect(); if (!r.width || !r.height) return; var t = (e.innerText || '').trim(), lab = e.getAttribute('aria-label'); var cs = getComputedStyle(e); var bg = cs.backgroundImage !== 'none' && !t; if (bg) { n++; if (ex.length < 3) ex.push(lab || e.className || e.tagName); } }); return { n: n, ex: ex }; }).catch(function () { return { n: 0, ex: [] }; });
    var evf = await evidence(pfc, R, dir, 'High contrast mode (forced colours)');
    A('PW-FORCED', 'Playwright: emulation', 'High contrast (Windows forced colours): controls stay visible', fc.n ? 'Fail' : 'Pass', fc.n ? fc.n + ' control(s) shown only by a background image, which high contrast removes: ' + fc.ex.join(', ') : 'No image-only controls; see the screenshot ' + evf);
    if (fc.n) R.issue({ check: 'PW-FORCED', stage: S, category: 'Accessibility', type: 'Potential risk', title: fc.n + ' control(s) may disappear in high contrast mode', where: fc.ex.join(', '), environment: 'Edge, forcedColors active', severity: 'P3', steps: 'Turn on Windows high contrast, open the page', expected: 'Every control visible', actual: 'Controls drawn only with background images', recommendation: 'Use inline SVG with currentColor, or add a visible label / border under @media (forced-colors: active).', evidence: [evf] });
    await pfc.ctxRef.close();

    R.action('Playwright: print layout and PDF'); var pp = await openIn(edge, { viewport: { width: 1366, height: 768 } }); await s2.ready(pp, u).catch(function () {}); await pp.emulateMedia({ media: 'print' }); await wait(300);
    var ptext = await textLen(pp), evp = await evidence(pp, R, dir, 'Print layout (media: print)'), pdfInfo = '';
    try { var pdf = await pp.pdf({ path: path.join(out, 'print.pdf'), format: 'A4', printBackground: true }); var pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length; pdfInfo = pages + ' A4 page(s), ' + Math.round(pdf.length / 1024) + ' KB (playwright/print.pdf)'; ctx.pw.pdf = { pages: pages, file: 'playwright/print.pdf' }; } catch (e) { pdfInfo = 'PDF not made: ' + e.message.split('\n')[0]; }
    A('PW-PRINT', 'Playwright: emulation', 'Print layout keeps the content and makes a PDF', ptext ? 'Pass' : 'Fail', (ptext ? 'Content visible in print media; ' : 'Nothing visible in print media; ') + pdfInfo);
    if (!ptext) R.issue({ check: 'PW-PRINT', stage: S, category: 'Visual alignment', title: 'The page prints blank', where: ctx.entry, severity: 'P3', steps: 'Print the page (Ctrl+P)', expected: 'Content prints', actual: 'Blank in print media', recommendation: 'Check @media print rules.', evidence: [evp] });
    await pp.ctxRef.close();

    var locBad = [];
    for (var L of [{ locale: 'de-DE', timezoneId: 'Pacific/Kiritimati', label: 'German, UTC+14' }, { locale: 'ar-EG', timezoneId: 'America/Adak', label: 'Arabic, UTC-10' }, { locale: 'ja-JP', timezoneId: 'Asia/Tokyo', label: 'Japanese, UTC+9' }]) {
      R.action('Playwright: language and time zone ' + L.label); var pz = await openIn(edge, { viewport: { width: 1366, height: 768 }, locale: L.locale, timezoneId: L.timezoneId }); var zok = true; await s2.ready(pz, u).catch(function () { zok = false; });
      if (zok && ctx.ulipsu) { try { await passGate(pz); await sim.playUlipsu(pz, R, { stopAfter: 2 }); } catch (e) {} }
      var lz = zok ? await layoutProblems(pz) : [{ m: 'did not load' }]; if (pz.qcErrors.length || lz.length || !zok) { var evz = await evidence(pz, R, dir, 'Language ' + L.label + ' - problems', lz); locBad.push(L.label + ': ' + (pz.qcErrors[0] || lz[0].m)); R.issue({ check: 'PW-LOCALE', stage: S, category: 'Browser compatibility', title: L.label + ': ' + (pz.qcErrors[0] || lz[0].m).slice(0, 90), where: ctx.entry, environment: 'Edge, locale ' + L.locale + ', time zone ' + L.timezoneId, severity: pz.qcErrors.length ? 'P2' : 'P3', steps: 'Set the browser language to ' + L.locale + ' and the time zone to ' + L.timezoneId + ', open the page', expected: 'Works the same', actual: pz.qcErrors.concat(lz.map(function (q) { return q.m; })).slice(0, 3).join(' | '), recommendation: 'Do not rely on the browser language or local time format (use explicit formats, UTC).', evidence: [evz] }); }
      await pz.ctxRef.close();
    }
    A('PW-LOCALE', 'Playwright: emulation', 'Other browser languages and time zones (German UTC+14, Arabic UTC-10, Japanese UTC+9)', locBad.length ? 'Fail' : 'Pass', locBad.length ? locBad.join(' | ') : 'No errors or layout changes');
  }

  /* ---------- 4. clock control ---------- */
  if (!stopped()) {
    R.action('Playwright clock: one minute before midnight, then two hours idle'); var pc = await openIn(edge, { viewport: { width: 1366, height: 768 } }); await pc.clock.install({ time: new Date('2031-02-28T23:59:30') });
    var cok = true; await s2.ready(pc, u).catch(function () { cok = false; }); var t1 = await textLen(pc), clockNote = [];
    try { await pc.clock.runFor(60000); clockNote.push('ran 60 s across midnight'); await pc.clock.fastForward('02:00:00'); clockNote.push('jumped 2 hours'); await pc.clock.runFor(5000); } catch (e) { clockNote.push('clock: ' + e.message.split('\n')[0]); }
    var t2 = await textLen(pc), after = await topControl(pc), clickOk = true; if (after) { try { await press(after); await pc.clock.runFor(2000); } catch (e) { clickOk = false; clockNote.push('click failed: ' + e.message.split('\n')[0].slice(0, 80)); } }
    var evc = await evidence(pc, R, dir, 'Clock: after midnight and 2 hours idle'); var cbad = !cok || !t2 || pc.qcErrors.length || !clickOk;
    A('PW-CLOCK', 'Playwright: clock', 'Time travel: still works after midnight and after two hours idle (timers, dates, session timeouts)', cbad ? 'Fail' : 'Pass', clockNote.join(', ') + '; text ' + t1 + ' -> ' + t2 + ' characters; ' + pc.qcErrors.length + ' error(s)' + (clickOk ? '' : '; the first control could not be clicked afterwards'));
    if (cbad) R.issue({ check: 'PW-CLOCK', stage: S, category: 'Failure scenarios', title: 'Breaks after time passes: ' + (pc.qcErrors[0] || (!t2 ? 'page became empty' : !clickOk ? 'controls stop responding' : 'did not load')).slice(0, 90), where: ctx.entry, environment: 'Edge, Playwright clock from 2031-02-28 23:59:30', severity: 'P2', steps: 'Open just before midnight, wait a minute, then leave it for two hours', expected: 'Still works', actual: pc.qcErrors.slice(0, 2).join(' | ') || (!t2 ? 'empty page' : 'controls stopped responding'), recommendation: 'Check timers, date handling and session timeouts.', evidence: [evc] });
    await pc.ctxRef.close();
  }

  var moving = Object.keys(UNSTABLE); if (moving.length) R.issue({ check: 'PW-DEVICES', stage: S, category: 'Accessibility', type: 'Potential risk', title: moving.length + ' control(s) never stop moving: ' + moving.slice(0, 3).map(function (m) { return '"' + m + '"'; }).join(', '), where: ctx.entry, environment: 'Playwright actionability check', severity: 'P3', steps: 'Try to press the control', expected: 'The control holds still long enough to be pressed reliably; moving content longer than 5 s can be paused (WCAG 2.2.2)', actual: 'Endless animation: automated tools must force the press, and people with motor or attention difficulties may find it hard to hit', recommendation: 'Stop the animation after a few seconds, or on hover/focus, and always under prefers-reduced-motion.' });
  /* ---------- 5. downloads and links ---------- */
  if (!stopped()) {
    R.action('Playwright: checking downloads and every internal link'); var pgl = await openIn(edge, { viewport: { width: 1366, height: 768 }, acceptDownloads: true }), urls = {}, dls = [];
    for (var p of [ctx.entry].concat((ctx.pages || []).filter(function (x) { return x !== ctx.entry; }).slice(0, 15))) {
      await s2.ready(pgl, ctx.base + p.split('/').map(encodeURIComponent).join('/')).catch(function () {});
      var found = await pgl.evaluate(function () { var o = []; document.querySelectorAll('a[href], link[href], script[src], img[src], source[src], audio[src], video[src], iframe[src]').forEach(function (e) { var v = e.href || e.src; if (v && !/^(javascript|mailto|tel|data|blob):/.test(v)) o.push({ url: v.split('#')[0], dl: e.tagName === 'A' && (e.hasAttribute('download') || /\.(pdf|zip|docx?|xlsx?|pptx?|csv)(\?|$)/i.test(e.getAttribute('href') || '')) }); }); return o; }).catch(function () { return []; });
      found.forEach(function (f) { if (f.url.indexOf(ctx.base) === 0) { (urls[f.url] = urls[f.url] || []).push(p); if (f.dl) dls.push({ url: f.url, page: p }); } });
    }
    var api = await pw.request.newContext(), broken = [], list = Object.keys(urls).slice(0, 400);
    for (var lu of list) { try { var rs = await api.get(lu, { timeout: 10000, maxRedirects: 5 }); if (rs.status() >= 400) broken.push({ url: lu, status: rs.status() }); } catch (e) { broken.push({ url: lu, status: e.message.split('\n')[0].slice(0, 60) }); } }
    await api.dispose();
    A('PW-LINKS', 'Playwright: network', 'Every internal link and file referenced by the pages answers (API request client)', broken.length ? 'Fail' : list.length ? 'Pass' : 'N/A', list.length + ' URL(s) checked' + (broken.length ? '; broken: ' + broken.slice(0, 5).map(function (b) { return b.status + ' ' + b.url.replace(ctx.base, ''); }).join(', ') : ''));
    broken.slice(0, 10).forEach(function (b) { R.issue({ check: 'PW-LINKS', stage: S, category: 'Failure scenarios', title: 'Broken link ' + b.status + ': ' + b.url.replace(ctx.base, ''), where: Array.from(new Set(urls[b.url])).slice(0, 3).join(', '), severity: /\.(js|css)(\?|$)/.test(b.url) ? 'P1' : 'P2', steps: 'Request the URL', expected: '200', actual: String(b.status), recommendation: 'Fix the link or add the file.' }); });
    var dlBad = [], dlOk = 0;
    for (var dl of dls.slice(0, 6)) { try { await s2.ready(pgl, ctx.base + dl.page.split('/').map(encodeURIComponent).join('/')); var href = dl.url.replace(ctx.base, ''); var idx = await pgl.locator('a[href]').evaluateAll(function (as, want) { return as.findIndex(function (a) { return a.href.split('#')[0] === want; }); }, dl.url); if (idx < 0) throw new Error('link not on the page'); var link = pgl.locator('a[href]').nth(idx); var dwait = pgl.waitForEvent('download', { timeout: 8000 }); await link.click({ timeout: 4000 }); var dd = await dwait; var fail = await dd.failure(); if (fail) dlBad.push(href + ': ' + fail); else { var sp = path.join(out, 'downloads', dd.suggestedFilename()); await dd.saveAs(sp); if (fs.statSync(sp).size) dlOk++; else dlBad.push(href + ': empty file'); } } catch (e) { dlBad.push(dl.url.replace(ctx.base, '') + ': ' + e.message.split('\n')[0].slice(0, 70)); } }
    A('PW-DOWNLOAD', 'Playwright: network', 'Download links deliver a file', !dls.length ? 'N/A' : dlBad.length ? 'Fail' : 'Pass', !dls.length ? 'No download links on the pages' : dlOk + ' of ' + Math.min(6, dls.length) + ' downloaded' + (dlBad.length ? '; ' + dlBad.join(' | ') : ''));
    dlBad.forEach(function (x) { R.issue({ check: 'PW-DOWNLOAD', stage: S, category: 'Functional workflows', title: 'Download does not work: ' + x.slice(0, 90), where: x.split(':')[0], severity: 'P2', steps: 'Click the download link', expected: 'A file downloads', actual: x, recommendation: 'Check the link and the file.' }); });
    await pgl.ctxRef.close();
  }

  /* ---------- 6. accessibility tree snapshot ---------- */
  var aria = '';
  if (!stopped()) {
    R.action('Playwright: accessibility tree of the first screen'); var pa = await openIn(edge, { viewport: { width: 1366, height: 768 } }); await s2.ready(pa, u).catch(function () {});
    try { aria = await pa.locator('body').ariaSnapshot({ timeout: 10000 }); fs.writeFileSync(path.join(out, 'aria.yml'), aria); } catch (e) { aria = ''; }
    var unnamed = aria.split('\n').filter(function (l) { return /^\s*- (button|link|textbox|checkbox|combobox|img)\s*(\[[^\]]*\])?\s*:?\s*$/.test(l); }).length;
    var prevAria = null; try { if (ctx.previous && ctx.previous.framesDir) prevAria = fs.readFileSync(path.join(path.dirname(ctx.previous.framesDir), 'playwright', 'aria.yml'), 'utf8'); } catch (e) {}
    var same = ctx.previous && ctx.previous.fileHashes && JSON.stringify(ctx.previous.fileHashes) === JSON.stringify(ctx.fileHashes), diff = 0;
    if (prevAria != null) { var a1 = prevAria.split('\n'), a2 = aria.split('\n'); diff = a2.filter(function (l) { return a1.indexOf(l) < 0; }).length + a1.filter(function (l) { return a2.indexOf(l) < 0; }).length; }
    ctx.pw.aria = { lines: aria ? aria.split('\n').length : 0, unnamed: unnamed, changed: prevAria == null ? null : diff };
    A('PW-ARIA', 'Playwright: accessibility', 'Accessibility tree recorded; every control has a name; stable between runs', !aria ? 'Blocked' : unnamed || (same && diff) ? 'Fail' : 'Pass', !aria ? 'Could not read the tree' : aria.split('\n').length + ' lines (playwright/aria.yml); ' + unnamed + ' control(s) without a name' + (prevAria == null ? '; first recording' : '; ' + diff + ' line(s) differ from the last run' + (same ? ' although no file changed' : '')));
    if (unnamed) R.issue({ check: 'PW-ARIA', stage: S, category: 'Accessibility', title: unnamed + ' control(s) without an accessible name in the accessibility tree', where: ctx.entry, environment: 'Edge, Playwright ariaSnapshot', severity: 'P2', steps: 'Read the accessibility tree (what a screen reader gets)', expected: 'Every button, link, field and image has a name', actual: unnamed + ' without a name (see playwright/aria.yml)', recommendation: 'Add text, aria-label or alt.' });
    if (same && diff) R.issue({ check: 'PW-ARIA', stage: S, category: 'Code maintainability', type: 'Potential risk', title: 'Accessibility tree changes between runs although no file changed (' + diff + ' lines)', where: ctx.entry, severity: 'P3', steps: 'Run twice without changes', expected: 'Same tree', actual: diff + ' lines differ', recommendation: 'Look for time- or random-dependent content.' });
    await pa.ctxRef.close();
  }

  /* ---------- 7. recorded journey: trace, video, HAR ---------- */
  if (!stopped()) {
    R.action('Playwright: recording the journey (trace, video, network log)'); var vdir = path.join(out, 'video'), rc = await edge.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: vdir, size: { width: 1280, height: 720 } }, recordHar: { path: path.join(out, 'network.har'), content: 'omit' } });
    await rc.addInitScript(SEED); var recNote = '';
    try { await rc.tracing.start({ screenshots: true, snapshots: true, sources: false, title: 'QC journey: ' + path.basename(R.folder) }); } catch (e) { recNote = 'trace: ' + e.message.split('\n')[0]; }
    var pr = s2.attach(await rc.newPage()); await core.live(pr); var steps = 0;
    try { await s2.ready(pr, u); if (ctx.ulipsu) { await passGate(pr); var jj = await sim.playUlipsu(pr, R, { stopAfter: 6 }); steps = (jj && jj.screens ? jj.screens.length : 0); } else { var ex = await sim.explore(pr, R, { base: ctx.base, safe: true, max: 15 }); steps = ex.length || 0; } } catch (e) { recNote += (recNote ? '; ' : '') + 'journey stopped: ' + e.message.split('\n')[0]; }
    try { await rc.tracing.stop({ path: path.join(out, 'trace.zip') }); } catch (e) {}
    var vid = pr.video(); await rc.close(); try { if (vid) { var vp2 = await vid.path(); fs.renameSync(vp2, path.join(out, 'journey.webm')); fs.rmSync(vdir, { recursive: true, force: true }); } } catch (e) { recNote += '; video: ' + e.message.split('\n')[0]; }
    var has = function (f) { try { return fs.statSync(path.join(out, f)).size; } catch (e) { return 0; } };
    ctx.pw.trace = has('trace.zip') ? 'playwright/trace.zip' : null; ctx.pw.video = has('journey.webm') ? 'playwright/journey.webm' : null; ctx.pw.har = has('network.har') ? 'playwright/network.har' : null;
    A('PW-RECORD', 'Playwright: evidence', 'Journey recorded: trace (Trace Viewer), video and network log (HAR)', ctx.pw.trace && ctx.pw.video ? 'Pass' : 'Fail', (ctx.ulipsu ? steps + ' screens of the journey' : steps + ' controls explored') + '; trace ' + Math.round(has('trace.zip') / 1024) + ' KB, video ' + Math.round(has('journey.webm') / 1024) + ' KB, HAR ' + Math.round(has('network.har') / 1024) + ' KB' + (recNote ? '; ' + recNote : ''));
  }

  /* ---------- 8. generated Playwright Test suite, run with Playwright Test ---------- */
  if (!stopped()) {
    var suite = path.join(out, 'suite'), prevSuite = ctx.previous && ctx.previous.framesDir ? path.join(path.dirname(ctx.previous.framesDir), 'playwright', 'suite') : null;
    var routes = (ctx.map && ctx.map.states || []).filter(function (x) { return x.steps && x.steps.length; }).map(function (x) { return x.steps; }).slice(0, 15);
    var w = T.write({ dir: suite, name: path.basename(R.folder), date: new Date().toISOString().slice(0, 10), folder: R.folder, entry: ctx.entry, pages: (ctx.pages || []).filter(function (x) { return x !== ctx.entry; }).slice(0, 10), routes: routes, ulipsu: ctx.ulipsu, aria: aria, prevSuite: prevSuite, recordedDir: ctx.recordedDir });
    var projects = ['desktop-edge', 'phone-android']; if (ctx.pw.engines.webkit && ctx.pw.engines.webkit.ok) projects.push('desktop-safari', 'phone-iphone', 'tablet-ipad'); if (ctx.pw.engines.firefox && ctx.pw.engines.firefox.ok) projects.push('desktop-firefox');
    R.action('Playwright Test: running the generated suite on ' + projects.join(', ')); R.log('Playwright Test: ' + projects.length + ' browser/device project(s), ' + (routes.length) + ' route test(s), ' + w.recorded.length + ' recorded test(s)' + (w.baselines ? ', comparing with ' + w.baselines + ' baseline screenshot(s) from the last run' : ', writing baseline screenshots'));
    var rr = await T.runSuite(suite, { base: ctx.base, projects: projects, workers: 4, signal: signal, onLine: function (l) { R.action('Playwright Test: ' + l); } });
    var rows = T.rows(rr.json), groups = {};
    rows.forEach(function (r) { var g = groups[r.title] = groups[r.title] || { title: r.title, file: r.file, results: [] }; g.results.push(r); });
    var n = 0, passed = rows.filter(function (r) { return r.status === 'expected'; }).length, failed = rows.filter(function (r) { return r.status === 'unexpected'; }), flaky = rows.filter(function (r) { return r.status === 'flaky'; }), skipped = rows.filter(function (r) { return r.status === 'skipped'; }).length;
    for (var gk of Object.keys(groups)) { var G = groups[gk], fails = G.results.filter(function (r) { return r.status === 'unexpected'; }), fl = G.results.filter(function (r) { return r.status === 'flaky'; }), run = G.results.filter(function (r) { return r.status !== 'skipped'; }); n++;
      var cid = 'PW-T-' + String(n).padStart(2, '0'); A(cid, 'Playwright Test: ' + (/^recorded/.test(G.file || '') ? 'recorded tests' : 'generated suite'), G.title, !run.length ? 'N/A' : fails.length ? 'Fail' : 'Pass', !run.length ? 'Skipped on every project' : (run.length - fails.length) + '/' + run.length + ' project(s) passed' + (fails.length ? '; failed on ' + fails.map(function (f) { return f.project; }).join(', ') + ': ' + fails[0].error.slice(0, 200) : '') + (fl.length ? '; flaky (passed on retry) on ' + fl.map(function (f) { return f.project; }).join(', ') : ''));
      for (var fr of fails.slice(0, 4)) { var evs = []; var png = fr.attachments.filter(function (a) { return /image\/png/.test(a.type) && /actual|screenshot|diff/.test(a.name) || /\.png$/.test(a.path); })[0];
        if (png && fs.existsSync(png.path)) { try { var nn = String(R.frames.length + 1).padStart(3, '0') + '.jpg'; await require('sharp')(png.path).jpeg({ quality: 70 }).toFile(path.join(dir, nn)); R.frame(nn, 'Playwright Test failed: ' + G.title.slice(0, 60) + ' [' + fr.project + ']', 2); evs.push(nn); } catch (e) {} }
        R.issue({ check: cid, stage: S, category: /screenshot/i.test(G.title) ? 'Visual alignment' : /accessib|keyboard/i.test(G.title) ? 'Accessibility' : /route|journey|navigation/i.test(G.title) ? 'Functional workflows' : /load/i.test(G.title) ? 'JavaScript errors' : 'Functional workflows', type: /locator|waiting for|resolved to 0/i.test(fr.error) ? 'Potential risk' : 'Confirmed defect', title: 'Playwright Test failed on ' + fr.project + ': ' + G.title.slice(0, 80), where: G.file || ctx.entry, environment: 'Playwright Test ' + require('@playwright/test/package.json').version + ', project ' + fr.project, severity: /load|errors/i.test(G.title) ? 'P1' : /screenshot|accessibility tree/i.test(G.title) ? 'P3' : 'P2', steps: 'cd playwright/suite && npx playwright test -g "' + G.title.split(' > ').pop().replace(/"/g, '') + '" --project ' + fr.project, expected: 'Test passes', actual: fr.error || fr.outcome, recommendation: /screenshot/i.test(G.title) ? 'If the change is intended, accept it with --update-snapshots; otherwise fix the layout.' : 'Open the Playwright HTML report (playwright/suite/report) and the trace of this test.', evidence: evs }); } }
    flaky.slice(0, 5).forEach(function (f) { R.issue({ check: 'PW-T-FLAKY', stage: S, category: 'Code maintainability', type: 'Potential risk', title: 'Flaky: ' + f.title.slice(0, 80) + ' [' + f.project + '] failed once, passed on retry', where: f.file, severity: 'P3', steps: 'Run the suite again', expected: 'Passes every time', actual: 'Passed only on retry', recommendation: 'Look for timing-dependent behaviour.' }); });
    ctx.pw.tests = { projects: projects, total: rows.length, passed: passed, failed: failed.length, flaky: flaky.length, skipped: skipped, ms: rr.ms, report: fs.existsSync(path.join(suite, 'report', 'index.html')) ? 'playwright/suite/report/index.html' : null, suite: 'playwright/suite', recorded: w.recorded, baselines: w.baselines, code: rr.code };
    A('PW-SUITE', 'Playwright Test: generated suite', 'Generated Playwright Test suite runs on every browser and device project', !rr.json ? 'Blocked' : failed.length ? 'Fail' : 'Pass', !rr.json ? 'Playwright Test did not produce results: ' + rr.out.split('\n').filter(Boolean).slice(-3).join(' | ') : passed + ' passed, ' + failed.length + ' failed, ' + flaky.length + ' flaky, ' + skipped + ' skipped in ' + Math.round(rr.ms / 1000) + ' s on ' + projects.join(', '));
  }
};
module.exports.status = status; module.exports.engine = engine; module.exports.resetEngines = resetEngines;
