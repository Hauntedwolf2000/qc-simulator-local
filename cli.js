#!/usr/bin/env node
/* cli.js <folder> [--stages 1,2,3,4] [--no-rubric] [--no-playwright]   Runs the same QC as the UI and prints progress; exit 0 = Ready, 1 = not ready, 2 = crash. */
var path = require('path'), run = require('./lib/run');
var a = process.argv.slice(2), folder = a[0], si = a.indexOf('--stages'), stages = si > 0 ? a[si + 1].split(',').map(Number) : [1, 2, 3, 4];
if (!folder) { console.log('usage: node cli.js <folder> [--stages 1,2,3,4] [--no-rubric] [--no-playwright]'); process.exit(2); }
run({ folder: folder, stages: stages, rubric: a.indexOf('--no-rubric') < 0, playwright: a.indexOf('--no-playwright') < 0, sop: a.indexOf('--sop') > 0 ? (a[a.indexOf('--sop') + 1] === 'all' || !a[a.indexOf('--sop') + 1] ? require('./lib/sop').CATALOG.map(function (c) { return c.id; }) : a[a.indexOf('--sop') + 1].split(',')) : [] }, function (e) {
  if (e.type === 'stage') console.log('[stage ' + e.stage + '] ' + e.status + (e.note ? ' ' + e.note : ''));
  else if (e.type === 'log') console.log('  ' + e.msg);
  else if (e.type === 'check' && e.check.status !== 'Pass') console.log('  ' + e.check.status.padEnd(10) + e.check.id + '  ' + e.check.detail.slice(0, 140));
  else if (e.type === 'done') console.log('\n' + e.decision.decision + ': ' + e.decision.why + '\nReport: ' + path.join(__dirname, e.report.replace(/^\//, '')));
}, path.join(__dirname, 'runs'), {}).then(function (r) { process.exit(r.decision.decision === 'Ready' ? 0 : 1); }).catch(function (e) { console.log('CRASH', e); process.exit(2); });
