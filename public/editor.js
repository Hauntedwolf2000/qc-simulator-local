/* Visual editor: load a project page at any screen size, pick any element, change text, font, size, colours, box model or hide it,
   see it live, then save the changes into the project (with a backup and undo) and re-test. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); }, $$ = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var E = { key: null, folder: null, edits: [], texts: [], hist: [], el: null, sel: '', mode: 'select', vp: { w: 1366, h: 768 }, page: 'index.html', saves: [] };
  var STATE = /^(sel|selected|on|in|show|shown|active|hover|focus|open|typing|wait|talk|idle|ok|no|bad|ready|done|cspot|spot|dim|is-|has-)/i;
  var BOX = ['margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-width'];
  var FIELDS = ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'text-align', 'font-style', 'width', 'height', 'max-width', 'border-radius', 'display', 'gap', 'border-color', 'border-style'];
  function frame() { return $('#edFrame'); } function doc() { try { return frame().contentDocument; } catch (e) { return null; } }

  /* ---------- open / close ---------- */
  function open(folder, o) { o = o || {};
    return fetch('/api/editor/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ folder: folder }) }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.error) { alert(j.error); return; } E.key = j.key; E.folder = j.folder; E.edits = (j.saved && j.saved.edits) || []; E.texts = []; E.hist = []; E.el = null; E.saves = j.saves || [];
      $('#edPage').innerHTML = j.pages.map(function (p) { return '<option' + (p === (o.page || j.entry) ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('');
      E.page = o.page && j.pages.indexOf(o.page) >= 0 ? o.page : j.entry || j.pages[0];
      var vp = o.vp || (j.ulipsu ? '1920x1080' : '1366x768'); if (![].some.call($('#edVp').options, function (op) { return op.value === vp; })) $('#edVp').insertAdjacentHTML('beforeend', '<option value="' + vp + '">' + vp + '</option>'); $('#edVp').value = vp; setVp(vp);
      $('#editor').hidden = false; document.body.style.overflow = 'hidden'; requestAnimationFrame(fit); form(null); listChanges(); listSaves(); load(); }); }
  function close() { if (E.texts.length || dirty()) { if (!confirm('Close without saving the changes you have not saved?')) return; } $('#editor').hidden = true; document.body.style.overflow = ''; frame().src = 'about:blank'; }
  var savedSnap = '[]'; function dirty() { return JSON.stringify(E.edits) !== savedSnap; }
  $('#edClose').addEventListener('click', close);

  /* ---------- frame, size ---------- */
  function setVp(v) { var m = /(\d+)x(\d+)/.exec(v); E.vp = { w: +m[1], h: +m[2] }; fit(); }
  function fitK() { var st = $('#edStage').getBoundingClientRect(); if (st.width < 50 || st.height < 50) return null; return Math.max(0.1, Math.min(1, (st.width - 24) / E.vp.w, (st.height - 24) / E.vp.h)); }
  var ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2];
  function fit() { var z = $('#edZoom').value, k = z === 'fit' ? fitK() : +z; if (!k) return; E.k = k; var f = frame(); f.style.width = E.vp.w + 'px'; f.style.height = E.vp.h + 'px'; f.style.transform = 'scale(' + k + ')'; $('#edFrameWrap').style.width = Math.round(E.vp.w * k) + 'px'; $('#edFrameWrap').style.height = Math.round(E.vp.h * k) + 'px'; }
  window.addEventListener('resize', function () { if (!$('#editor').hidden) fit(); });
  if (window.ResizeObserver) new ResizeObserver(function () { if (!$('#editor').hidden && $('#edZoom').value === 'fit') fit(); }).observe($('#edStage'));
  function setZoom(k) { var sel = $('#edZoom'), v = String(Math.round(k * 100) / 100); if (![].some.call(sel.options, function (o) { return o.value === v; })) sel.insertAdjacentHTML('beforeend', '<option value="' + v + '">' + Math.round(k * 100) + '%</option>'); sel.value = v; fit(); }
  $('#edZoom').addEventListener('change', fit);
  $('#edZIn').addEventListener('click', function () { var k = E.k || 1; setZoom(ZOOMS.filter(function (z) { return z > k + 0.001; })[0] || 2); });
  $('#edZOut').addEventListener('click', function () { var k = E.k || 1, s = ZOOMS.filter(function (z) { return z < k - 0.001; }); setZoom(s.length ? s[s.length - 1] : 0.25); });
  $('#edStage').addEventListener('wheel', function (e) { if (!e.ctrlKey) return; e.preventDefault(); (e.deltaY < 0 ? $('#edZIn') : $('#edZOut')).click(); }, { passive: false });
  $('#edVp').addEventListener('change', function () { setVp(this.value); load(); });
  $('#edPage').addEventListener('change', function () { E.page = this.value; load(); });
  function load() { E.el = null; form(null); frame().onload = install; frame().src = '/edit/' + E.key + '/' + E.page.split('/').map(encodeURIComponent).join('/'); }

  /* ---------- inside the page: live styles, hover box, click to select ---------- */
  function cssFrom(list) { var g = {}; list.forEach(function (e) { var m = e.media || ''; (g[m] = g[m] || {})[e.sel] = (g[m][e.sel] || []).concat(e.prop + ':' + e.value + ' !important'); }); return Object.keys(g).map(function (m) { var b = Object.keys(g[m]).map(function (s) { return s + '{' + g[m][s].join(';') + '}'; }).join('\n'); return m ? '@media ' + m + '{' + b + '}' : b; }).join('\n'); }
  function live() { var d = doc(); if (!d || !d.head) return; var st = d.getElementById('qc-live'); if (!st) { st = d.createElement('style'); st.id = 'qc-live'; d.head.appendChild(st); } st.textContent = cssFrom(E.edits); var ql = d.getElementById('qc-edits'); if (ql) ql.disabled = true; /* the editor's live list replaces the saved file while editing */ $('#edCount').textContent = E.edits.length + ' style change(s)' + (E.texts.length ? ', ' + E.texts.length + ' text change(s)' : '') + (dirty() || E.texts.length ? ' (not saved)' : ''); }
  function install() { var d = doc(); if (!d || !d.documentElement) return; live();
    var ov = d.createElement('div'); ov.id = '__qced'; ov.setAttribute('aria-hidden', 'true'); ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646';
    ov.innerHTML = ['m', 'b', 'p', 'c'].map(function (k) { return '<div data-k="' + k + '" style="position:fixed;display:none;pointer-events:none;background:' + { m: 'rgba(246,178,107,.38)', b: 'rgba(255,220,130,.45)', p: 'rgba(147,196,125,.45)', c: 'rgba(111,168,220,.45)' }[k] + '"></div>'; }).join('') + '<div data-k="sel" style="position:fixed;display:none;pointer-events:none;outline:3px solid #E53935;outline-offset:0"></div><div data-k="tag" style="position:fixed;display:none;pointer-events:none;background:#1F2937;color:#fff;font:600 12px/1.3 Segoe UI,Arial;padding:3px 7px;border-radius:5px;white-space:nowrap"></div>';
    d.documentElement.appendChild(ov);
    function block(ev) { if (E.mode !== 'select') return; if (ev.target.closest && ev.target.closest('#__qced')) return; ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); }
    ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'dblclick', 'submit'].forEach(function (t) { d.addEventListener(t, block, true); });
    d.addEventListener('click', function (ev) { if (E.mode !== 'select') return; block(ev); select(ev.target); }, true);
    d.addEventListener('mousemove', function (ev) { if (E.mode !== 'select') return; hover(ev.target); }, true);
    d.addEventListener('mouseleave', function () { hover(null); }, true);
    d.addEventListener('scroll', function () { if (E.el) box(E.el, true); }, true);
    d.defaultView.addEventListener('resize', function () { if (E.el) box(E.el, true); });
    try { var fams = {}; d.fonts.forEach(function (f) { fams[f.family.replace(/["']/g, '')] = 1; }); $('#edFonts').innerHTML = Object.keys(fams).concat(['system-ui', 'Segoe UI', 'Arial', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Courier New']).map(function (f) { return '<option value="' + esc(f) + '">'; }).join(''); } catch (e) {} }
  function part(k) { var d = doc(); return d && d.querySelector('#__qced [data-k="' + k + '"]'); }
  function place(n, x, y, w, h) { if (!n) return; n.style.display = w > 0 && h > 0 ? 'block' : 'none'; n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.width = Math.max(0, w) + 'px'; n.style.height = Math.max(0, h) + 'px'; }
  function px(v) { return parseFloat(v) || 0; }
  function box(el, isSel) { var d = doc(); if (!d) return; ['m', 'b', 'p', 'c', 'sel', 'tag'].forEach(function (k) { var n = part(k); if (n) n.style.display = 'none'; }); if (!el || el === d.documentElement || el === d.body && !isSel) return;
    var r = el.getBoundingClientRect(), cs = d.defaultView.getComputedStyle(el), m = [px(cs.marginTop), px(cs.marginRight), px(cs.marginBottom), px(cs.marginLeft)], b = [px(cs.borderTopWidth), px(cs.borderRightWidth), px(cs.borderBottomWidth), px(cs.borderLeftWidth)], p = [px(cs.paddingTop), px(cs.paddingRight), px(cs.paddingBottom), px(cs.paddingLeft)];
    place(part('m'), r.left - m[3], r.top - m[0], r.width + m[1] + m[3], r.height + m[0] + m[2]); place(part('b'), r.left, r.top, r.width, r.height); place(part('p'), r.left + b[3], r.top + b[0], r.width - b[1] - b[3], r.height - b[0] - b[2]); place(part('c'), r.left + b[3] + p[3], r.top + b[0] + p[0], r.width - b[1] - b[3] - p[1] - p[3], r.height - b[0] - b[2] - p[0] - p[2]);
    if (isSel) place(part('sel'), r.left, r.top, r.width, r.height);
    var t = part('tag'); if (t) { t.textContent = selectorOf(el) + '  ' + Math.round(r.width) + ' x ' + Math.round(r.height); t.style.display = 'block'; t.style.left = Math.max(2, r.left) + 'px'; t.style.top = (r.top > 26 ? r.top - 24 : r.bottom + 4) + 'px'; } }
  function hover(el) { if (E.el && (!el || el === E.el)) { box(E.el, true); return; } box(el, false); }

  /* ---------- a stable CSS selector for an element ---------- */
  function cls(e) { return [].filter.call(e.classList || [], function (c) { return !STATE.test(c) && !/^__qc|^qc-/.test(c) && /^[A-Za-z_-][\w-]*$/.test(c); }); }
  function one(e) { var t = e.tagName.toLowerCase(), c = cls(e); if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && !/^__qc/.test(e.id)) return '#' + e.id; return t + (c.length ? '.' + c.slice(0, 2).join('.') : ''); }
  function selectorOf(el) { var d = doc(), parts = [], e = el; while (e && e.nodeType === 1 && e !== d.documentElement && parts.length < 5) { var s = one(e); if (s[0] !== '#' && e.parentElement) { var same = [].filter.call(e.parentElement.children, function (x) { return one(x) === s; }); if (same.length > 1) s += ':nth-of-type(' + ([].filter.call(e.parentElement.children, function (x) { return x.tagName === e.tagName; }).indexOf(e) + 1) + ')'; } parts.unshift(s); if (s[0] === '#') break; try { if (d.querySelectorAll(parts.join(' > ')).length === 1 && parts.length >= 2) break; } catch (x) {} e = e.parentElement; } return parts.join(' > '); }
  function groupSelector(el) { var p = el.parentElement, s = one(el); return (p ? one(p) + ' > ' : '') + s; }

  /* ---------- select and fill the form ---------- */
  function select(el) { var d = doc(); if (!el || el === d.documentElement || (el.closest && el.closest('#__qced'))) return; E.el = el; E.sel = selectorOf(el); box(el, true); form(el); }
  function hex(c) { var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c || ''); if (!m || m[4] === '0') return ''; return '#' + [1, 2, 3].map(function (i) { return ('0' + (+m[i]).toString(16)).slice(-2); }).join(''); }
  function curSel() { return $('#edAll').checked ? groupSelector(E.el) : E.sel; }
  function media() { var v = $('#edScope').value; return v === 'max' ? '(max-width: ' + E.vp.w + 'px)' : v === 'min' ? '(min-width: ' + (E.vp.w + 1) + 'px)' : ''; }
  function form(el) { $('#edForm').hidden = !el; $('#edHint').hidden = !!el; if (!el) return; var d = doc(), cs = d.defaultView.getComputedStyle(el), r = el.getBoundingClientRect();
    $('#edSelector').textContent = E.sel; var g = groupSelector(el), n = 0; try { n = d.querySelectorAll(g).length; } catch (e) {} $('#edAllN').textContent = n; $('#edAll').checked = false; $('#edAll').parentElement.hidden = n < 2; $('#edMatch').textContent = Math.round(r.width) + ' x ' + Math.round(r.height) + ' px';
    var textOk = el.children.length === 0 && el.textContent.trim().length > 0 && !/^(SCRIPT|STYLE|SVG|PATH)$/i.test(el.tagName); $('#edTextGrp').hidden = !textOk; if (textOk) { if (el.__qcOrig == null) el.__qcOrig = el.textContent; $('#edText').value = el.textContent; }
    $('#f_font-family').value = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(); $('#f_font-size').value = Math.round(px(cs.fontSize)); $('#f_font-weight').value = String(cs.fontWeight); $('#f_line-height').value = cs.lineHeight; $('#f_letter-spacing').value = cs.letterSpacing === 'normal' ? '' : cs.letterSpacing;
    $('#f_color').value = hex(cs.color) || '#000000'; $('#f_background-color').value = hex(cs.backgroundColor) || '#ffffff'; $('#f_text-align').value = /left|center|right|justify/.test(cs.textAlign) ? cs.textAlign.replace('start', 'left') : ''; $('#f_font-style').value = cs.fontStyle;
    $('#f_width').value = ''; $('#f_height').value = ''; $('#f_width').placeholder = Math.round(r.width) + 'px'; $('#f_height').placeholder = Math.round(r.height) + 'px'; $('#f_max-width').value = cs.maxWidth === 'none' ? '' : cs.maxWidth; $('#f_border-radius').value = cs.borderTopLeftRadius === '0px' ? '' : cs.borderTopLeftRadius;
    $('#f_display').value = ['block', 'inline-block', 'inline', 'flex', 'grid', 'none'].indexOf(cs.display) >= 0 ? cs.display : ''; $('#f_gap').value = cs.gap === 'normal' ? '' : cs.gap; $('#f_border-color').value = hex(cs.borderTopColor) || '#000000'; $('#f_border-style').value = cs.borderTopStyle;
    BOX.forEach(function (s) { var inp = $('#edBox [data-side="' + s + '"]'); inp.value = Math.round(px(cs.getPropertyValue(s === 'border-width' ? 'border-top-width' : s))); });
    var cw = r.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth), ch = r.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth); $('#edSize').textContent = Math.round(cw) + ' x ' + Math.round(ch); }

  /* ---------- changes ---------- */
  function snap() { E.hist.push(JSON.stringify({ edits: E.edits, texts: E.texts.map(function (t) { return { from: t.from, to: t.to }; }) })); if (E.hist.length > 200) E.hist.shift(); }
  function setProp(prop, value) { if (!E.el) return; snap(); var sel = curSel(), md = media(); E.edits = E.edits.filter(function (e) { return !(e.sel === sel && e.prop === prop && (e.media || '') === md); }); if (value !== '' && value != null) E.edits.push({ sel: sel, prop: prop, value: String(value), media: md }); live(); listChanges(); setTimeout(function () { if (E.el) { box(E.el, true); } }, 30); }
  function unit(v) { v = String(v).trim(); return /^-?\d+(\.\d+)?$/.test(v) ? v + 'px' : v; }
  FIELDS.forEach(function (p) { var inp = $('#f_' + p); if (!inp) return; inp.addEventListener('change', function () { var v = inp.value.trim(); if (p === 'font-size' && v) v = v + 'px'; else if (/width|height|radius|gap|spacing/.test(p)) v = unit(v); else if (p === 'font-family' && v && !/^(system-ui|serif|sans-serif|monospace|inherit)$/.test(v)) v = '"' + v.replace(/"/g, '') + '"'; setProp(p, v); }); });
  BOX.forEach(function (s) { var inp = $('#edBox [data-side="' + s + '"]'); inp.addEventListener('change', function () { setProp(s, unit(inp.value)); if (s === 'border-width' && inp.value && E.el && doc().defaultView.getComputedStyle(E.el).borderTopStyle === 'none') setProp('border-style', 'solid'); }); });
  $('#edRemove').addEventListener('click', function () { setProp('display', 'none'); var el = E.el; E.el = null; box(null); form(null); });
  $('#edParent').addEventListener('click', function () { if (E.el && E.el.parentElement && E.el.parentElement !== doc().documentElement) select(E.el.parentElement); });
  $('#edReset').addEventListener('click', function () { if (!E.el) return; snap(); var sel = curSel(); E.edits = E.edits.filter(function (e) { return e.sel !== sel; }); live(); listChanges(); form(E.el); });
  $('#edAll').addEventListener('change', function () { if (E.el) $('#edSelector').textContent = curSel(); });
  $('#edText').addEventListener('change', function () { if (!E.el) return; snap(); var from = E.el.__qcOrig, to = $('#edText').value; E.el.textContent = to; E.texts = E.texts.filter(function (t) { return t.from !== from; }); if (to !== from) E.texts.push({ from: from, to: to, el: E.el }); live(); listChanges(); });
  $('#edUndo').addEventListener('click', function () { var h = E.hist.pop(); if (!h) return; var o = JSON.parse(h); E.texts.forEach(function (t) { if (!o.texts.some(function (x) { return x.from === t.from && x.to === t.to; }) && t.el) t.el.textContent = t.from; }); E.edits = o.edits; E.texts = E.texts.filter(function (t) { return o.texts.some(function (x) { return x.from === t.from && x.to === t.to; }); }); live(); listChanges(); if (E.el) form(E.el); });
  $('#edClearAll').addEventListener('click', function () { if (!E.edits.length && !E.texts.length) return alert('There are no changes to clear.'); if (!confirm('Clear all ' + (E.edits.length + E.texts.length) + ' change(s)? Then press Save to project to remove saved style changes from the project too (Undo change brings them back before you save).')) return; snap(); E.texts.forEach(function (t) { if (t.el) t.el.textContent = t.from; }); E.edits = []; E.texts = []; live(); listChanges(); if (E.el) form(E.el); });
  function listChanges() { $('#edChanges').innerHTML = E.edits.map(function (e, i) { return '<li><code>' + esc(e.sel) + '</code> ' + esc(e.prop) + ': <b>' + esc(e.value) + '</b>' + (e.media ? ' <span class="mut">' + esc(e.media) + '</span>' : '') + '<button class="btn" type="button" data-del="' + i + '" aria-label="Remove this change">x</button></li>'; }).join('') + E.texts.map(function (t) { return '<li>Text: "' + esc(t.from.slice(0, 40)) + '" &rarr; "<b>' + esc(t.to.slice(0, 40)) + '</b>"</li>'; }).join('') || '<li class="mut">No changes yet</li>'; live(); }
  $('#edChanges').addEventListener('click', function (ev) { var b = ev.target.closest('[data-del]'); if (!b) return; snap(); E.edits.splice(+b.dataset.del, 1); listChanges(); if (E.el) form(E.el); });
  function setMode(m) { E.mode = m; $('#mSel').classList.toggle('on', m === 'select'); $('#mUse').classList.toggle('on', m !== 'select'); $('#mSel').setAttribute('aria-pressed', m === 'select'); $('#mUse').setAttribute('aria-pressed', m !== 'select'); if (m !== 'select') box(null); else if (E.el) box(E.el, true); }
  $('#mSel').addEventListener('click', function () { setMode('select'); }); $('#mUse').addEventListener('click', function () { setMode('use'); });
  document.addEventListener('keydown', function (e) { if ($('#editor').hidden) return; if (e.key === 'Escape' && E.el) { E.el = null; box(null); form(null); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('#edUndo').click(); } });

  /* ---------- save, undo a save, re-test ---------- */
  $('#edSave').addEventListener('click', function () { var b = $('#edSave'); b.disabled = true; b.textContent = 'Saving...';
    fetch('/api/editor/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: E.key, edits: E.edits, texts: E.texts.map(function (t) { return { from: t.from, to: t.to }; }) }) }).then(function (r) { return r.json(); }).then(function (j) { b.disabled = false; b.textContent = 'Save to project';
      if (j.error) { alert('Not saved: ' + j.error); return; } savedSnap = JSON.stringify(E.edits); var miss = (j.texts || []).filter(function (t) { return t.notFound; });
      E.texts = []; E.saves.unshift(j.stamp); listSaves(miss, j.log.length); listChanges(); load(); }); });
  function listSaves(miss, n) { $('#edSaves').innerHTML = (n != null ? '<p class="fixban"><b>Saved ' + n + ' change(s) into the project.</b> A backup was taken first.</p>' : '') + (miss && miss.length ? '<p class="err">Text not found in the source, so not changed: ' + miss.map(function (t) { return '"' + esc(t.from.slice(0, 40)) + '"' + (t.near.length ? ' (similar text in ' + esc(t.near.join(', ')) + ')' : ' (made by code at run time)'); }).join('; ') + '</p>' : '') +
      (E.saves.length ? '<p><b>Saves</b></p><ul class="hist">' + E.saves.slice(0, 6).map(function (s, i) { return '<li>' + esc(s.replace('T', ' ').slice(0, 16).replace(/-(\d\d)-(\d\d)$/, ':$1')) + ' <button class="btn" type="button" data-undo="' + esc(s) + '"' + (i ? ' disabled title="Undo the newer saves first"' : '') + '>Undo this save</button></li>'; }).join('') + '</ul><button class="btn pri" type="button" id="edRetest">Re-test this project</button>' : ''); }
  $('#edSaves').addEventListener('click', function (ev) { var u = ev.target.closest('[data-undo]'); if (u) { if (!confirm('Put the project back as it was before this save?')) return; fetch('/api/editor/undo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: E.key, stamp: u.dataset.undo }) }).then(function (r) { return r.json(); }).then(function (j) { if (j.error) { alert(j.error); return; } E.edits = (j.saved && j.saved.edits) || []; savedSnap = JSON.stringify(E.edits); E.saves.shift(); listSaves(); listChanges(); load(); }); return; }
    if (ev.target.id === 'edRetest') { if (dirty() && !confirm('Some changes are not saved. Re-test the saved version?')) return; $('#editor').hidden = true; document.body.style.overflow = ''; var f = $('#folder'); f.value = E.folder; f.dispatchEvent(new Event('input')); setTimeout(function () { var run = $('#run'); if (!run.disabled) run.click(); }, 900); } });

  /* ---------- ways in: folder card, issue cards, decision card ---------- */
  $('#openEd').addEventListener('click', function () { var f = $('#folder').value.trim(); if (f) open(f); });
  $('#folder').addEventListener('input', function () { setTimeout(function () { var i = $('#info').textContent; $('#openEd').disabled = !$('#folder').value.trim() || /Not a folder|No HTML/.test(i) || /\.zip$/i.test($('#folder').value.trim()); }, 600); });
  setTimeout(function () { $('#openEd').disabled = !$('#folder').value.trim() || /\.zip$/i.test($('#folder').value.trim()); }, 900);
  document.addEventListener('click', function (ev) { var b = ev.target.closest('.issbtn'); if (!b) return; var f = b.dataset.folder || $('#folder').value.trim(); open(f, { page: b.dataset.page || null, vp: b.dataset.vp || null }); });
  savedSnap = '[]';
  window.QCEditor = { open: open, afterOpen: function () { savedSnap = JSON.stringify(E.edits); } };
  var _open = open; open = function (f, o) { return _open(f, o).then(function () { savedSnap = JSON.stringify(E.edits); }); }; window.QCEditor.open = open;
})();
