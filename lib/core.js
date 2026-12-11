/* core.js: the run record (checks, issues, evidence), a static file server for the test copy, and browser helpers. */
var fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');

var MIME = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.pdf': 'application/pdf', '.xml': 'application/xml', '.csv': 'text/csv', '.zip': 'application/zip', '.har': 'application/json', '.yml': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.map': 'application/json' };
/* where Edge and Chrome live on Windows 10 and 11: machine-wide (64- and 32-bit Program Files) or per-user (LocalAppData); CHROME_PATH overrides */
function channel() { var has = function (n) { return (BROWSERS[n] || []).some(function (p) { return fs.existsSync(p); }); }; return has('edge') ? 'msedge' : has('chrome') ? 'chrome' : 'chromium'; }
function winPaths(rel) { return [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA, 'C:/Program Files (x86)', 'C:/Program Files'].filter(Boolean).map(function (d) { return require('path').join(d, rel); }); }
var BROWSERS = { edge: winPaths('Microsoft/Edge/Application/msedge.exe').concat(['/usr/bin/microsoft-edge', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']), chrome: winPaths('Google/Chrome/Application/chrome.exe').concat(['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) };
/* edge first, then chrome; on a PC with neither, the Chromium that Setup.ps1 downloads through Playwright */
function browserPath(name) { if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH; var found = (BROWSERS[name] || []).filter(function (p) { return fs.existsSync(p); })[0]; if (found) return found; if (name === 'edge' || name === 'chromium') { var other = name === 'edge' ? (BROWSERS.chrome.filter(function (p) { return fs.existsSync(p); })[0]) : null; if (other) return other; try { var p = require('playwright-core').chromium.executablePath(); if (p && fs.existsSync(p)) return p; } catch (e) {} } return null; }

function walk(d, root) { root = root || d; var out = []; fs.readdirSync(d, { withFileTypes: true }).forEach(function (e) { var p = path.join(d, e.name); if (e.isDirectory()) { if (e.name === 'node_modules' || e.name === '.git') { out.push({ abs: p, rel: path.relative(root, p).replace(/\\/g, '/'), dir: true, skipped: true }); return; } out = out.concat(walk(p, root)); } else out.push({ abs: p, rel: path.relative(root, p).replace(/\\/g, '/'), size: fs.statSync(p).size }); }); return out; }
function copyDir(a, b) { fs.mkdirSync(b, { recursive: true }); fs.readdirSync(a, { withFileTypes: true }).forEach(function (e) { if (e.name === 'node_modules' || e.name === '.git') return; var s = path.join(a, e.name), t = path.join(b, e.name); if (e.isDirectory()) copyDir(s, t); else fs.copyFileSync(s, t); }); }
function hashFile(p) { return crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex').slice(0, 12); }

/* static server over the test copy; records MIME, status and size of every response */
function serve(root) {
  root = path.resolve(root); var log = [];
  var srv = http.createServer(function (q, r) {
    var u = decodeURIComponent(q.url.split('?')[0].split('#')[0]), p = path.join(root, u);
    if (!p.startsWith(root)) { r.writeHead(403); r.end(); return; }
    var go = function (file) { fs.readFile(file, function (e, d) { if (e) { log.push({ url: u, status: 404 }); r.writeHead(404, { 'content-type': 'text/plain' }); r.end('Not found'); return; } var ty = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'; log.push({ url: u, status: 200, type: ty, size: d.length }); r.writeHead(200, { 'content-type': ty, 'cache-control': 'no-store' }); r.end(d); }); };
    fs.stat(p, function (e, st) { if (!e && st.isDirectory()) go(path.join(p, 'index.html')); else go(p); });
  });
  return new Promise(function (res) { srv.listen(0, '127.0.0.1', function () { srv.base = 'http://127.0.0.1:' + srv.address().port + '/'; srv.log = log; res(srv); }); });
}

/* the run record */
function Run(opts, emit) {
  var R = { id: opts.id, folder: opts.folder, started: new Date().toISOString(), env: {}, checks: [], issues: [], frames: [], stages: {}, emit: function (e) { try { (emit || function () {})(e); } catch (x) {} } };
  var nIss = 0;
  R.stage = function (s, status, note) { R.stages[s] = { status: status, note: note || '' }; R.emit({ type: 'stage', stage: s, status: status, note: note || '' }); };
  R.log = function (m) { R.emit({ type: 'log', msg: m }); };
  /* status: Pass | Fail | N/A | Blocked | Not Tested ; a Fail opens issues */
  R.check = function (id, stage, area, title, status, detail, extra) {
    var c = { id: id, stage: stage, area: area, title: title, status: status, detail: detail == null ? '' : String(detail), evidence: (extra && extra.evidence) || [] };
    var i = R.checks.findIndex(function (x) { return x.id === id; }); if (i >= 0) R.checks[i] = c; else R.checks.push(c);
    R.emit({ type: 'check', check: c }); if (i < 0) R.unit(); return c;
  };
  /* issue record with the protocol's mandatory fields */
  R.issue = function (o) {
    var fp = o.check + '|' + (o.where || '') + '|' + (o.title || '');
    var dup = R.issues.filter(function (x) { return x.fingerprint === fp; })[0]; if (dup) { dup.count = (dup.count || 1) + 1; return dup; }
    nIss++; var it = { id: 'QC-' + String(nIss).padStart(3, '0'), fingerprint: fp, check: o.check, stage: o.stage, category: o.category, type: o.type || 'Confirmed defect', title: o.title, where: o.where || '', description: o.description || o.title,
      environment: o.environment || R.envText(), testData: o.testData || 'Synthetic (tool generated)', steps: o.steps || '', expected: o.expected || '', actual: o.actual || '', rootCause: o.rootCause || 'Suspected: see description', impact: o.impact || '', severity: o.severity || 'P3',
      recommendation: o.recommendation || '', regressionRisk: o.regressionRisk || 'Low', evidence: o.evidence || [], owner: 'Unassigned', status: 'Open', verification: o.verification || 'Re-run QC Simulator stage ' + o.stage, retest: 'Not retested', count: 1 };
    R.issues.push(it); R.emit({ type: 'issue', issue: it }); return it;
  };
  R.envText = function () { var e = R.env; return [e.browser, e.mode, e.viewport].filter(Boolean).join(', '); };
  R.frame = function (file, caption, stage) { var f = { file: file, caption: caption, stage: stage, at: Date.now() }; R.frames.push(f); R.emit({ type: 'frame', frame: f }); R.unit(); };
  /* ---------- progress: each stage owns a slice of 0-100%; inside it, progress = units done (checks + screenshots) / units expected.
     Expected units come from the last run of the same folder when there is one, so the bar gets more accurate each time. */
  R.plan = { ranges: {}, expect: {}, done: {}, cur: null, t0: Date.now(), last: 0 };
  R.setPlan = function (order, weights, expect) { var tot = order.reduce(function (a, s) { return a + weights[s]; }, 0), at = 0; order.forEach(function (s) { var w = weights[s] / tot * 100; R.plan.ranges[s] = [at, at + w]; at += w; R.plan.expect[s] = expect[s] || 20; R.plan.done[s] = 0; }); };
  R.enter = function (s) { R.plan.cur = s; R.plan.stageT0 = Date.now(); R.progress(); };
  R.leave = function (s) { R.plan.done[s] = R.plan.expect[s] = Math.max(R.plan.done[s] || 0, 1); R.progress(true); };
  R.unit = function () { var s = R.plan.cur; if (s == null) return; R.plan.done[s] = (R.plan.done[s] || 0) + 1; R.progress(); };
  R.pct = function () { var s = R.plan.cur, rg = R.plan.ranges[s]; if (!rg) return 0; var f = Math.min(0.97, (R.plan.done[s] || 0) / (R.plan.expect[s] || 1)); if (s === 'rubric') f = Math.min(0.95, (Date.now() - R.plan.stageT0) / 240000); return rg[0] + (rg[1] - rg[0]) * f; };
  R.progress = function (force) { var now = Date.now(); if (!force && now - R.plan.last < 400) return; R.plan.last = now; var p = Math.max(R.plan.shown || 0, R.pct()); R.plan.shown = p; var el = (now - R.plan.t0) / 1000, eta = p > 3 ? Math.round(el / p * (100 - p)) : null;
    R.emit({ type: 'progress', pct: Math.round(p * 10) / 10, stage: R.plan.cur, label: R.lastAction || '', elapsed: Math.round(el), eta: eta }); };
  R.action = function (text) { R.lastAction = text; R.emit({ type: 'action', text: text }); R.progress(); };
  var _log = R.log; R.log = function (m) { _log(m); R.lastAction = m; };
  /* every runtime issue carries a screenshot: the one given, or the screen at the moment it was found */
  var _issue = R.issue; R.issue = function (o) { if ((!o.evidence || !o.evidence.length) && o.stage >= 2 && R.frames.length && o.autoShot !== false) o.evidence = [R.frames[R.frames.length - 1].file]; var it = _issue(o); if (o.rects && !it.rects) it.rects = o.rects; return it; };
  return R;
}

/* live view: streams the test browser's screen (CDP screencast) to the UI, a few frames a second */
var LIVE = { R: null };
async function live(pg) { var R = LIVE.R; if (!R) return; try { var cdp = await pg.context().newCDPSession(pg), lastT = 0;
  cdp.on('Page.screencastFrame', function (f) { cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(function () {}); var now = Date.now(); if (now - lastT < 220) return; lastT = now; R.emit({ type: 'live', data: f.data, w: f.metadata.deviceWidth, h: f.metadata.deviceHeight, caption: R.lastAction || '' }); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 55, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 }); } catch (e) {} }

/* annotated evidence: red numbered boxes over the problem areas of a screenshot */
async function annotate(src, dst, boxes, scale) { var sharp = require('sharp'); scale = scale || 1; var meta = await sharp(src).metadata(), W = meta.width, H = meta.height;
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '">' + boxes.slice(0, 12).map(function (b, i) { var x = Math.min(Math.max(2, b.x * scale), W - 30), y = Math.min(Math.max(2, b.y * scale), H - 30), w = Math.min(W - x - 2, Math.max(8, b.w * scale)), h = Math.min(H - y - 2, Math.max(8, b.h * scale)), ty = y > 34 ? y - 8 : Math.min(H - 8, y + h + 26), lab = String(i + 1) + (b.label ? '  ' + b.label.slice(0, 60).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') : '');
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="rgba(229,57,53,0.10)" stroke="#E53935" stroke-width="4" rx="4"/><rect x="' + x + '" y="' + (ty - 22) + '" width="' + Math.min(W - x, 14 + lab.length * 10.5) + '" height="28" fill="#E53935" rx="4"/><text x="' + (x + 7) + '" y="' + (ty - 2) + '" font-family="Segoe UI,Arial" font-size="18" font-weight="700" fill="#fff">' + lab + '</text>'; }).join('') + '</svg>';
  await sharp(src).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).jpeg({ quality: 78 }).toFile(dst); return dst; }

var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
module.exports = { MIME: MIME, browserPath: browserPath, channel: channel, walk: walk, copyDir: copyDir, hashFile: hashFile, serve: serve, Run: Run, wait: wait, live: live, LIVE: LIVE, annotate: annotate };
