/* docreport.js: builds a Word document (.docx) from a finished run: summary, then every issue with an error comment and its
   evidence (the red-boxed screenshot for runtime problems, the quoted source lines for code problems), then the checklist and sign-off. */
var fs = require('fs'), path = require('path'), sharp = require('sharp');
var D = require('docx');
var SEV = ['P0', 'P1', 'P2', 'P3', 'P4'], SEVN = { P0: 'Critical', P1: 'High', P2: 'Medium', P3: 'Low', P4: 'Enhancement' }, SEVC = { P0: 'C62828', P1: 'C62828', P2: 'B45309', P3: '8A6D00', P4: '5B6678' };
var STC = { Pass: '1A7F37', Fail: 'C62828', 'N/A': '6B7380', Blocked: 'B45309', 'Not Tested': '8A6D00' }, STAGES = { 1: 'Static code audit', 2: 'Runtime and visual audit', 3: 'Stress and negative testing', 4: 'Regression and release' };

function T(text, o) { o = o || {}; return new D.TextRun(Object.assign({ text: String(text == null ? '' : text), font: 'Segoe UI', size: o.size || 20 }, o)); }
function P(children, o) { return new D.Paragraph(Object.assign({ children: [].concat(children), spacing: { after: 80 } }, o || {})); }
function cell(content, o) { o = o || {}; return new D.TableCell({ children: [].concat(content).map(function (c) { return typeof c === 'string' ? P(T(c, { size: 18, bold: o.bold, color: o.color })) : c; }), shading: o.fill ? { type: D.ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined, width: o.w ? { size: o.w, type: D.WidthType.PERCENTAGE } : undefined, margins: { top: 60, bottom: 60, left: 90, right: 90 } }); }
function table(rows, widths) { return new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: rows.map(function (r, i) { return new D.TableRow({ tableHeader: i === 0, children: r.map(function (c, j) { return c instanceof D.TableCell ? c : cell(c, { w: widths && widths[j], bold: i === 0, fill: i === 0 ? 'EEF2F7' : null }); }) }); }) }); }
async function img(file, maxW) { var buf = await sharp(file).resize({ width: 1400, withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer(), m = await sharp(buf).metadata(), w = Math.min(maxW || 600, m.width), h = Math.round(w * m.height / m.width); return new D.ImageRun({ type: 'jpg', data: buf, transformation: { width: w, height: h } }); }
function snippet(srcRoot, where) { var m = /^([^:|]+?\.(?:html?|css|m?js|json)):(\d+)/i.exec(where || ''); if (!m) return null; var f = path.join(srcRoot, m[1]); if (!fs.existsSync(f)) return null; var lines = fs.readFileSync(f, 'utf8').split(/\r?\n/), n = +m[2], a = Math.max(1, n - 2), b = Math.min(lines.length, n + 2), out = [];
  for (var i = a; i <= b; i++) out.push({ n: i, t: lines[i - 1].length > 160 ? lines[i - 1].slice(0, 157) + '...' : lines[i - 1], hit: i === n }); return { file: m[1], lines: out }; }
function comment(i) { var parts = [], what = i.actual && i.actual.length > 14 && !/^[\d\s.,]+$/.test(i.actual) && !/^(None|Missing)/.test(i.actual) ? i.actual : i.title + (i.actual && i.actual !== i.title ? ' (' + i.actual + ')' : ''); parts.push('What is wrong: ' + what + '.'); if (i.expected) parts.push('What should happen: ' + i.expected + '.'); if (i.impact) parts.push('Why it matters: ' + i.impact + '.'); parts.push('How to fix: ' + (i.recommendation || 'see the details') + '.'); if (i.type === 'Potential risk' || i.type === 'Manual verification') parts.push('This is a ' + i.type.toLowerCase() + ': confirm it before changing code.'); return parts.join(' ').replace(/\.\./g, '.'); }

module.exports = async function buildDoc(runDir, outFile) {
  var J = JSON.parse(fs.readFileSync(path.join(runDir, 'results.json'), 'utf8')), frames = path.join(runDir, 'frames'), d = J.decision || {}, sm = J.summary, kids = [];
  kids.push(P(T('Four-stage QC report', { size: 44, bold: true }), { heading: D.HeadingLevel.TITLE }));
  kids.push(P([T('Project: ', { bold: true }), T(J.folder)])); kids.push(P([T('Entry page: ', { bold: true }), T(J.entry), T('    Date: ', { bold: true }), T(J.started.replace('T', ' ').slice(0, 16)), T('    Duration: ', { bold: true }), T(J.durationSec + ' s')]));
  kids.push(P([T('Environment: ', { bold: true }), T([J.environment.browser, J.environment.mode].filter(Boolean).join(', ') + '. Tested on a safe copy; the source was not changed.')]));
  kids.push(P([T('Release decision: ', { bold: true, size: 26 }), T(d.decision, { bold: true, size: 26, color: d.decision === 'Ready' ? '1A7F37' : d.decision === 'Not Ready' ? 'C62828' : 'B45309' }), T('  ' + (d.why || ''), { size: 22 })], { spacing: { before: 160, after: 160 } }));
  kids.push(P(T('Summary', { bold: true, size: 30 }), { heading: D.HeadingLevel.HEADING_1 }));
  kids.push(table([['Severity', 'Meaning', 'Open issues']].concat(SEV.map(function (s) { return [cell(s, { bold: true, color: SEVC[s] }), SEVN[s], String(sm.bySev[s] || 0)]; })), [20, 50, 30]));
  kids.push(P(''));
  kids.push(table([['Check result', 'Count']].concat(['Pass', 'Fail', 'N/A', 'Blocked', 'Not Tested'].map(function (s) { return [cell(s, { bold: true, color: STC[s] }), String(sm.byStatus[s] || 0)]; })), [60, 40]));
  kids.push(P(''));
  var cats = Object.keys(sm.byCat).sort(function (a, b) { return sm.byCat[b] - sm.byCat[a]; }); if (cats.length) kids.push(table([['Category', 'Issues']].concat(cats.map(function (c) { return [c, String(sm.byCat[c])]; })), [70, 30]));
  if (J.regression) kids.push(P(T('Regression: ' + J.regression.fixed.length + ' earlier issue(s) verified fixed, ' + J.regression.still + ' still open, ' + J.regression.fresh + ' new. Files changed: ' + (J.regression.changed.join(', ') || 'none') + '.', { size: 20 }), { spacing: { before: 120 } }));
  if (J.paths && J.paths.length) { kids.push(P(T('Every path played (' + J.paths.length + ')', { bold: true, size: 26 }), { heading: D.HeadingLevel.HEADING_2, spacing: { before: 200 } })); kids.push(table([['Path', 'Ended', 'Score', 'Problems', 'Result']].concat(J.paths.map(function (p) { return [p.label, p.end, p.score + ' / ' + p.want, String(p.problems + p.errors), cell(p.ok ? 'Pass' : 'Fail', { bold: true, color: p.ok ? '1A7F37' : 'C62828' })]; })), [44, 14, 14, 12, 16])); }
  if (J.map && J.map.states.length) { kids.push(P(T('Navigation map (' + J.map.states.length + ' states)', { bold: true, size: 26 }), { heading: D.HeadingLevel.HEADING_2, spacing: { before: 200 } })); kids.push(table([['Depth', 'Route from the start page', 'Shows']].concat(J.map.states.slice(0, 40).map(function (x) { return [String(x.depth), x.route, x.title || '']; })), [10, 50, 40])); }
  /* what was fixed automatically (when this run is the re-test after fixes) */
  if (J.fixes) { kids.push(new D.Paragraph({ children: [new D.PageBreak()] })); kids.push(P(T('Fixed automatically and verified', { bold: true, size: 30 }), { heading: D.HeadingLevel.HEADING_1 }));
    kids.push(P(T('These issues were fixed in the project folder after the first run, then the whole QC was run again to verify them. A backup of the folder from before the fixes is kept at: ' + J.fixes.backup)));
    var vf = J.fixes.verified || []; if (!vf.length) kids.push(P(T('None of the attempted fixes could be confirmed by the re-test.', { italics: true }))); if ((J.fixes.notSeen || []).length) kids.push(P(T('Not seen in the re-test but not changed by the tool (may depend on timing or test data): ' + J.fixes.notSeen.map(function (f) { return f.title; }).join('; ') + '.', { size: 18, color: '5B6678' }), { spacing: { before: 120 } })); if (vf.length) kids.push(table([['Severity', 'Issue (verified fixed by the re-test)']].concat(vf.map(function (f) { return [cell(f.severity, { bold: true, color: SEVC[f.severity] }), f.title]; })), [16, 84]));
    kids.push(P(T('Changes made', { bold: true, size: 22 }), { spacing: { before: 160 } })); kids.push(table([['File', 'Change']].concat(J.fixes.log.slice(0, 80).map(function (l) { return [l.file, l.change]; })), [45, 55])); }
  /* issues */
  var issues = J.issues.slice().sort(function (a, b) { return SEV.indexOf(a.severity) - SEV.indexOf(b.severity) || a.stage - b.stage; });
  kids.push(new D.Paragraph({ children: [new D.PageBreak()] }));
  kids.push(P(T((J.fixes ? 'Issues that could not be fixed automatically' : 'Issues with screenshots and comments') + ' (' + issues.length + ')', { bold: true, size: 30 }), { heading: D.HeadingLevel.HEADING_1 })); if (J.fixes) kids.push(P(T('Each of these needs a person: a design, content or logic decision, or a fix the tool cannot make safely.', { italics: true })));
  if (!issues.length) kids.push(P(T('No issues were found.')));
  for (var k = 0; k < issues.length; k++) { var i = issues[k];
    kids.push(P([T(i.id + '  ', { bold: true, size: 24 }), T(i.severity + ' ' + SEVN[i.severity] + '  ', { bold: true, size: 24, color: SEVC[i.severity] }), T(i.title, { bold: true, size: 24 })], { heading: D.HeadingLevel.HEADING_2, spacing: { before: 280, after: 100 }, keepNext: true }));
    kids.push(new D.Paragraph({ children: [T('Comment: ', { bold: true, color: 'C62828' }), T(comment(i))], shading: { type: D.ShadingType.CLEAR, color: 'auto', fill: 'FDECEA' }, border: { left: { style: D.BorderStyle.SINGLE, size: 18, color: 'E53935', space: 6 } }, spacing: { after: 120 }, keepNext: true }));
    var ev = (i.evidence || []).filter(function (e) { return /\.jpg$/i.test(e) && fs.existsSync(path.join(frames, e)); })[0];
    if (ev) { try { kids.push(P(await img(path.join(frames, ev), 600), { alignment: D.AlignmentType.CENTER, keepNext: true })); kids.push(P(T('Screenshot ' + ev + (/_marked/.test(ev) ? ': problem areas boxed in red and numbered' : '') + ' (' + i.environment + ')', { size: 16, italics: true, color: '5B6678' }), { alignment: D.AlignmentType.CENTER })); } catch (e) {} }
    else { var sn = snippet(J.folder, i.where); if (sn) { kids.push(P(T('Source: ' + sn.file, { size: 16, bold: true, color: '5B6678' }), { keepNext: true })); sn.lines.forEach(function (l) { kids.push(new D.Paragraph({ children: [new D.TextRun({ text: String(l.n).padStart(5) + '  ' + l.t, font: 'Consolas', size: 17, bold: l.hit, color: l.hit ? 'C62828' : '2B3340' })], shading: { type: D.ShadingType.CLEAR, color: 'auto', fill: l.hit ? 'FDECEA' : 'F4F6FA' }, spacing: { after: 0 } })); }); kids.push(P('')); } }
    kids.push(table([
      ['Field', 'Detail'],
      ['Where', i.where || '-'], ['Stage / category', 'Stage ' + i.stage + ' (' + STAGES[i.stage] + ') / ' + i.category + ' / ' + i.type],
      ['Steps to reproduce', i.steps || (/:\d+/.test(i.where) ? 'Open ' + i.where.split(/[ ,|]/)[0] + ' and go to that line (static code finding, found without running the project).' : 'Static finding: inspect the files listed under Where.')], ['Expected', i.expected || '-'], ['Actual', i.actual || '-'],
      ['Recommended fix', i.recommendation || '-'], ['Environment / test data', (i.environment || '-') + ' / ' + (i.testData || '-')],
      ['Root cause / regression risk', (i.rootCause || '-') + ' / ' + (i.regressionRisk || '-')], ['Status / retest', i.status + ' / ' + i.retest + (i.count > 1 ? ' (seen ' + i.count + ' times)' : '')]], [26, 74]));
  }
  /* checklist */
  kids.push(new D.Paragraph({ children: [new D.PageBreak()] }));
  kids.push(P(T('Checklist: every check and its result', { bold: true, size: 30 }), { heading: D.HeadingLevel.HEADING_1 }));
  [1, 2, 3, 4].forEach(function (s) { var cs = J.checks.filter(function (c) { return c.stage === s; }); if (!cs.length) return; kids.push(P(T('Stage ' + s + ': ' + STAGES[s] + ' (' + cs.length + ' checks)', { bold: true, size: 24 }), { heading: D.HeadingLevel.HEADING_2, spacing: { before: 200 } }));
    kids.push(table([['Result', 'Check', 'Details']].concat(cs.map(function (c) { return [cell(c.status, { bold: true, color: STC[c.status] }), c.title, (c.detail || '').slice(0, 300)]; })), [14, 38, 48])); });
  kids.push(P(T('Not covered by automation', { bold: true, size: 24 }), { heading: D.HeadingLevel.HEADING_2, spacing: { before: 240 } }));
  J.checks.filter(function (c) { return c.status === 'Not Tested' || c.status === 'Blocked'; }).forEach(function (c) { kids.push(P([T(c.title + ': ', { bold: true }), T(c.status + '. ' + c.detail)], { bullet: { level: 0 } })); });
  kids.push(P(T('Facts, wording and pictures match the storyboard (human review). Field performance on real devices. Automated checks do not establish full WCAG conformance.'), { bullet: { level: 0 } }));
  kids.push(P(T('Sign-off', { bold: true, size: 24 }), { heading: D.HeadingLevel.HEADING_2, spacing: { before: 240 } }));
  kids.push(table([['Field', 'Value'], ['Reviewer', ''], ['Release version', J.version || ''], ['Review date', J.finished.slice(0, 10)], ['Approver', ''], ['Decision', d.decision]], [35, 65]));
  var doc = new D.Document({ creator: 'QC Simulator', title: 'QC report ' + path.basename(J.folder), styles: { default: { document: { run: { font: 'Segoe UI', size: 20 } } } },
    sections: [{ properties: { page: { margin: { top: 900, bottom: 900, left: 900, right: 900 } } }, footers: { default: new D.Footer({ children: [P([T('QC report: ' + path.basename(J.folder) + '   Page ', { size: 16, color: '5B6678' }), new D.TextRun({ children: [D.PageNumber.CURRENT], size: 16, color: '5B6678' })], { alignment: D.AlignmentType.RIGHT })] }) }, children: kids }] });
  fs.writeFileSync(outFile, await D.Packer.toBuffer(doc)); return outFile;
};
