/* fixer.js: automatic, behaviour-safe fixes for issues a run found. plan() says what can be fixed; apply() backs the folder up first,
   changes the real files and logs every change; restore() puts the backup back. Anything that needs a design, content or
   logic decision is left for a person (it goes into the Word document). */
var fs = require('fs'), path = require('path'), core = require('./core');

var JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$|\.(log|map|bak|tmp|orig|swp)$|~$/i;
var FIX_CSS = {
  motion: '@media (prefers-reduced-motion: reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}',
  focus: ':focus-visible{outline:3px solid #1A73E8!important;outline-offset:2px!important}'
};
function htmlFiles(folder) { return core.walk(folder).filter(function (f) { return !f.dir && /\.html?$/i.test(f.rel); }); }
function cssFiles(folder) { return core.walk(folder).filter(function (f) { return !f.dir && /\.css$/i.test(f.rel); }); }

/* which issues each fixer handles, and what it will do */
var FIXERS = [
  { id: 'meta', match: function (i) { return i.check === 'S1-HTML-META' || /axe (html-has-lang|document-title|meta-viewport|html-lang-valid)/.test(i.title); }, what: 'Add the missing language, title, UTF-8 charset or viewport tag to the page head' },
  { id: 'alt', match: function (i) { return i.check === 'S1-HTML-ALT' || /axe image-alt/.test(i.title); }, what: 'Give every image an alt attribute (alt="" so decorative images are skipped by screen readers; write real descriptions later for meaningful images)' },
  { id: 'btntype', match: function (i) { return i.check === 'S1-HTML-BTN'; }, what: 'Write type="submit" on form buttons that had no type (same behaviour, now explicit)' },
  { id: 'noopener', match: function (i) { return i.check === 'S1-SEC-BLANK'; }, what: 'Add rel="noopener noreferrer" to links that open a new tab' },
  { id: 'debugger', match: function (i) { return i.check === 'S1-JS-DEBUG' && /debugger/.test(i.title); }, what: 'Remove debugger statements' },
  { id: 'readme', match: function (i) { return i.check === 'S1-MAINT-DOC'; }, what: 'Create a README.md with the project name, entry page, version and how to run it' },
  { id: 'junk', match: function (i) { return i.check === 'S1-PKG-JUNK' && !/\.env/.test(i.title + i.where); }, what: 'Delete leftover files (.DS_Store, Thumbs.db, .log, .map, .bak)' },
  { id: 'case', match: function (i) { return i.check === 'S1-PKG-CASE'; }, what: 'Correct the letter case of file paths so they work on case-sensitive hosts' },
  { id: 'motion', match: function (i) { return i.check === 'S1-CSS-MOTION' || i.check === 'S2-B-MOTION' || i.check === 'SOP-15.5'; }, what: 'Add a prefers-reduced-motion rule that turns animations and transitions down' },
  { id: 'focus', match: function (i) { return i.check === 'S1-CSS-FOCUS' || (i.check === 'S2-B-KEYS' && /no visible focus/.test(i.title)); }, what: 'Add a visible :focus-visible outline for keyboard users' },
  { id: 'noscript', match: function (i) { return i.check === 'S3-B-MISS' && /JavaScript/.test(i.title) && /blank/.test(i.title); }, what: 'Add a <noscript> message so the page is not blank without JavaScript' },
  { id: 'imsfiles', match: function (i) { return i.check === 'SOP-13.8' && /not listed|listed file/.test(i.actual + i.title); }, what: 'Rewrite the file list in imsmanifest.xml so it lists every file in the package (SOP 13.3)' },
  { id: 'webp', match: function (i) { return i.check === 'SOP-15.2' && /non-WebP/.test(i.actual); }, what: 'Convert PNG, JPEG and GIF images to WebP and update every reference (SOP 15)' },
  { id: 'dblspace', match: function (i) { return i.check === 'SOP-9.2' && /double space/.test(i.actual) && !/emoji|placeholder/.test(i.actual); }, what: 'Replace double spaces inside learner text with single spaces (SOP 9)' },
  { id: 'gridmin', match: function (i) { return (i.check === 'S2-A-VP' || i.check === 'S2-PAGES') && /scrolls sideways/.test(i.title); }, what: 'Let fixed-width grid columns shrink on small screens: minmax(Npx, 1fr) becomes minmax(min(Npx, 100%), 1fr)' }
];

function plan(results) {
  var fixable = [], manual = [], by = {};
  (results.issues || []).forEach(function (i) { var fx = FIXERS.filter(function (f) { return f.match(i); })[0]; if (fx) { fixable.push({ issue: i.id, title: i.title, severity: i.severity, fixer: fx.id }); by[fx.id] = fx.what; } else manual.push({ issue: i.id, title: i.title, severity: i.severity }); });
  return { fixable: fixable, manual: manual, actions: Object.keys(by).map(function (k) { return { fixer: k, what: by[k], issues: fixable.filter(function (f) { return f.fixer === k; }).map(function (f) { return f.issue; }) }; }) };
}

