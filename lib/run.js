/* run.js: one QC run. Copies the folder to a safe test copy, runs the selected stages in order, folds in the Ulipsu rubric audit when
   the folder is a Ulipsu digital project, writes the report, and keeps the run as the baseline for the next regression. */
var fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), cp = require('child_process');
var core = require('./core'), stage1 = require('./stage1'), stage2 = require('./stage2'), stage3 = require('./stage3'), stage4 = require('./stage4'), report = require('./report'), pwsuite = require('./pwsuite'), sop = require('./sop');
var RUBRIC_AUDIT = process.env.QC_RUBRIC || path.join(os.homedir(), '.claude/skills/digital-project-builder/tools/audit.js'); /* the Ulipsu project rubric, when that skill is installed */

function key(folder) { return crypto.createHash('sha1').update(path.resolve(folder).toLowerCase()).digest('hex').slice(0, 10); }
function findEntry(folder) { if (fs.existsSync(path.join(folder, 'index.html'))) return 'index.html'; var sub = ['dist', 'build', 'public', 'out', 'www', 'docs', 'site', 'src'].filter(function (d) { return fs.existsSync(path.join(folder, d, 'index.html')); })[0]; if (sub) return sub + '/index.html'; /* built apps keep the page in a build folder */ var top = fs.readdirSync(folder).filter(function (f) { return /\.html?$/i.test(f); }); if (top.length) return top[0]; var all = core.walk(folder).filter(function (f) { return /\.html?$/i.test(f.rel); }); return all.length ? all[0].rel : null; }

