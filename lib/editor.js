/* editor.js: saves what the visual editor changed into the real project.
   Style edits live in two files at the project root: qc-edits.json (the editor's list, so later sessions can continue and undo)
   and qc-edits.css (generated from it, linked from every HTML page). Text edits replace the exact text in the source file that holds it.
   Every save backs the folder up first; undo puts the backup back. */
var fs = require('fs'), path = require('path'), core = require('./core');

function cssFrom(edits) { /* edits: [{ sel, prop, value, media }] -> css text grouped by media */
  var groups = {}; edits.forEach(function (e) { if (!e.sel || !e.prop) return; var m = e.media || ''; (groups[m] = groups[m] || {})[e.sel] = (groups[m][e.sel] || []).concat(e.prop + ':' + e.value + ' !important'); });
  var out = '/* qc-edits.css: changes made in the QC Simulator visual editor. Edit them in the editor (qc-edits.json holds the list). */\n';
  Object.keys(groups).sort().forEach(function (m) { var body = Object.keys(groups[m]).map(function (s) { return s + '{' + groups[m][s].join(';') + '}'; }).join('\n'); out += m ? '@media ' + m + '{\n' + body + '\n}\n' : body + '\n'; });
  return out;
}
function load(folder) { try { return JSON.parse(fs.readFileSync(path.join(folder, 'qc-edits.json'), 'utf8')); } catch (e) { return { edits: [], texts: [] }; } }

function linkAll(folder, log) { /* add <link id="qc-edits" ...> to every page, with the right relative path; idempotent */
  core.walk(folder).filter(function (f) { return !f.dir && /\.html?$/i.test(f.rel); }).forEach(function (f) {
    var rel = path.posix.relative(path.posix.dirname(f.rel), 'qc-edits.css') || 'qc-edits.css', s = fs.readFileSync(f.abs, 'utf8'), tag = '<link rel="stylesheet" id="qc-edits" href="' + rel + '">';
    var t = /<link[^>]+id=["']qc-edits["'][^>]*>/i.test(s) ? s.replace(/<link[^>]+id=["']qc-edits["'][^>]*>/i, tag) : s.replace(/<\/head>/i, tag + '\n</head>');
    if (t !== s) { fs.writeFileSync(f.abs, t); log.push({ file: f.rel, change: 'linked qc-edits.css' }); } });
}
function variants(t) { var v = [t, t.replace(/'/g, "\\'"), t.replace(/"/g, '\\"'), t.replace(/&/g, '&amp;'), t.replace(/'/g, '&#39;'), t.replace(/’/g, "'"), t.replace(/'/g, '’')]; return v.filter(function (x, i) { return v.indexOf(x) === i; }); }
function escFor(variant, to, orig) { if (variant === orig) return to; if (variant.indexOf("\\'") >= 0) return to.replace(/'/g, "\\'"); if (variant.indexOf('\\"') >= 0) return to.replace(/"/g, '\\"'); if (variant.indexOf('&amp;') >= 0) return to.replace(/&/g, '&amp;'); if (variant.indexOf('&#39;') >= 0) return to.replace(/'/g, '&#39;'); return to; }

function save(folder, body, backupDir) {
  var log = [], textRes = [], had = { css: fs.existsSync(path.join(folder, 'qc-edits.css')), json: fs.existsSync(path.join(folder, 'qc-edits.json')) };
  core.copyDir(folder, backupDir);
  var edits = (body.edits || []).filter(function (e) { return e && e.sel && e.prop && String(e.value).length < 300 && !/[{}<]/.test(e.sel + e.prop + e.value); });
  var prev = load(folder), texts = (prev.texts || []).concat([]);
  /* text: replace the exact text in the file that holds it (HTML, JS or JSON) */
  var src = core.walk(folder).filter(function (f) { return !f.dir && /\.(html?|m?js|json)$/i.test(f.rel) && !/qc-edits\.json$/.test(f.rel); });
  (body.texts || []).forEach(function (tx) { var from = String(tx.from || '').trim(), to = String(tx.to || ''); if (!from || from === to.trim()) return; var hits = [];
    src.forEach(function (f) { var s = fs.readFileSync(f.abs, 'utf8'), changed = s; variants(from).forEach(function (v) { if (changed.indexOf(v) >= 0) changed = changed.split(v).join(escFor(v, to, from)); }); if (changed !== s) { fs.writeFileSync(f.abs, changed); hits.push(f.rel); log.push({ file: f.rel, change: 'text "' + from.slice(0, 40) + '" -> "' + to.slice(0, 40) + '"' }); } });
    if (hits.length) texts.push({ from: from, to: to, files: hits, at: new Date().toISOString() });
    else { var frag = from.slice(0, 24), near = src.filter(function (f) { return fs.readFileSync(f.abs, 'utf8').indexOf(frag) >= 0; }).map(function (f) { return f.rel; }); textRes.push({ from: from, to: to, notFound: true, near: near.slice(0, 4) }); return; }
    textRes.push({ from: from, to: to, files: hits }); });
  fs.writeFileSync(path.join(folder, 'qc-edits.json'), JSON.stringify({ tool: 'QC Simulator visual editor', updated: new Date().toISOString(), edits: edits, texts: texts }, null, 1));
  fs.writeFileSync(path.join(folder, 'qc-edits.css'), cssFrom(edits)); log.push({ file: 'qc-edits.css', change: edits.length + ' style change(s)' });
  linkAll(folder, log);
  return { log: log, texts: textRes, created: [had.css ? null : 'qc-edits.css', had.json ? null : 'qc-edits.json'].filter(Boolean) };
}
function undo(folder, backupDir, created) { if (!fs.existsSync(backupDir)) throw new Error('No backup found'); (created || []).forEach(function (r) { try { fs.unlinkSync(path.join(folder, r)); } catch (e) {} }); core.copyDir(backupDir, folder); }
module.exports = { save: save, undo: undo, load: load, cssFrom: cssFrom };
