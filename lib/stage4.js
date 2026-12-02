/* Stage 4: post-correction regression and release decision.
   Compares this run with the previous run of the same folder (files changed, issues fixed/new/still open, performance, screenshots),
   tests a clean extraction and hosting under a sub-path, then decides Ready / Conditionally Ready / Not Ready. */
var fs = require('fs'), path = require('path'), os = require('os'), core = require('./core'), s2 = require('./stage2');
var sharp = null; try { sharp = require('sharp'); } catch (e) {}

async function diffImg(a, b) { if (!sharp) return null; try { var A = await sharp(a).resize(320, 180, { fit: 'fill' }).raw().toBuffer(), B = await sharp(b).resize(320, 180, { fit: 'fill' }).raw().toBuffer(); var n = 0; for (var i = 0; i < A.length; i += 3) { if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 60) n++; } return n / (A.length / 3); } catch (e) { return null; } }

module.exports = async function stage4(R, ctx) {
  var S = 4, A = function (id, area, title, status, detail) { return R.check(id, S, area, title, status, detail); };
  var prev = ctx.previous, files = ctx.fileHashes;
  /* ---------- 4A correction verification against the previous run ---------- */
  if (!prev) { ['S4-A-CHANGED', 'S4-A-RETEST', 'S4-A-REGRESS', 'S4-A-VISUAL', 'S4-A-PERF'].forEach(function (id, i) { A(id, 'Correction verification', ['Changed files compared with the baseline', 'Every earlier defect retested', 'No new defects introduced', 'Screenshots compared with the baseline', 'Performance compared with the baseline'][i], 'N/A', 'First run of this folder: this run becomes the baseline'); }); ctx.regression = null; }
  else {
    var ph = prev.fileHashes || {}, changed = Object.keys(files).filter(function (k) { return ph[k] && ph[k] !== files[k]; }), added = Object.keys(files).filter(function (k) { return !ph[k]; }), removed = Object.keys(ph).filter(function (k) { return !files[k]; });
    A('S4-A-CHANGED', 'Correction verification', 'Changed files compared with the baseline (' + prev.started.slice(0, 16).replace('T', ' ') + ')', 'Pass', changed.length + ' changed, ' + added.length + ' added, ' + removed.length + ' removed' + (changed.length ? ': ' + changed.slice(0, 8).join(', ') : ''));
    var now = {}; R.issues.forEach(function (i) { now[i.fingerprint] = i; }); var was = {}; (prev.issues || []).forEach(function (i) { was[i.fingerprint] = i; });
    var both = [1, 2, 3, 4].filter(function (n) { return (prev.stagesRun || [1, 2, 3, 4]).indexOf(n) >= 0 && (ctx.stagesRun || []).indexOf(n) >= 0; }); /* compare only stages that both runs executed */
    var fixed = (prev.issues || []).filter(function (i) { return !now[i.fingerprint] && both.indexOf(i.stage) >= 0; }), still = R.issues.filter(function (i) { return was[i.fingerprint]; }), fresh = R.issues.filter(function (i) { return !was[i.fingerprint] && both.indexOf(i.stage) >= 0; }), unc = R.issues.filter(function (i) { return !was[i.fingerprint] && both.indexOf(i.stage) < 0; });
    unc.forEach(function (i) { i.retest = 'First run of this stage (no baseline)'; });
    still.forEach(function (i) { i.retest = 'Retested: still failing (reopened)'; i.status = 'Open'; }); fresh.forEach(function (i) { i.retest = 'New since the baseline'; });
    A('S4-A-RETEST', 'Correction verification', 'Every earlier defect retested with the same steps', 'Pass', (prev.issues || []).length + ' earlier issues: ' + fixed.length + ' verified fixed, ' + still.length + ' still open');
    var freshBad = fresh.filter(function (i) { return /P0|P1|P2/.test(i.severity); });
    A('S4-A-REGRESS', 'Regression coverage', 'No new P0-P2 defects since the baseline', freshBad.length ? 'Fail' : 'Pass', fresh.length + ' new issue(s), ' + freshBad.length + ' at P0-P2' + (freshBad.length ? ': ' + freshBad.slice(0, 3).map(function (i) { return i.id + ' ' + i.title.slice(0, 50); }).join('; ') : ''));
    var vis = [], pairs = 0, seenN = {}; for (var i = 0; i < R.frames.length; i++) { var f = R.frames[i], nth = seenN[f.caption] = (seenN[f.caption] || 0) + 1, pf = (prev.frames || []).filter(function (q) { return q.caption === f.caption; })[nth - 1]; /* same title and same position */ if (!pf) continue; var a = path.join(ctx.framesDir, f.file), b = path.join(prev.framesDir || '', pf.file); if (!fs.existsSync(b)) continue; pairs++; var d = await diffImg(a, b); if (d !== null && d > 0.02) vis.push(f.caption + ' (' + Math.round(d * 100) + '% changed)'); }
    A('S4-A-VISUAL', 'Regression coverage', 'Screenshots compared with the baseline (changes need a human look)', pairs ? (vis.length ? 'Fail' : 'Pass') : 'Not Tested', pairs + ' pairs compared; ' + vis.length + ' changed' + (vis.length ? ': ' + vis.slice(0, 5).join(', ') : ''));
    if (vis.length) R.issue({ check: 'S4-A-VISUAL', stage: S, category: 'Regression testing', type: 'Manual verification', title: vis.length + ' screen(s) look different from the baseline', where: vis.slice(0, 4).join(', '), severity: 'P4', steps: 'Compare with the previous run screenshots', expected: 'Only approved changes', actual: vis.length + ' changed screens', recommendation: 'Look at each; accept intended changes.' });
    var pp = prev.perf || {}, cp = ctx.perf || {}, slower = pp.load && cp.load > pp.load * 1.3 + 200;
    A('S4-A-PERF', 'Regression coverage', 'Performance not worse than the baseline (load within +30%)', slower ? 'Fail' : 'Pass', 'load ' + (pp.load || '?') + ' -> ' + (cp.load || '?') + ' ms, LCP ' + (pp.lcp || '?') + ' -> ' + (cp.lcp || '?') + ' ms, bytes ' + Math.round((pp.bytes || 0) / 1024) + ' -> ' + Math.round((cp.bytes || 0) / 1024) + ' KB');
    if (slower) R.issue({ check: 'S4-A-PERF', stage: S, category: 'Performance', title: 'Load is slower than the baseline (' + pp.load + ' -> ' + cp.load + ' ms)', where: ctx.entry, severity: 'P3', steps: 'Load at 1366x768', expected: 'Within 30% of the baseline', actual: cp.load + ' ms', recommendation: 'Check what grew.' });
    ctx.regression = { fixed: fixed.map(function (i) { return { id: i.id, title: i.title, severity: i.severity }; }), still: still.length, fresh: fresh.length, changed: changed, added: added, removed: removed, visual: vis };
  }
  /* ---------- 4A release package ---------- */
  if (!ctx.br) { var pw = require('playwright-core'); ctx.br = await pw.chromium.launch({ executablePath: ctx.browser, headless: true }); } /* Stage 4 can run without Stage 2 */
  var tmp = path.join(os.tmpdir(), 'qcsim_clean_' + Date.now()), sub = path.join(tmp, 'site', 'pkg'); core.copyDir(ctx.copy, sub);
  var srv = await core.serve(path.join(tmp, 'site')), pg = await s2.newPage(ctx.br, { width: 1366, height: 768 }); await s2.ready(pg, srv.base + 'pkg/' + ctx.entry).catch(function () {});
  var miss = srv.log.filter(function (l) { return l.status === 404 && !/\/favicon\.ico$/.test(l.url); }).map(function (l) { return l.url; }), txt = await pg.evaluate(function () { return (document.body && document.body.innerText || '').trim().length; }).catch(function () { return 0; });
  A('S4-A-CLEAN', 'Release package', 'Clean extraction hosted under a sub-folder (like GitHub Pages /repo/) loads every file', miss.length || !txt ? 'Fail' : 'Pass', miss.length ? miss.length + ' files not found: ' + miss.slice(0, 4).join(', ') : 'no missing files; ' + pg.qcErrors.length + ' console errors');
  if (miss.length) R.issue({ check: 'S4-A-CLEAN', stage: S, category: 'Deployment/documentation', title: 'Files not found when hosted under a sub-folder (root-absolute paths)', where: miss.slice(0, 4).join(', '), severity: 'P1', steps: 'Host the package at /pkg/ and open it', expected: 'All files load', actual: miss.length + ' 404s', recommendation: 'Use relative paths (no leading /).' });
  await pg.ctxRef.close(); srv.close(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  A('S4-A-DOCS', 'Release package', 'Documentation, backup, rollback and release notes current', 'Not Tested', 'Needs a human: check README/release notes match this version');
  /* ---------- 4B decision ---------- */
  var open = R.issues.filter(function (i) { return i.status === 'Open'; }), p0 = open.filter(function (i) { return i.severity === 'P0'; }), p1 = open.filter(function (i) { return i.severity === 'P1'; }), p2 = open.filter(function (i) { return i.severity === 'P2'; });
  var critical = R.checks.filter(function (c) { return c.status === 'Blocked' && /SYNTAX|FLOW|CONSOLE|CALC|PERSIST/.test(c.id); });
  var decision = p0.length || p1.length || critical.length ? 'Not Ready' : p2.length ? 'Conditionally Ready' : 'Ready';
  var notRun = [2, 3].filter(function (n) { return (ctx.stagesRun || []).indexOf(n) < 0; }); /* readiness is never claimed when runtime or stress tests were not executed */
  if (notRun.length && decision !== 'Not Ready') decision = 'Not Ready';
  var why = notRun.length && !(p0.length || p1.length) ? 'Stage ' + notRun.join(' and ') + ' not run, so readiness cannot be claimed' + (p2.length ? ' (' + p2.length + ' P2 open)' : ' (no P0-P2 issues in the stages that ran)') : p0.length || p1.length ? (p0.length + ' P0 and ' + p1.length + ' P1 defect(s) open') : critical.length ? critical.length + ' critical test(s) blocked' : p2.length ? p2.length + ' P2 issue(s) open: release only with documented acceptance' : 'No P0-P2 issues; required tests executed and passed';
  A('S4-B-DECISION', 'Release decision', 'Release decision', decision === 'Ready' ? 'Pass' : 'Fail', decision + ': ' + why);
  ctx.decision = { decision: decision, why: why, p0: p0.length, p1: p1.length, p2: p2.length };
};