function unzip(zip) { var AdmZip = require('adm-zip'), out = path.join(os.tmpdir(), 'qcsim_zip_' + Date.now()); fs.mkdirSync(out, { recursive: true }); new AdmZip(zip).getEntries().forEach(function (e) { var rel = e.entryName.replace(/\\/g, '/'); if (!rel || /(^|\/)\.\.(\/|$)/.test(rel) || /^[\/]|^[A-Za-z]:/.test(rel)) return; var p = path.join(out, rel); if (p.indexOf(out + path.sep) !== 0) return; if (e.isDirectory) fs.mkdirSync(p, { recursive: true }); else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, e.getData()); } }); var items = fs.readdirSync(out); return items.length === 1 && fs.statSync(path.join(out, items[0])).isDirectory() ? path.join(out, items[0]) : out; } /* safe on any OS: no entry may land outside the folder */
module.exports = async function run(opts, emit, runsRoot, signal) {
  var zipPath = /\.zip$/i.test(opts.folder) && fs.existsSync(opts.folder) ? path.resolve(opts.folder) : null; /* a ZIP package is extracted to a temp folder first */
  var folder = zipPath ? unzip(zipPath) : path.resolve(opts.folder); if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new Error('Folder not found: ' + folder);
  var entry = opts.entry || findEntry(folder); if (!entry) throw new Error('No HTML file in this folder');
  var k = key(zipPath || folder), stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19), runDir = path.join(runsRoot, k, stamp), framesDir = path.join(runDir, 'frames'); fs.mkdirSync(framesDir, { recursive: true });
  var R = core.Run({ id: k + '/' + stamp, folder: zipPath || folder }, emit), stages = (opts.stages || [1, 2, 3, 4]).slice(); core.LIVE.R = R;
  if (stages.indexOf(3) >= 0 && stages.indexOf(2) < 0) stages.push(2); stages.sort();
  R.emit({ type: 'start', id: R.id, folder: zipPath || folder, entry: entry, stages: stages, url: '/runs/' + k + '/' + stamp + '/' });
  /* safe test copy (the protocol: never test on the source) */
  var tmpRoot = path.join(os.tmpdir(), 'qcsim_' + k + '_' + Date.now()), copy = path.join(tmpRoot, path.basename(folder)); core.copyDir(folder, copy); R.log('Testing a safe copy: ' + copy);
  var files = core.walk(copy), hashes = {}; files.forEach(function (f) { if (!f.dir) hashes[f.rel] = core.hashFile(f.abs); });
  var looksUl = fs.existsSync(path.join(folder, 'assets/js/runtime.js')) && fs.existsSync(path.join(folder, 'assets/js/content-data.js'));
  var prev = null; try { var lp = JSON.parse(fs.readFileSync(path.join(runsRoot, k, 'latest.json'), 'utf8')); prev = JSON.parse(fs.readFileSync(path.join(runsRoot, k, lp.stamp, 'results.json'), 'utf8')); prev.framesDir = path.join(runsRoot, k, lp.stamp, 'frames'); } catch (e) {}
  var version = ''; ['manifest.json', 'package.json'].forEach(function (m) { try { version = version || JSON.parse(fs.readFileSync(path.join(copy, m), 'utf8')).version || ''; } catch (e) {} });
  var srv = await core.serve(copy), ctx = { copy: copy, entry: entry, base: srv.base, entryUrl: srv.base + entry.split('/').map(encodeURIComponent).join('/'), framesDir: framesDir, browser: core.browserPath(opts.browser || 'edge') || core.browserPath('chrome'), previous: prev, fileHashes: hashes, version: version, stagesRun: stages, fixLog: opts.fixLog || null };
  if (!ctx.browser) throw new Error('No browser found: install Microsoft Edge or Google Chrome, or run Setup.ps1 (it downloads Chromium)');
  var appDir = path.posix.dirname(entry) === '.' ? '' : path.posix.dirname(entry) + '/'; ctx.pages = files.filter(function (f) { return /\.html?$/i.test(f.rel) && f.rel.indexOf(appDir) === 0 && !/(^|\/)(node_modules|\.git)\//.test(f.rel); }).map(function (f) { return f.rel; });
  /* progress plan: stage weights, and expected work per stage learned from the last run of this folder */
  var order = stages.slice(); var usePw = opts.playwright !== false && stages.indexOf(2) >= 0; if (usePw) order.splice(order.indexOf(2) + 1, 0, 'pw'); if (looksUl && opts.rubric !== false && fs.existsSync(RUBRIC_AUDIT) && order.indexOf(3) >= 0) order.splice(order.indexOf(3) + 1, 0, 'rubric'); var sopWant = Array.isArray(opts.sop) ? opts.sop : []; if (sopWant.length) order.splice(order.indexOf(4) >= 0 ? order.indexOf(4) : order.length, 0, 'sop'); var exp = { 1: 45, 2: 70 + ctx.pages.length * 4, pw: 45, 3: 40, rubric: 1, sop: sopWant.length + 12, 4: 10 };
  if (prev) { var pwc = (prev.checks || []).filter(function (x) { return /^PW-/.test(x.id); }).length + (prev.frames || []).filter(function (x) { return /^(Playwright|Device|Dark|High contrast|Print|Language|Clock|Safari|Firefox)/.test(x.caption); }).length; if (pwc > 5) exp.pw = pwc; }
  if (prev) [1, 2, 3, 4].forEach(function (n) { var c = (prev.checks || []).filter(function (x) { return x.stage === n && !/^PW-/.test(x.id); }).length + (prev.frames || []).filter(function (x) { return x.stage === n; }).length; if (c > 5) exp[n] = c; });
  R.setPlan(order, { 1: 4, 2: 30, pw: 26, 3: 24, rubric: 22, sop: 12, 4: 4 }, exp); ctx.recordedDir = path.join(runsRoot, k, 'recorded'); R.emit({ type: 'plan', order: order });
  var STAGE_NAMES = { 1: 'Static code audit', 2: 'Runtime and visual audit', 3: 'Stress and negative testing', 4: 'Regression and release decision' };
  async function step(n, fn) {
    if (signal.stopped) { R.stage(n, 'skipped', 'Stopped'); return; }
    if (stages.indexOf(n) < 0) { R.stage(n, 'skipped', 'Not selected'); R.check('S' + n + '-SKIP', n, 'Stage', 'Stage ' + n + ': ' + STAGE_NAMES[n], 'Not Tested', 'Stage not selected for this run'); return; }
    R.stage(n, 'running', STAGE_NAMES[n]); R.enter(n); var t0 = Date.now();
    try { await fn(); R.leave(n); R.stage(n, 'done', Math.round((Date.now() - t0) / 1000) + ' s'); }
    catch (e) { R.log('Stage ' + n + ' stopped: ' + e.message); R.check('S' + n + '-BLOCKED', n, 'Stage', 'Stage ' + n + ' could not finish', 'Blocked', e.message.split('\n')[0]); R.issue({ check: 'S' + n + '-BLOCKED', stage: n, category: 'Failure scenarios', type: 'Blocked test', title: 'Stage ' + n + ' blocked: ' + e.message.split('\n')[0].slice(0, 120), where: entry, severity: n === 2 ? 'P1' : 'P2', expected: 'Stage completes', actual: e.message.split('\n')[0], recommendation: 'Fix the cause and re-run; tests that did not run are not passes.' }); R.stage(n, 'blocked', e.message.split('\n')[0]); }
  };
  try {
    await step(1, async function () { var r1 = await stage1(R, copy, files); ctx.ext = r1.ext; });
    await step(2, async function () { await stage2(R, ctx); });
    if (ctx.loadedRel) { var un = R.issues.filter(function (i) { return i.check === 'S1-PKG-UNREF'; })[0]; if (un && un.files) { var stillUn = un.files.filter(function (f) { return ctx.loadedRel.indexOf(f) < 0; }); var ck = R.checks.filter(function (c) { return c.id === 'S1-PKG-UNREF'; })[0];
      if (!stillUn.length) { R.issues.splice(R.issues.indexOf(un), 1); R.emit({ type: 'unissue', id: un.id }); R.check('S1-PKG-UNREF', 1, ck.area, ck.title, 'Pass', un.files.length + ' files without a literal path were all loaded at runtime (Stage 2 network log)'); }
      else { un.title = stillUn.length + ' file(s) never referenced and never loaded during the simulation'; un.where = stillUn.slice(0, 8).join(', '); un.actual = 'Not requested by any screen the simulation reached (may still be used by screens it did not reach)'; R.check('S1-PKG-UNREF', 1, ck.area, ck.title, 'Fail', stillUn.length + ' never loaded: ' + stillUn.slice(0, 6).join(', ')); } } } /* runtime evidence settles a static suspicion */
    if (usePw && !signal.stopped && ctx.br) { R.stage('pw', 'running', 'Playwright suite'); R.enter('pw'); var tp = Date.now();
      try { await pwsuite(R, ctx, runDir, signal); R.leave('pw'); R.stage('pw', 'done', Math.round((Date.now() - tp) / 1000) + ' s'); }
      catch (e) { R.log('Playwright suite stopped: ' + e.message); R.check('PW-BLOCKED', 2, 'Playwright', 'Playwright suite could not finish', 'Blocked', e.message.split('\n')[0]); R.stage('pw', 'blocked', e.message.split('\n')[0]); } }
    else if (stages.indexOf(2) >= 0 && opts.playwright !== false && !ctx.br) R.stage('pw', 'skipped', 'Stage 2 did not start a browser');
    else R.stage('pw', 'skipped', 'Not selected');
    await step(3, async function () { await stage3(R, ctx); });
    if (ctx.ulipsu && opts.rubric !== false && fs.existsSync(RUBRIC_AUDIT) && !signal.stopped) {
      R.stage('rubric', 'running', 'Ulipsu ASK v1.2 rubric (34 lines)'); R.enter('rubric'); R.action('Project rubric: wrong, hint and reveal screens, PDF, SCORM, resume, slow network'); R.log('Ulipsu project: running the 34-line project rubric (wrong/hint/reveal screens, PDF, SCORM, resume, slow network). This takes a few minutes.');
      await new Promise(function (res) { var p = cp.spawn(process.execPath, [RUBRIC_AUDIT, copy], { cwd: path.dirname(RUBRIC_AUDIT) }); signal.child = p; p.stdout.on('data', function (d) { String(d).split(/\r?\n/).forEach(function (l) { if (/^\s+(PASS|FAIL) /.test(l)) R.log('rubric ' + l.trim()); }); }); p.on('close', res); });
      var aj = path.join(path.dirname(copy), 'qc_' + path.basename(copy), 'audit.json');
      if (fs.existsSync(aj)) { var A = JSON.parse(fs.readFileSync(aj, 'utf8')), sg = { A: 1, B: 1, C: 2, D: 2, E: 2, F: 2, G: 3, H: 3, I: 3 }, area = { A: 'Project rubric: package', B: 'Project rubric: uniqueness', C: 'Project rubric: fit', D: 'Project rubric: devices', E: 'Project rubric: scoring', F: 'Project rubric: PDF report', G: 'Project rubric: LMS and resume', H: 'Project rubric: voice', I: 'Project rubric: words' };
        A.lines.forEach(function (l) { var L = l.id[0], notRun = !l.ok && l.fails.length === 1 && /^not checked/.test(l.fails[0]); R.check('RUBRIC-' + l.id, sg[L], area[L], 'Rubric ' + l.id + ' (' + l.pts + ' pts)', notRun ? 'N/A' : l.ok ? 'Pass' : 'Fail', notRun ? 'Not applicable outside the published site (covered by this tool\'s own screen-size checks)' : l.ok ? l.notes.slice(0, 2).join('; ') : l.fails.slice(0, 3).join('; '));
          if (!l.ok && !notRun) R.issue({ check: 'RUBRIC-' + l.id, stage: sg[L], category: { A: 'Deployment/documentation', B: 'Code maintainability', C: 'Visual alignment', D: 'Visual alignment', E: 'Functional workflows', F: 'Functional workflows', G: 'Data persistence', H: 'Functional workflows', I: 'Input validation' }[L], title: 'Rubric ' + l.id + ': ' + l.fails[0].slice(0, 100), where: 'project rubric', severity: /^(E|G|A4|A5)/.test(l.id) ? 'P1' : 'P2', steps: 'tools/audit.js (project rubric)', expected: 'Rubric line passes', actual: l.fails.join('; ').slice(0, 400), recommendation: 'See qc_<project>/AUDIT.md' }); });
        var qd = path.dirname(aj); fs.readdirSync(qd).filter(function (f) { return /^audit_(cert|report|index|vp)/.test(f); }).slice(0, 30).forEach(function (f) { var dst = path.join(runDir, 'rubric', f); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(path.join(qd, f), dst); });
        R.log('Rubric score ' + A.score + '/100, ' + (A.ready ? 'READY' : 'NOT READY')); R.leave('rubric'); R.stage('rubric', 'done', A.score + '/100'); }
      else R.stage('rubric', 'blocked', 'Rubric audit did not produce a result');
    }
    if (sopWant.length && !signal.stopped) { R.stage('sop', 'running', 'Digital Project SOP v2.2'); R.enter('sop'); var ts = Date.now();
      try { await sop(R, ctx, sopWant, runDir, signal); R.leave('sop'); R.stage('sop', 'done', Math.round((Date.now() - ts) / 1000) + ' s'); }
      catch (e) { R.log('SOP check stopped: ' + e.message); R.check('SOP-BLOCKED', 2, 'SOP', 'SOP check could not finish', 'Blocked', String(e.message).split('\n')[0]); R.stage('sop', 'blocked', String(e.message).split('\n')[0]); } }
    else R.stage('sop', 'skipped', 'Not selected');
    await step(4, async function () { await stage4(R, ctx); });
  } finally { try { if (ctx.br) await ctx.br.close(); } catch (e) {} srv.close(); }
  if (!ctx.decision) ctx.decision = { decision: 'Not Ready', why: 'Stage 4 did not run, so no release decision was made' };
  if (ctx.fixLog && ctx.regression) { var tgt = {}; (ctx.fixLog.actions || []).forEach(function (a) { a.issues.forEach(function (id) { tgt[id] = 1; }); }); ctx.fixLog.verified = ctx.regression.fixed.filter(function (f) { return tgt[f.id]; }); ctx.fixLog.notSeen = ctx.regression.fixed.filter(function (f) { return !tgt[f.id]; }); ctx.fixLog.stillFailing = (ctx.fixLog.actions || []).reduce(function (a, x) { return a.concat(x.issues); }, []).filter(function (id) { return !ctx.regression.fixed.some(function (f) { return f.id === id; }); }); } /* only issues the tool changed count as fixed and verified */
  R.action('Writing the report'); R.finished = new Date().toISOString(); var res = report.write(R, ctx, runDir); R.emit({ type: 'progress', pct: 100, label: 'Finished', elapsed: Math.round((Date.now() - R.plan.t0) / 1000), eta: 0 }); core.LIVE.R = null;
  fs.writeFileSync(path.join(runsRoot, k, 'latest.json'), JSON.stringify({ stamp: stamp, folder: folder })); fs.writeFileSync(path.join(runsRoot, k, 'folder.txt'), zipPath || folder);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (e) {}
  if (zipPath) { var zr = folder; while (zr && path.basename(zr).indexOf('qcsim_zip_') !== 0 && path.dirname(zr) !== zr) zr = path.dirname(zr); if (zr && path.basename(zr).indexOf('qcsim_zip_') === 0) try { fs.rmSync(zr, { recursive: true, force: true }); } catch (e) {} } /* the extracted ZIP is temporary */
  R.emit({ type: 'done', decision: ctx.decision, summary: res.summary, report: '/runs/' + k + '/' + stamp + '/report.html', pw: ctx.pw || null, csv: '/runs/' + k + '/' + stamp + '/issues.csv', json: '/runs/' + k + '/' + stamp + '/results.json', counts: { checks: R.checks.length, issues: R.issues.length, frames: R.frames.length }, run: k + '/' + stamp, folder: zipPath || folder, fixLog: ctx.fixLog, regression: ctx.regression ? { fixed: ctx.regression.fixed, still: ctx.regression.still, fresh: ctx.regression.fresh } : null });
  res.run = k + '/' + stamp; res.regression = ctx.regression;
  return res;
};
module.exports.key = key; module.exports.findEntry = findEntry;
