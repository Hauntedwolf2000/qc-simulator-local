/* Storage panel: see what the tool keeps (runs, screenshots, Word documents, backups, temporary copies), delete it, clear the cache. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); }, $$ = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB'; }
  function load() { $('#storeList').innerHTML = '<p class="mut">Reading...</p>'; fetch('/api/storage').then(function (r) { return r.json(); }).then(function (j) {
    $('#storeSum').textContent = 'Runs and reports use ' + mb(j.total) + ' in ' + j.folders.length + ' project folder(s). Cache: ' + j.temp.count + ' temporary folder(s), ' + mb(j.temp.size) + '.';
    $('#storeList').innerHTML = j.folders.length ? j.folders.map(function (f) { return '<section class="sf" data-key="' + f.key + '"><header><b>' + esc(f.folder || f.key) + '</b><span><button class="btn danger" type="button" data-folder="' + f.key + '">Delete all ' + f.runs.length + ' run(s)</button>' + (f.edits ? ' <button class="btn" type="button" data-edits="' + f.key + '">Delete editor backups (' + mb(f.edits) + ')</button>' : '') + '</span></header>' +
      '<table><tr><th></th><th>Run</th><th>Result</th><th>Issues</th><th>Size</th><th>Screenshots</th><th>Backup</th><th></th></tr>' + f.runs.map(function (r) { return '<tr><td><input type="checkbox" class="pick" data-key="' + f.key + '" data-stamp="' + esc(r.stamp) + '" aria-label="Select run ' + esc(r.stamp) + '"></td><td>' + esc(r.stamp.replace('T', ' ').slice(0, 16)) + '</td><td>' + esc(r.decision) + '</td><td>' + r.issues + '</td><td>' + mb(r.size) + '</td><td>' + mb(r.frames) + '</td><td>' + (r.backup ? mb(r.backup) : '-') + '</td><td><a href="' + r.report + '" target="_blank" rel="noopener">Report</a></td></tr>'; }).join('') + '</table></section>'; }).join('') : '<p class="mut">Nothing stored yet.</p>'; sync(); }); }
  function picked() { return $$('#storeList .pick:checked').map(function (c) { return { key: c.dataset.key, stamp: c.dataset.stamp }; }); }
  function sync() { var n = picked().length; $('#delSel').disabled = !n; $('#delFrames').disabled = !n; $('#delSel').textContent = n ? 'Delete ' + n + ' selected run(s)' : 'Delete selected'; }
  function del(items, msg) { if (!confirm(msg + '\n\nThis cannot be undone.')) return; fetch('/api/storage/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: items }) }).then(function (r) { return r.json(); }).then(function (j) { if (j.error) alert(j.error); else alert('Deleted ' + j.deleted.length + ' item(s), freed ' + mb(j.freed) + '.'); load(); }); }
  $('#openStore').addEventListener('click', function () { $('#store').hidden = false; load(); });
  $('#storeClose').addEventListener('click', function () { $('#store').hidden = true; });
  $('#storeList').addEventListener('change', function (e) { if (e.target.classList.contains('pick')) sync(); });
  $('#storeList').addEventListener('click', function (e) { var f = e.target.closest('[data-folder]'), ed = e.target.closest('[data-edits]');
    if (f) del([{ key: f.dataset.folder, what: 'folder' }], 'Delete every run, report, screenshot, Word document and backup for this folder?');
    if (ed) del([{ key: ed.dataset.edits, what: 'edits' }], 'Delete the visual editor backups for this folder? You will not be able to undo those saves.'); });
  $('#delSel').addEventListener('click', function () { var p = picked(); del(p.map(function (x) { return { key: x.key, stamp: x.stamp, what: 'run' }; }), 'Delete ' + p.length + ' run(s) with their reports, screenshots, documents and backups?'); });
  $('#delFrames').addEventListener('click', function () { var p = picked(); del(p.map(function (x) { return { key: x.key, stamp: x.stamp, what: 'frames' }; }), 'Delete the screenshots of ' + p.length + ' run(s)? Reports stay, but their pictures will be missing.'); });
  $('#clrCache').addEventListener('click', function () { fetch('/api/cache/clear', { method: 'POST' }).then(function (r) { return r.json(); }).then(function (j) { if (j.error) alert(j.error); else alert('Cache cleared: ' + j.removed + ' temporary folder(s), ' + mb(j.freed) + '.'); load(); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#store').hidden) $('#store').hidden = true; });
})();
