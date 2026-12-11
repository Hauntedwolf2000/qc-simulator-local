#!/usr/bin/env node
/* pack.js: makes a portable ZIP of the QC Simulator for another Windows 10 or 11 PC (64-bit).
     node scripts/pack.js            full offline copy: tool + libraries + Node.js + browser engines (WebKit, Firefox, ffmpeg)
     node scripts/pack.js --lite     small copy: tool + libraries only; Start QC Simulator.bat downloads Node.js and engines on first run
   Never included: runs/ (reports), .git, data/, logs. Uses tar.exe, built into Windows 10 (1803 and later) and 11. */
var fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
var ROOT = path.join(__dirname, '..'), lite = process.argv.indexOf('--lite') > 0, pkg = require(path.join(ROOT, 'package.json'));
var DIST = path.join(ROOT, 'dist'), name = 'QC-Simulator-v' + pkg.version + (lite ? '-lite' : '-portable'), out = path.join(DIST, name + '.zip'), TOP = 'QC-Simulator';
fs.mkdirSync(DIST, { recursive: true }); if (fs.existsSync(out)) fs.unlinkSync(out);

/* what goes in: every tracked file of the tool plus node_modules */
var skip = /^(runs|dist|data|\.git|tools|txt)$|\.log$/i;
var entries = fs.readdirSync(ROOT).filter(function (f) { return !skip.test(f); });
if (!fs.existsSync(path.join(ROOT, 'node_modules', 'playwright-core'))) { console.error('node_modules is missing: run Setup.ps1 (or npm ci) first.'); process.exit(1); }

/* staging folder: QC-Simulator\ with the tool, and Node.js and the engines under tools\ (Windows tar.exe cannot rename paths) */
var stage = fs.mkdtempSync(path.join(os.tmpdir(), 'qcsim_pack_')), top = path.join(stage, TOP), tools = path.join(top, 'tools');
console.log('Copying the tool and its libraries ...'); fs.mkdirSync(top, { recursive: true }); entries.forEach(function (e) { fs.cpSync(path.join(ROOT, e), path.join(top, e), { recursive: true }); });
var extra = [];
if (!lite) {
  /* Node.js 22 LTS (tested on Windows 10 and 11): fetched into tools\node by Setup.ps1 when this PC has no portable copy yet */
  var portableNode = path.join(ROOT, 'tools', 'node', 'node.exe');
  if (!fs.existsSync(portableNode)) { console.log('  getting a portable Node.js 22 LTS ...'); cp.spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'Setup.ps1'), '-ForcePortableNode', '-SkipEngines', '-Quiet'], { stdio: 'inherit' }); }
  if (!fs.existsSync(portableNode)) { console.error('Could not get a portable Node.js (no internet?). Use --lite, or put node.exe in tools\\node.'); process.exit(1); }
  fs.cpSync(path.join(ROOT, 'tools', 'node'), path.join(tools, 'node'), { recursive: true });
  var eng = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (fs.existsSync(path.join(ROOT, 'tools', 'ms-playwright'))) eng = path.join(ROOT, 'tools', 'ms-playwright');
  if (fs.existsSync(eng)) { var dst = path.join(tools, 'ms-playwright'); fs.mkdirSync(dst, { recursive: true });
    fs.readdirSync(eng).filter(function (d) { return /^(webkit|firefox|ffmpeg|winldd|chromium)/i.test(d) && !/^\.links/.test(d); }).forEach(function (d) { console.log('  engine ' + d); fs.cpSync(path.join(eng, d), path.join(dst, d), { recursive: true }); }); }
  else console.log('  no browser engines found on this PC: the copy will download them on first run');
}
console.log('Packing ' + (lite ? 'lite' : 'portable') + ' copy -> ' + out);
/* tar.exe (bsdtar, part of Windows): -a picks ZIP from the extension */
var args = ['-a', '-c', '-f', out, '-C', stage, TOP];
var r = cp.spawnSync(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), args, { stdio: 'inherit' });
fs.rmSync(stage, { recursive: true, force: true });
if (r.status !== 0) { console.error('tar failed (Windows 10 1803 or later is needed to make the ZIP).'); process.exit(1); }
console.log('Done: ' + (fs.statSync(out).size / 1048576).toFixed(0) + ' MB. Copy it to the other PC, extract it, and double-click "Start QC Simulator.bat" inside the QC-Simulator folder.');
