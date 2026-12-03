/* QC Simulator UI: pick a folder (or ZIP, or a folder of projects), run, watch the progress bar and the live test browser,
   read issues and checks as they arrive, then choose whether to create a Word document. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); }, $$ = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function base(p) { return String(p || '').split(/[\\/]/).filter(Boolean).pop() || p; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function fmt(s) { if (s == null) return ''; s = Math.max(0, Math.round(s)); return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s'; }
  var SEV = ['P0', 'P1', 'P2', 'P3', 'P4'], STN = { 1: 'Static code audit', 2: 'Runtime and visual audit', 3: 'Stress and negative testing', 4: 'Regression and release' };
  var st = { running: false, url: '', issues: [], checks: {}, frames: [], sel: -1, live: true, batch: null, lastRun: null, t0: 0, folderInfo: null }, tick = null;

  /* ---------- folder ---------- */
  var inspT = null;
  function inspect() { var f = $('#folder').value.trim(); clearTimeout(inspT); if (!f) { $('#run').disabled = true; return; }
    inspT = setTimeout(function () { fetch('/api/inspect?folder=' + encodeURIComponent(f)).then(function (r) { return r.json(); }).then(function (j) { st.folderInfo = j;
      if (!j.ok) { $('#info').innerHTML = '<span class="err">' + esc(j.error) + '</span>'; $('#run').disabled = true; $('#histCard').hidden = true; $('#allRow').hidden = true; return; }
      var n = (j.projects || []).length; $('#pwRecord').disabled = !!j.zip || st.running; pwList();
      $('#info').innerHTML = (j.zip ? '<span class="tag">ZIP package</span>' : j.ulipsu ? '<span class="tag">Ulipsu digital project</span>' : j.entry ? '<span class="tag">HTML/CSS/JS site</span>' : '') + (n ? '<span class="tag">' + n + ' project(s) inside</span>' : '') + (j.entry ? 'Entry <b>' + esc(j.entry) + '</b>, ' + j.files + ' files, ' + j.mb + ' MB' : n ? 'No page at the top level; the projects inside can be tested together.' : '<span class="err">No HTML page found here.</span>');
      $('#allRow').hidden = !n; if (n && !j.entry) { $('#all').checked = true; $('#all').disabled = true; $('#allTxt').textContent = 'Test all ' + n + ' projects in this folder, one after another'; } else { $('#all').disabled = false; $('#allTxt').textContent = 'Also test the ' + n + ' project(s) inside, one after another'; if (!n) $('#all').checked = false; }
      $('#rubricRow').hidden = !(j.ulipsu || n); $('#run').disabled = st.running || !(j.entry || n); store('qcsim.folder', f); label();
      $('#histCard').hidden = !j.history.length; $('#hist').innerHTML = j.history.map(function (h) { return '<li><a href="' + h.report + '" target="_blank" rel="noopener"><span>' + esc(h.started.replace('T', ' ').slice(0, 16)) + '</span><span class="chip ' + (h.decision === 'Ready' ? 's-Pass' : h.decision === 'Not Ready' ? 's-Fail' : 's-Blocked') + '">' + esc(h.decision) + '</span><span>' + h.issues + ' issues</span></a></li>'; }).join('');
    }); }, 250); }
  function label() { var j = st.folderInfo || {}, n = (j.projects || []).length; $('#run').textContent = st.running ? 'Running...' : $('#all').checked && n ? 'Run QC on ' + (n + (j.entry ? 1 : 0)) + ' projects' : 'Run QC simulation'; }
  $('#folder').addEventListener('input', inspect); $('#all').addEventListener('change', label);
  $('#browse').addEventListener('click', function () { var b = $('#browse'); b.disabled = true; b.textContent = 'Choose in the window...'; fetch('/api/browse').then(function (r) { return r.json(); }).then(function (j) { if (j.folder) { $('#folder').value = j.folder; inspect(); } }).finally(function () { b.disabled = false; b.textContent = 'Browse'; }); });
  fetch('/api/suggest').then(function (r) { return r.json(); }).then(function (j) { $('#sugg').innerHTML = j.folders.map(function (f) { return '<option value="' + esc(f) + '">'; }).join(''); });
  var lastF = store('qcsim.folder'); if (lastF) { $('#folder').value = lastF; inspect(); }
  var af = store('qcsim.askfix'); if (af === '0') $('#askFix').checked = false; $('#askFix').addEventListener('change', function () { store('qcsim.askfix', this.checked ? '1' : '0'); });
  var ad = store('qcsim.askdoc'); if (ad === '0') $('#askDoc').checked = false; $('#askDoc').addEventListener('change', function () { store('qcsim.askdoc', this.checked ? '1' : '0'); });

  /* ---------- run ---------- */
  $('#run').addEventListener('click', function () { var stages = $$('input[name=st]:checked').map(function (i) { return +i.value; }); if (!stages.length) { alert('Pick at least one stage.'); return; }
    var j = st.folderInfo || {}, all = $('#all').checked && (j.projects || []).length; resetAll(); setRunning(true);
    fetch('/api/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ folder: $('#folder').value.trim(), stages: stages, rubric: $('#rubric').checked, playwright: $('#pwOpt').checked, all: !!all, includeSelf: !!j.entry }) }).then(function (r) { return r.json(); }).then(function (j2) { if (j2.error) { log('Error: ' + j2.error); setRunning(false); } }); });
  $('#stop').addEventListener('click', function () { fetch('/api/stop', { method: 'POST' }); $('#stop').disabled = true; });
  function setRunning(on) { st.running = on; $('#run').disabled = on || !$('#folder').value.trim(); label(); $('#stop').hidden = !on; $('#stop').disabled = false; $('#browse').disabled = on; $('#folder').disabled = on;
    $('#pbar').classList.toggle('run', on); clearInterval(tick); if (on) { st.t0 = st.t0 || Date.now(); tick = setInterval(function () { $('#elapsed').textContent = fmt((Date.now() - st.t0) / 1000); }, 1000); } else { $('#badge').hidden = true; } }
  function resetAll() { st.batch = null; st.t0 = Date.now(); $('#batchCard').hidden = true; $('#batchNow').hidden = true; resetRun(); }
  function resetRun() { st.issues = []; st.checks = {}; st.frames = []; st.sel = -1; st.live = true; $('#issues').innerHTML = '<p class="mut">Issues appear here as they are found.</p>'; $('#checks').innerHTML = ''; $('#strip').innerHTML = ''; $('#decision').hidden = true; $('#counts').innerHTML = ''; $('#nIss').textContent = '0'; $('#nChk').textContent = '0';
    $('#ph').hidden = false; $('#ph').textContent = 'Starting the test browser...'; $('#liveimg').hidden = true; $('#ov').hidden = true; $('#tolive').hidden = true; setBar(0, 'Starting', null); $('#pbar').classList.remove('ok', 'bad');
    $$('#pipeline li').forEach(function (li) { li.className = ''; li.querySelector('em').textContent = 'waiting'; }); }
  function log(m) { var l = $('#log'); l.textContent += new Date().toLocaleTimeString() + '  ' + m + '\n'; if (l.textContent.length > 200000) l.textContent = l.textContent.slice(-150000); l.scrollTop = l.scrollHeight; }

  /* ---------- progress bar ---------- */
  function setBar(pct, text, eta) { var b = st.batch, shown = b ? (b.index * 100 + pct) / b.total : pct; shown = Math.max(0, Math.min(100, shown));
    $('#pfill').style.width = shown + '%'; $('#ppct').textContent = Math.floor(shown) + '%' + (b ? '  (project ' + (b.index + 1) + ' of ' + b.total + ': ' + Math.floor(pct) + '%)' : ''); $('#pbar').setAttribute('aria-valuenow', Math.floor(shown));
    if (text != null) $('#plabel').textContent = text; $('#peta').textContent = eta != null && pct < 100 ? 'about ' + fmt(b ? eta + (b.total - b.index - 1) * (b.avg || eta / Math.max(0.01, 1 - pct / 100)) : eta) + ' left' : ''; }

  /* ---------- live view ---------- */
  function showLive() { st.live = true; st.sel = -1; $('#tolive').hidden = true; $$('#strip button').forEach(function (b) { b.classList.remove('on'); }); if (st.lastLive) paintLive(st.lastLive); }
  function paintLive(e) { var im = $('#liveimg'); im.src = 'data:image/jpeg;base64,' + e.data; im.hidden = false; $('#ph').hidden = true; $('#badge').hidden = !st.running; if (e.caption) { $('#ov').hidden = false; $('#ov').textContent = e.caption; } $('#cap').textContent = 'Live: what the test browser is doing now'; }
  $('#tolive').addEventListener('click', showLive);

  /* ---------- events ---------- */
  function connect() { var es = new EventSource('/api/events'); es.onopen = function () { $('#conn').textContent = 'Connected'; $('#conn').className = 'conn on'; }; es.onerror = function () { $('#conn').textContent = 'Reconnecting'; $('#conn').className = 'conn'; };
    es.onmessage = function (m) { handle(JSON.parse(m.data)); }; }
  var renderT = null; function later() { clearTimeout(renderT); renderT = setTimeout(function () { renderIssues(); renderChecks(); renderCounts(); }, 200); }
  function handle(e) {
    switch (e.type) {
      case 'batch': st.batch = { list: e.list, total: e.list.length, index: 0, results: [], t: e.t }; if (!st.running) { st.t0 = e.t; setRunning(true); } $('#batchCard').hidden = false; $('#batchTitle').textContent = 'All projects (' + e.list.length + ')'; renderBatch(); break;
      case 'batchitem': if (st.batch) { if (e.index > 0) st.batch.avg = (e.t - st.batch.t) / 1000 / e.index; st.batch.index = e.index; $('#batchNow').hidden = false; $('#batchNow').textContent = 'Project ' + (e.index + 1) + ' of ' + e.total + ': ' + base(e.folder); renderBatch(); } break;
      case 'start': if (!st.running) { st.t0 = e.t; setRunning(true); } resetRun(); st.url = e.url; st.folder = e.folder; log('Run started on ' + e.folder + ' (entry ' + e.entry + ')'); if (!st.batch && $('#folder').value.trim() !== e.folder) $('#folder').value = e.folder; break;
      case 'plan': $('[data-s=rubric]').hidden = e.order.indexOf('rubric') < 0; break;
      case 'progress': setBar(e.pct, e.label || null, e.eta); break;
      case 'action': $('#plabel').textContent = e.text; break;
      case 'stage': var li = $('#pipeline li[data-s="' + e.stage + '"]'); if (li) { li.className = e.status; li.querySelector('em').textContent = e.status === 'running' ? 'running' : e.status + (e.note ? ' (' + e.note + ')' : ''); if (e.stage === 'rubric') li.hidden = false; } break;
      case 'log': log(e.msg); break;
      case 'live': st.lastLive = e; if (st.live) paintLive(e); break;
      case 'check': st.checks[e.check.id] = e.check; later(); break;
      case 'issue': st.issues.push(e.issue); later(); break;
      case 'unissue': st.issues = st.issues.filter(function (i) { return i.id !== e.id; }); later(); break;
      case 'frame': addFrame(e.frame); break;
      case 'error': log('ERROR: ' + e.msg); if (!e.soft) setRunning(false); break;
      case 'done': done(e); break;
      case 'batchdone': batchDone(e); break;
      case 'fixed': log('Fixes applied to ' + base(e.folder) + ': ' + e.log.length + ' change(s)'); break;
      case 'fixdone': fixDone(e); break;
      case 'pwstatus': pwShow(e.status); log(e.installed ? 'Browser engines installed.' : 'Engine install finished with problems; see the log.'); break;
      case 'recorded': log(e.msg); $('#pwRecord').disabled = false; $('#pwRecord').textContent = 'Record a test'; pwList(); break;
      case 'idle': setRunning(false); $('#pbar').classList.remove('run'); break;
    }
  }
  function addFrame(f) { st.frames.push(f); var i = st.frames.length - 1, b = document.createElement('button'); b.type = 'button'; b.title = f.caption; b.innerHTML = '<img loading="lazy" src="' + st.url + 'frames/' + encodeURIComponent(f.file) + '" alt="' + esc(f.caption) + '">'; b.addEventListener('click', function () { show(i); }); var sp = $('#strip'); sp.appendChild(b); if (st.live) sp.scrollLeft = sp.scrollWidth; }
  function show(i) { var f = st.frames[i]; if (!f) return; st.live = false; st.sel = i; var im = $('#liveimg'); im.src = st.url + 'frames/' + encodeURIComponent(f.file); im.hidden = false; $('#ph').hidden = true; $('#badge').hidden = true; $('#ov').hidden = false; $('#ov').textContent = 'Step ' + (i + 1) + ' of ' + st.frames.length + ' (stage ' + f.stage + '): ' + f.caption; $('#tolive').hidden = !st.running; $('#cap').textContent = 'Saved step screenshot'; $$('#strip button').forEach(function (b, k) { b.classList.toggle('on', k === i); }); }
  $('#screen').addEventListener('click', function (ev) { if (ev.target.closest('button')) return; var im = $('#liveimg'); if (im.hidden) return; $('#vimg').src = im.src; $('#vcap').textContent = $('#ov').textContent; $('#viewer').hidden = false; $('#vclose').focus(); });
  $('#vclose').addEventListener('click', function () { $('#viewer').hidden = true; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { $('#viewer').hidden = true; if (!$('#docAsk').hidden) closeAsk(); if (!$('#fixAsk').hidden) $('#fixNo').click(); } });

  /* ---------- results ---------- */
  function renderCounts() { var c = {}; SEV.forEach(function (s) { c[s] = 0; }); st.issues.forEach(function (i) { if (i.status !== 'Verified') c[i.severity]++; }); var k = {}; Object.keys(st.checks).forEach(function (id) { var s = st.checks[id].status; k[s] = (k[s] || 0) + 1; });
    $('#counts').innerHTML = SEV.map(function (s) { return '<span class="chip ' + s + '">' + s + ' ' + c[s] + '</span>'; }).join('') + ['Pass', 'Fail', 'N/A', 'Blocked', 'Not Tested'].filter(function (s) { return k[s]; }).map(function (s) { return '<span class="chip s-' + s.replace(/[^A-Za-z]/g, '') + '">' + k[s] + ' ' + s + '</span>'; }).join('');
    $('#nIss').textContent = st.issues.length; $('#nChk').textContent = Object.keys(st.checks).length; }
  function evLink(e) { return /\.jpg$/.test(e) ? '<a href="' + st.url + 'frames/' + encodeURIComponent(e) + '" target="_blank" rel="noopener">' + esc(e) + (/_marked/.test(e) ? ' (marked)' : '') + '</a>' : esc(e); }
  function renderIssues() { var q = $('#q').value.toLowerCase(), fs = $('#fsev').value, fst = $('#fst').value;
    var list = st.issues.filter(function (i) { return (!fs || i.severity === fs) && (!fst || String(i.stage) === fst) && (!q || (i.title + i.where + i.category + i.actual).toLowerCase().indexOf(q) >= 0); }).sort(function (a, b) { return SEV.indexOf(a.severity) - SEV.indexOf(b.severity) || a.stage - b.stage; });
    $('#issues').innerHTML = list.length ? list.map(function (i) { var ev = (i.evidence || []).filter(function (e) { return /\.jpg$/.test(e); })[0];
      return '<article class="iss"><header><span class="chip ' + i.severity + '">' + i.severity + '</span><h3>' + esc(i.title) + (i.count > 1 ? ' <span class="mut">(x' + i.count + ')</span>' : '') + '</h3><span class="meta">' + i.id + ' | Stage ' + i.stage + ' | ' + esc(i.category) + ' | ' + esc(i.type) + '</span></header><div class="meta">' + esc(i.where) + '</div>' +
      '<details><summary>Details, screenshot and fix</summary>' + (ev ? '<a href="' + st.url + 'frames/' + encodeURIComponent(ev) + '" target="_blank" rel="noopener"><img class="evimg" loading="lazy" src="' + st.url + 'frames/' + encodeURIComponent(ev) + '" alt="Screenshot for ' + esc(i.id) + '"></a>' : '') + '<dl><dt>Expected</dt><dd>' + esc(i.expected) + '</dd><dt>Actual</dt><dd>' + esc(i.actual) + '</dd><dt>Steps</dt><dd>' + esc(i.steps) + '</dd><dt>Environment</dt><dd>' + esc(i.environment) + '</dd><dt>Recommendation</dt><dd>' + esc(i.recommendation) + '</dd><dt>Status</dt><dd>' + esc(i.status) + ' (' + esc(i.retest) + ')</dd>' + (i.evidence && i.evidence.length ? '<dt>Evidence</dt><dd>' + i.evidence.map(evLink).join(', ') + '</dd>' : '') + '</dl>' + edBtn(i) + '</details></article>'; }).join('') : '<p class="mut">' + (st.issues.length ? 'No issues match the filter.' : 'No issues yet.') + '</p>'; }
  function edBtn(i) { if (i.stage < 2 || /\.zip$/i.test(st.folder || '')) return ''; var vp = (/(\d{3,4})x(\d{3,4})/.exec(i.environment + ' ' + i.where) || [])[0], w = /(\d{3,4})px/.exec(i.environment + ' ' + i.where); if (!vp && w) vp = w[1] + 'x' + (+w[1] < 700 ? 812 : 768); var page = /([\w\/.-]+\.html?)/i.exec(i.where); return '<button class="btn issbtn" type="button" data-folder="' + esc(st.folder || '') + '" data-vp="' + esc(vp || '') + '" data-page="' + esc(page ? page[1] : '') + '">Fix it in the visual editor</button>'; }
  function renderChecks() { var by = {}; Object.keys(st.checks).forEach(function (id) { var c = st.checks[id]; (by[c.stage] = by[c.stage] || []).push(c); });
    $('#checks').innerHTML = Object.keys(by).sort().map(function (s) { return '<h3>Stage ' + s + ': ' + STN[s] + '</h3><table class="ck"><tr><th>Result</th><th>Check</th><th>Details</th></tr>' + by[s].map(function (c) { return '<tr><td><span class="chip s-' + c.status.replace(/[^A-Za-z]/g, '') + '">' + esc(c.status) + '</span></td><td>' + esc(c.title) + '<div class="mut">' + esc(c.area) + ' | ' + c.id + '</div></td><td>' + esc(c.detail) + '</td></tr>'; }).join('') + '</table>'; }).join('') || '<p class="mut">Checks appear here as each one runs.</p>'; }
  ['#q', '#fsev', '#fst'].forEach(function (s) { $(s).addEventListener('input', renderIssues); });
  $$('.tabs button').forEach(function (b) { b.addEventListener('click', function () { $$('.tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b); }); $$('.tabp').forEach(function (p) { p.hidden = p.id !== 'tab-' + b.dataset.tab; }); }); });
  function chipFor(d) { return d === 'Ready' ? 's-Pass' : d === 'Not Ready' ? 's-Fail' : 's-Blocked'; }
  function done(e) { renderIssues(); renderChecks(); renderCounts(); st.lastRun = e; var d = e.decision, cls = d.decision === 'Ready' ? 'Ready' : d.decision === 'Not Ready' ? 'Not' : 'Cond';
    if (st.batch && e.fixLog) { st.batch.results.push({ folder: e.folder, decision: d, run: e.run, report: e.report, counts: e.counts, bySev: e.summary.bySev }); renderBatch(); return; }
    if (st.batch) { st.batch.results.push({ folder: e.folder, decision: d, run: e.run, report: e.report, counts: e.counts, bySev: e.summary.bySev }); renderBatch(); log('Finished ' + base(e.folder) + ': ' + d.decision); return; }
    setRunning(false); $('#pbar').classList.add(d.decision === 'Ready' ? 'ok' : d.decision === 'Not Ready' ? 'bad' : 'ok'); setBar(100, 'Finished: ' + d.decision, 0);
    $('#decision').hidden = false; $('#decision').innerHTML = '<span class="badge ' + cls + '">' + esc(d.decision) + '</span><p>' + esc(d.why) + '<br><span class="mut">' + e.counts.checks + ' checks, ' + e.counts.issues + ' issues, ' + e.counts.frames + ' screenshots</span></p><div class="links"><a class="btn pri" href="' + e.report + '" target="_blank" rel="noopener">Open full report</a><button class="btn" type="button" id="mkdoc">Word document</button><button class="btn issbtn" type="button" data-folder="' + esc(e.folder) + '">Visual editor</button><a class="btn" href="' + e.csv + '" download>Issues CSV</a><a class="btn" href="' + e.json + '" target="_blank" rel="noopener">JSON</a></div>';
    $('#mkdoc').addEventListener('click', function () { ask([e.run], e.fixLog ? 'Create a Word document with the ' + e.counts.issues + ' issue(s) that could not be fixed?' : 'Create a Word document?', null); });
    if (e.fixLog) { var vf = (e.fixLog.verified || []).length; $('#decision').insertAdjacentHTML('beforeend', '<div class="fixban"><b>' + vf + ' issue(s) fixed and verified by the re-test.</b> ' + e.counts.issues + ' remain (they need a person). <button class="btn" type="button" id="undo">Undo the fixes</button></div>'); $('#undo').addEventListener('click', function () { undo(e.fixLog.prevRun); }); }
    if (e.pw) { var pt = e.pw.tests, rb = '/runs/' + e.run + '/'; $('#decision').insertAdjacentHTML('beforeend', '<div class="pwban"><b>Playwright</b>' + (pt ? ' Test: ' + pt.passed + ' passed, ' + pt.failed + ' failed' + (pt.flaky ? ', ' + pt.flaky + ' flaky' : '') + ' on ' + pt.projects.length + ' browser/device project(s).' : '') + '<div class="links">' + (pt && pt.report ? '<a class="btn" href="' + rb + pt.report + '" target="_blank" rel="noopener">Playwright report</a>' : '') + (e.pw.trace ? '<button class="btn" type="button" id="pwTrace">Open trace</button>' : '') + (e.pw.video ? '<a class="btn" href="' + rb + e.pw.video + '" target="_blank" rel="noopener">Watch video</a>' : '') + (pt ? '<a class="btn" href="/api/pw/suite?run=' + encodeURIComponent(e.run) + '" download>Download test suite</a>' : '') + '</div></div>');
      if ($('#pwTrace')) $('#pwTrace').addEventListener('click', function () { fetch('/api/pw/trace', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ run: e.run }) }).then(function (r) { return r.json(); }).then(function (j) { log(j.error || 'Trace Viewer is opening in its own window: step through every action with before/after snapshots, console and network.'); }); }); }
    log('Finished: ' + d.decision); inspect(); if (st.frames.length) show(st.frames.length - 1);
    if (!e.fixLog) afterRun([e.run], e.counts.issues); }
  /* end of a run: first the fix question (when anything can be fixed), then the Word document question */
  function afterRun(runs, nIssues) { if (!$('#askFix').checked) { docStep(runs, false); return; }
    Promise.all(runs.map(function (r) { return fetch('/api/fixplan?run=' + encodeURIComponent(r)).then(function (x) { return x.json(); }); })).then(function (plans) { var fixable = 0, manual = 0, acts = {}; plans.forEach(function (p) { if (p.zip) return; fixable += p.fixable.length; manual += p.manual.length; p.actions.forEach(function (a) { acts[a.what] = (acts[a.what] || 0) + a.issues.length; }); });
      if (!fixable) { log('Nothing can be fixed automatically: every open issue needs a person.'); docStep(runs, false); return; }
      $('#fixTxt').innerHTML = '<b>' + fixable + '</b> of ' + (fixable + manual) + ' issue(s)' + (runs.length > 1 ? ' across ' + runs.length + ' projects' : '') + ' can be fixed automatically, without changing how the project behaves:';
      $('#fixList').innerHTML = Object.keys(acts).map(function (w) { return '<li>' + esc(w) + ' <span class="mut">(' + acts[w] + ' issue' + (acts[w] > 1 ? 's' : '') + ')</span></li>'; }).join('');
      $('#fixAsk').hidden = false; $('#fixYes').focus(); fixPending = runs; }); }
  var fixPending = [];
  $('#fixNo').addEventListener('click', function () { $('#fixAsk').hidden = true; docStep(fixPending, false); });
  $('#fixYes').addEventListener('click', function () { $('#fixAsk').hidden = true; resetAll(); setRunning(true); log('Fixing and re-testing...'); fetch('/api/fix', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runs: fixPending, rubric: $('#rubric').checked }) }).then(function (r) { return r.json(); }).then(function (j2) { if (j2.error) { log('Error: ' + j2.error); setRunning(false); } }); });
  function docStep(runs, afterFix, remaining) { if (!$('#askDoc').checked || !runs.length) return; ask(runs, afterFix ? (runs.length > 1 ? 'Create Word documents with the issues that could not be fixed (' + runs.length + ' projects)?' : 'Create a Word document with the ' + remaining + ' issue(s) that could not be fixed?') : runs.length > 1 ? 'Create Word documents for all ' + runs.length + ' projects?' : 'Create a Word document?'); if (afterFix) $('#docTxt').textContent = 'Only the issues the tool could not fix go in, each with its screenshot (problems boxed in red), an error comment and how to fix it, plus a section listing what was fixed and verified.'; }
  function fixDone(e) { setRunning(false); var newRuns = e.results.filter(function (r) { return r.newRun; }).map(function (r) { return r.newRun; }), same = e.results.filter(function (r) { return !r.newRun && r.prevRun; }).map(function (r) { return r.prevRun; }), rem = e.results.reduce(function (a, r) { return a + (r.remaining || 0); }, 0);
    if (st.batch) { st.batch.index = st.batch.total - 1; setBar(100, 'Fixed and re-tested ' + st.batch.total + ' projects', 0); renderBatch(); }
    e.results.filter(function (r) { return r.skipped || r.nothing || r.error; }).forEach(function (r) { log(base(r.folder) + ': ' + (r.skipped ? 'not fixed (ZIP package)' : r.nothing ? 'no file needed changing' : 'error ' + r.error)); });
    docStep(newRuns.concat(same), true, rem); }
  function undo(prevRun) { if (!confirm('Put the folder back exactly as it was before the fixes?')) return; fetch('/api/restore', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ run: prevRun }) }).then(function (r) { return r.json(); }).then(function (j3) { if (j3.ok) { log('Fixes undone: ' + j3.folder + ' is back as it was.'); var b = $('#undo'); if (b) { b.disabled = true; b.textContent = 'Fixes undone'; } } else alert('Could not undo: ' + j3.error); }); }
  function renderBatch() { var b = st.batch; if (!b) return; var res = {}; b.results.forEach(function (r) { res[r.folder] = r; });
    $('#batch').innerHTML = '<table class="bt"><tr><th>Project</th><th>Result</th><th>P0-P2</th><th>Issues</th><th>Report</th></tr>' + b.list.map(function (f, i) { var r = res[f]; return '<tr><td>' + esc(base(f)) + '</td><td>' + (r ? '<span class="chip ' + chipFor(r.decision.decision) + '">' + esc(r.decision.decision) + '</span>' : i === b.index && st.running ? '<span class="chip s-NA">testing...</span>' : '<span class="mut">waiting</span>') + '</td><td>' + (r ? ((r.bySev.P0 || 0) + (r.bySev.P1 || 0) + (r.bySev.P2 || 0)) : '') + '</td><td>' + (r ? r.counts.issues : '') + '</td><td>' + (r ? '<a href="' + r.report + '" target="_blank" rel="noopener">Open</a>' : '') + '</td></tr>'; }).join('') + '</table>'; }
  function batchDone(e) { setRunning(false); var b = st.batch; if (!b) return; b.index = b.total - 1; setBar(100, 'Finished all ' + b.total + ' projects', 0); $('#batchNow').textContent = 'Finished ' + b.total + ' projects'; renderBatch();
    var ready = b.results.filter(function (r) { return r.decision.decision === 'Ready'; }).length; $('#decision').hidden = false; $('#decision').innerHTML = '<span class="badge ' + (ready === b.total ? 'Ready' : 'Cond') + '">' + ready + ' of ' + b.total + ' Ready</span><p>Every project was tested on its own copy. Open each report from the table, or make Word documents for all of them.</p><div class="links"><button class="btn pri" type="button" id="mkdocs">Word documents for all</button></div>';
    var runs = b.results.map(function (r) { return r.run; }).filter(Boolean); $('#mkdocs').addEventListener('click', function () { ask(runs, 'Create Word documents for all ' + runs.length + ' projects?', null); });
    if (runs.length) afterRun(runs); }

  /* ---------- the Word document question ---------- */
  var askRuns = [];
  function ask(runs, title) { askRuns = runs; $('#docTitle').textContent = title; $('#docTxt').textContent = runs.length > 1 ? 'One .docx per project, each with every issue, its screenshot (problems boxed in red), an error comment and how to fix it, plus the full checklist.' : 'A .docx with every issue, its screenshot (problems boxed in red), an error comment and how to fix it, plus the full checklist and sign-off table.'; $('#docOut').innerHTML = ''; $('#docYes').disabled = false; $('#docYes').textContent = runs.length > 1 ? 'Create ' + runs.length + ' documents' : 'Create Word document'; $('#docNo').textContent = 'No thanks'; $('#docAsk').hidden = false; $('#docYes').focus(); }
  function closeAsk() { $('#docAsk').hidden = true; }
  $('#docNo').addEventListener('click', closeAsk);
  $('#docYes').addEventListener('click', function () { var b = $('#docYes'); b.disabled = true; b.textContent = 'Writing...'; $('#docOut').innerHTML = '<span class="mut">Writing the document' + (askRuns.length > 1 ? 's' : '') + ' with screenshots...</span>';
    fetch('/api/doc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runs: askRuns }) }).then(function (r) { return r.json(); }).then(function (j) {
      $('#docOut').innerHTML = (j.docs || []).map(function (d) { return d.error ? '<span class="err">' + esc(d.run) + ': ' + esc(d.error) + '</span>' : '<div><a class="btn" href="' + d.url + '" download="' + esc(d.name) + '">Download ' + esc(d.name) + '</a><div class="mut">' + esc(d.path) + '</div></div>'; }).join('') || '<span class="err">' + esc(j.error || 'Failed') + '</span>';
      b.textContent = 'Done'; $('#docNo').textContent = 'Close'; if ((j.docs || []).length === 1 && j.docs[0].url) { var a = document.createElement('a'); a.href = j.docs[0].url; a.download = j.docs[0].name; document.body.appendChild(a); a.click(); a.remove(); } }); });
  /* ---------- Playwright: engine status, install, recorder ---------- */
  function pwShow(s) { if (!s || s.error) { $('#pwStat').textContent = s && s.error || ''; return; } var parts = ['Edge (Chromium)'], miss = []; if (s.webkit.ok) parts.push('Safari engine (WebKit ' + s.webkit.version + ')'); else miss.push('WebKit ' + s.webkit.why); if (s.firefox.ok) parts.push('Firefox ' + s.firefox.version); else miss.push('Firefox ' + s.firefox.why);
    $('#pwStat').textContent = 'Engines: ' + parts.join(', ') + (miss.length ? '. Not available: ' + miss.join('; ') : '') + '. Playwright Test ' + s.runner + (s.ffmpeg ? '' : '; video needs ffmpeg (Install browser engines)') + '.'; $('#pwInstall').hidden = s.webkit.ok && s.ffmpeg && (s.firefox.ok || !/not installed/.test(s.firefox.why)); $('#pwInstall').disabled = false; $('#pwInstall').textContent = 'Install browser engines'; }
  fetch('/api/pw/status').then(function (r) { return r.json(); }).then(pwShow).catch(function () {});
  $('#pwInstall').addEventListener('click', function () { var b = this; b.disabled = true; b.textContent = 'Installing (about 250 MB)...'; fetch('/api/pw/install', { method: 'POST' }).then(function (r) { return r.json(); }).then(function (j) { if (j.error) { log(j.error); b.disabled = false; } }); });
  function pwList() { var f = $('#folder').value.trim(); if (!f || /\.zip$/i.test(f)) { $('#pwRec').textContent = ''; return; } fetch('/api/pw/recorded?folder=' + encodeURIComponent(f)).then(function (r) { return r.json(); }).then(function (j) { $('#pwRec').innerHTML = j.tests.length ? j.tests.length + ' recorded test(s) run in every QC of this folder: ' + j.tests.map(function (t) { return '<span class="pwrec"><code>' + esc(t) + '</code><button class="btn" type="button" data-rdel="' + esc(t) + '" aria-label="Delete recorded test ' + esc(t) + '">x</button></span>'; }).join('') : ''; }); }
  $('#pwRec').addEventListener('click', function (e) { var b = e.target.closest('[data-rdel]'); if (!b || !confirm('Delete the recorded test ' + b.dataset.rdel + '?')) return; fetch('/api/pw/recorded/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ folder: $('#folder').value.trim(), name: b.dataset.rdel }) }).then(pwList); });
  $('#pwRecord').addEventListener('click', function () { var b = this; b.disabled = true; b.textContent = 'Recorder open...'; fetch('/api/pw/record', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ folder: $('#folder').value.trim() }) }).then(function (r) { return r.json(); }).then(function (j) { if (j.error) { log(j.error); b.disabled = false; b.textContent = 'Record a test'; } }); });
  connect();
})();