function edit(folder, rel, fn, log, why) { var p = path.join(folder, rel), s = fs.readFileSync(p, 'utf8'), crlf = s.indexOf('\r\n') >= 0, t = fn(crlf ? s.split('\r\n').join('\n') : s); if (t == null) return false; if (crlf) t = t.split('\n').join('\r\n'); if (t !== s) { fs.writeFileSync(p, t); log.push({ file: rel, change: why }); return true; } return false; }
function styleBlock(css) { return '<style id="qc-fixes">/* added by QC Simulator: accessibility fixes */' + css + '</style>'; }

function apply(folder, results, backupDir) {
  var P = plan(results), want = {}, log = [], created = [], deleted = [];
  P.actions.forEach(function (a) { want[a.fixer] = true; });
  if (!P.actions.length) return { log: log, created: created, deleted: deleted, plan: P };
  core.copyDir(folder, backupDir); /* backup first, always */
  var htmls = htmlFiles(folder), entry = results.entry || 'index.html', name = path.basename(results.folder || folder).replace(/\.zip$/i, '');
  htmls.forEach(function (f) {
    edit(folder, f.rel, function (s) {
      if (want.meta) {
        if (!/<html[^>]*\slang=/i.test(s)) s = s.replace(/<html(\s|>)/i, '<html lang="en"$1');
        var headOpen = /<head[^>]*>/i; if (!headOpen.test(s)) s = s.replace(/<html[^>]*>/i, function (m) { return m + '\n<head></head>'; });
        if (!/<meta[^>]+charset=/i.test(s)) s = s.replace(headOpen, function (m) { return m + '\n<meta charset="utf-8">'; });
        if (!/<meta[^>]+name=["']viewport["']/i.test(s)) s = s.replace(headOpen, function (m) { return m + '\n<meta name="viewport" content="width=device-width, initial-scale=1">'; });
        if (!/<title>[^<]+<\/title>/i.test(s)) { var t = (/<h1[^>]*>([^<]{2,80})<\/h1>/i.exec(s) || [])[1] || name; s = /<title>\s*<\/title>/i.test(s) ? s.replace(/<title>\s*<\/title>/i, '<title>' + t.trim() + '</title>') : s.replace(/<\/head>/i, '<title>' + t.trim() + '</title>\n</head>'); }
      }
      if (want.alt) s = s.replace(/<img\b(?![^>]*\salt=)([^>]*)>/gi, '<img alt=""$1>');
      if (want.btntype) s = s.replace(/<form[\s\S]*?<\/form>/gi, function (form) { return form.replace(/<button\b(?![^>]*\stype=)/gi, '<button type="submit"'); });
      if (want.noopener) s = s.replace(/<a\b([^>]*target=["']_blank["'][^>]*)>/gi, function (m, a) { return /\srel=/.test(a) ? (/noopener/.test(a) ? m : m.replace(/\srel=(["'])/, ' rel=$1noopener noreferrer ')) : '<a' + a + ' rel="noopener noreferrer">'; });
      if (want.noscript && !/<noscript/i.test(s)) s = s.replace(/<body([^>]*)>/i, '<body$1>\n<noscript><p style="font:20px sans-serif;padding:24px">This page needs JavaScript. Please turn it on, or open it in a current browser.</p></noscript>');
      var css = (want.motion ? FIX_CSS.motion : '') + (want.focus ? FIX_CSS.focus : '');
      if (css) { s = s.replace(/<style id="qc-fixes">[\s\S]*?<\/style>\n?/i, ''); s = s.replace(/<\/head>/i, styleBlock(css) + '\n</head>'); }
      if (want.gridmin) s = s.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, function (st) { return gridMin(st); });
      return s;
    }, log, 'page fixes (' + Object.keys(want).filter(function (k) { return /meta|alt|btntype|noopener|noscript|motion|focus|gridmin/.test(k); }).join(', ') + ')');
  });
  if (want.gridmin) cssFiles(folder).forEach(function (f) { edit(folder, f.rel, gridMin, log, 'grid columns can shrink on small screens'); });
  if (want.debugger) core.walk(folder).filter(function (f) { return !f.dir && /\.(m?js|html?)$/i.test(f.rel); }).forEach(function (f) { edit(folder, f.rel, function (s) { return s.replace(/^[ \t]*debugger;?[ \t]*\n/gm, '').replace(/\bdebugger;\s*/g, ''); }, log, 'removed debugger statements'); });
  if (want.case) (results.issues || []).filter(function (i) { return i.check === 'S1-PKG-CASE'; }).forEach(function (i) { var m = /^Path case differs from the file name: (.+) vs (.+)$/.exec(i.title), file = (i.where || '').split(':')[0]; if (!m || !fs.existsSync(path.join(folder, file))) return; var wrong = m[1], right = path.posix.basename(m[2]), wrongBase = path.posix.basename(wrong);
    edit(folder, file, function (s) { return s.split(wrong).join(wrong.slice(0, wrong.length - wrongBase.length) + right); }, log, 'path case corrected: ' + wrong + ' -> ' + right); });
  if (want.junk) core.walk(folder).filter(function (f) { return !f.dir && JUNK.test(f.rel); }).forEach(function (f) { fs.unlinkSync(f.abs); deleted.push(f.rel); log.push({ file: f.rel, change: 'deleted leftover file (kept in the backup)' }); });
  if (want.readme && !fs.existsSync(path.join(folder, 'README.md'))) { var ver = ''; ['manifest.json', 'package.json'].forEach(function (m) { try { ver = ver || JSON.parse(fs.readFileSync(path.join(folder, m), 'utf8')).version || ''; } catch (e) {} });
    fs.writeFileSync(path.join(folder, 'README.md'), '# ' + name + '\n\n' + (ver ? 'Version ' + ver + '.\n\n' : '') + '## How to run\nOpen `' + entry + '` through a web server (for example the QC Simulator, `npx serve`, or any static host such as GitHub Pages). Some features (sound, saved progress) need a web server rather than a double-click.\n\n## Files\n- `' + entry + '`: the start page\n- `assets/`: styles, scripts, images, sounds and fonts\n\n## Quality\nChecked with the QC Simulator (four-stage frontend QC). See the latest QC report for open items.\n');
    created.push('README.md'); log.push({ file: 'README.md', change: 'created' }); }
  if (want.imsfiles && fs.existsSync(path.join(folder, 'imsmanifest.xml'))) edit(folder, 'imsmanifest.xml', function (s) {
    var list = core.walk(folder).filter(function (f) { return !f.dir && f.rel !== 'imsmanifest.xml' && !/(^|\/)(\.git|node_modules)\//.test(f.rel); }).map(function (f) { return f.rel; }).sort();
    var m = /(<resource\b[^>]*>)([\s\S]*?)(<\/resource>)/.exec(s); if (!m) return null; var ind = (/\n([ \t]*)<file /.exec(m[2]) || [, '  '])[1];
    return s.replace(m[0], m[1] + '\n' + list.map(function (r) { return ind + '<file href="' + r.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"/>'; }).join('\n') + '\n ' + m[3]); }, log, 'file list rewritten to match the package');
  if (want.webp) { var imgs = core.walk(folder).filter(function (f) { return !f.dir && /\.(png|jpe?g|gif)$/i.test(f.rel); });
    if (imgs.length) { var script = 'const sharp=require(' + JSON.stringify(require.resolve('sharp')) + ');(async()=>{for(const [a,b] of ' + JSON.stringify(imgs.map(function (f) { return [f.abs, f.abs.replace(/\.(png|jpe?g|gif)$/i, '.webp')]; })) + '){await sharp(a,{animated:true}).webp({quality:82}).toFile(b);}})().catch(e=>{console.error(e.message);process.exit(1)})';
      require('child_process').execFileSync(process.execPath, ['-e', script], { stdio: 'pipe', timeout: 120000 });
      var map = imgs.map(function (f) { return [f.rel, f.rel.replace(/\.(png|jpe?g|gif)$/i, '.webp')]; });
      core.walk(folder).filter(function (f) { return !f.dir && /\.(html?|css|m?js|json|xml)$/i.test(f.rel); }).forEach(function (f) { edit(folder, f.rel, function (s) { var t = s; map.forEach(function (p) { var a = path.posix.basename(p[0]), b = path.posix.basename(p[1]); t = t.split(p[0]).join(p[1]).split('/' + a).join('/' + b).split('"' + a).join('"' + b).split("'" + a).join("'" + b).split('(' + a).join('(' + b); }); return t; }, log, 'image references now point to the WebP files'); });
      imgs.forEach(function (f) { created.push(f.rel.replace(/\.(png|jpe?g|gif)$/i, '.webp')); fs.unlinkSync(f.abs); deleted.push(f.rel); log.push({ file: f.rel, change: 'converted to WebP (original kept in the backup)' }); }); } }
  if (want.dblspace) core.walk(folder).filter(function (f) { return !f.dir && /assets\/js\/(narration|project|content-data)\.js$/i.test(f.rel); }).forEach(function (f) { edit(folder, f.rel, function (s) { return s.replace(/(["'`])((?:\\.|(?!\1)[^\n]){6,400}?)\1/g, function (m, q, body) { return /\s/.test(body) && /[a-z]{2}/i.test(body) ? q + body.replace(/([^\s]) {2,}(?=[^\s])/g, '$1 ') + q : m; }); }, log, 'double spaces in learner text replaced'); });
  return { log: log, created: created, deleted: deleted, plan: P };
}
function gridMin(s) { return s.replace(/minmax\(\s*(\d{3,4}px)\s*,/g, function (m, px) { return 'minmax(min(' + px + ', 100%),'; }); }

function restore(folder, backupDir, created) {
  if (!fs.existsSync(backupDir)) throw new Error('No backup found');
  (created || []).forEach(function (rel) { try { fs.unlinkSync(path.join(folder, rel)); } catch (e) {} });
  core.copyDir(backupDir, folder); return true;
}
module.exports = { plan: plan, apply: apply, restore: restore, FIXERS: FIXERS };
