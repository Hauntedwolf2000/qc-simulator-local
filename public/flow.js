/* flow.js: the four-step flow (Project, What to check, Run, Results) and the check picker.
   It only shows and hides steps and keeps the choices; app.js still does the running. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); }, $$ = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function load(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var cur = 1, RULES = [], SECTIONS = {};

  /* ---------- steps ---------- */
  function go(n) { n = +n; cur = n; $$('.step').forEach(function (s) { s.hidden = +s.dataset.step !== n; });
    $$('#steps button').forEach(function (b) { var on = +b.dataset.go === n; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    window.scrollTo({ top: 0, behavior: 'smooth' }); save('qcsim.step', n); }
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (!b || b.disabled) return; go(b.dataset.go); });

  /* step 1 summary and the Next button follow the folder check done by app.js */
  function projSum() { var f = $('#folder').value.trim(), ok = !$('#run').disabled; $('#sumProj').textContent = f ? f.split(/[\\/]/).filter(Boolean).pop() : 'Not chosen'; $('#toChecks').disabled = !ok; $('#steps [data-go="2"]').disabled = false; }
  new MutationObserver(projSum).observe($('#run'), { attributes: true, attributeFilter: ['disabled'] });
  $('#folder').addEventListener('input', function () { setTimeout(projSum, 900); });

  /* ---------- SOP rule picker ---------- */
  var KIND = { static: 'files', runtime: 'browser', lms: 'LMS', map: 'from the run', manual: 'by hand' };
  function sopRender() {
    var picked = load('qcsim.sop', null), secs = Object.keys(SECTIONS).sort(function (a, b) { return a - b; });
    $('#sopBox').innerHTML = secs.map(function (s) { var rs = RULES.filter(function (r) { return r.sec === s; }); if (!rs.length) return '';
      return '<details class="sopsec"><summary><label><input type="checkbox" class="secck" data-sec="' + s + '"> ' + s + '. ' + esc(SECTIONS[s]) + '</label><span class="mut sm" data-cnt="' + s + '"></span></summary><ul>' +
        rs.map(function (r) { var ch = picked ? picked.indexOf(r.id) >= 0 : true; return '<li><label><input type="checkbox" class="sopck" value="' + r.id + '" data-sec="' + s + '"' + (ch ? ' checked' : '') + '><span>' + esc(r.title) + ' <span class="tag k-' + r.kind + (r.kind === 'lms' ? ' lms' : '') + '">' + KIND[r.kind] + '</span>' + (r.fix ? ' <span class="tag fix">auto-fix</span>' : '') + ' <code>' + r.id + '</code></span></label></li>'; }).join('') + '</ul></details>'; }).join('');
    syncSec(); summary(); }
  function syncSec() { Object.keys(SECTIONS).forEach(function (s) { var all = $$('.sopck[data-sec="' + s + '"]'), on = all.filter(function (c) { return c.checked; }).length, sc = $('.secck[data-sec="' + s + '"]'); if (!sc) return; sc.checked = on === all.length && on > 0; sc.indeterminate = on > 0 && on < all.length; var cn = $('[data-cnt="' + s + '"]'); if (cn) cn.textContent = on + ' of ' + all.length; }); }
  function sopPicked() { return $$('.sopck:checked').map(function (c) { return c.value; }); }
  $('#sopBox').addEventListener('change', function (e) { if (e.target.classList.contains('secck')) $$('.sopck[data-sec="' + e.target.dataset.sec + '"]').forEach(function (c) { c.checked = e.target.checked; }); syncSec(); save('qcsim.sop', sopPicked()); summary(); });
  $('#sopBox').addEventListener('click', function (e) { if (e.target.closest('summary label')) e.stopPropagation(); });
  $('#sopAll').addEventListener('click', function () { $$('.sopck').forEach(function (c) { c.checked = true; }); syncSec(); save('qcsim.sop', sopPicked()); summary(); });
  $('#sopNone').addEventListener('click', function () { $$('.sopck').forEach(function (c) { c.checked = false; }); syncSec(); save('qcsim.sop', sopPicked()); summary(); });
  fetch('/api/sop/catalog').then(function (r) { return r.json(); }).then(function (j) { RULES = j.rules; SECTIONS = j.sections; sopRender(); }).catch(function () { $('#sopSum').textContent = 'Could not load the SOP rules'; });

  /* ---------- presets and the summary line ---------- */
  function setStages(list) { $$('input[name=st]').forEach(function (i) { i.checked = list.indexOf(+i.value) >= 0; }); }
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-preset]'); if (!b) return; var p = b.dataset.preset;
    if (p === 'all') { setStages([1, 2, 3, 4]); $('#pwOpt').checked = true; $('#rubric').checked = true; $$('.sopck').forEach(function (c) { c.checked = true; }); }
    if (p === 'sop') { setStages([]); $('#pwOpt').checked = false; $('#rubric').checked = false; $$('.sopck').forEach(function (c) { c.checked = true; }); $('#sopGrp').open = true; }
    if (p === 'quick') { setStages([1]); $('#pwOpt').checked = false; $('#rubric').checked = false; $$('.sopck').forEach(function (c) { var r = RULES.filter(function (x) { return x.id === c.value; })[0]; c.checked = !!r && r.kind === 'static'; }); }
    if (p === 'none') { setStages([]); $('#pwOpt').checked = false; $('#rubric').checked = false; $$('.sopck').forEach(function (c) { c.checked = false; }); }
    syncSec(); save('qcsim.sop', sopPicked()); summary(); });
  function summary() { var st = $$('input[name=st]:checked').map(function (i) { return +i.value; }), sp = sopPicked().length, parts = [];
    if (st.length) parts.push(st.length === 4 ? 'all 4 stages' : 'stage ' + st.join(', ')); if ($('#pwOpt').checked && st.indexOf(2) >= 0) parts.push('Playwright'); if (!$('#rubricRow').hidden && $('#rubric').checked && st.indexOf(3) >= 0) parts.push('rubric'); if (sp) parts.push(sp + ' SOP rule' + (sp > 1 ? 's' : ''));
    var txt = parts.length ? parts.join(', ') : 'nothing selected'; $('#pickSum').textContent = 'Selected: ' + txt; $('#sumChecks').textContent = txt.charAt(0).toUpperCase() + txt.slice(1);
    $('#sopSum').textContent = sp + ' of ' + RULES.length + ' rules selected'; $('#pwSum').textContent = $('#pwOpt').checked ? (st.indexOf(2) >= 0 ? 'on (runs after Stage 2)' : 'on, but needs Stage 2') : 'off';
    save('qcsim.pick', { st: st, pw: $('#pwOpt').checked, rubric: $('#rubric').checked, fix: $('#askFix').checked, doc: $('#askDoc').checked }); }
  ['change', 'input'].forEach(function (ev) { $('[data-step="2"]').addEventListener(ev, function (e) { if (!e.target.closest('#sopBox')) summary(); }); });
  var pk = load('qcsim.pick', null); if (pk) { setStages(pk.st || [1, 2, 3, 4]); $('#pwOpt').checked = pk.pw !== false; $('#rubric').checked = pk.rubric !== false; $('#askFix').checked = pk.fix !== false; $('#askDoc').checked = pk.doc !== false; }
  summary();

  /* ---------- run and results summaries (app.js events) ---------- */
  window.Flow = { go: go, sop: sopPicked, current: function () { return cur; },
    started: function () { $('#sumRun').textContent = 'Running'; $('#noRes').hidden = true; go(3); },
    finished: function (d) { $('#sumRun').textContent = 'Finished'; $('#sumRes').textContent = d || 'Ready'; go(4); },
    stopped: function () { $('#sumRun').textContent = 'Stopped'; } };
  setTimeout(projSum, 1200);
})();
