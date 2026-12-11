# QC Simulator setup: installs whatever is missing so the folder runs on any Windows 10 or 11 PC (64-bit).
# Safe to run again: each step is skipped when it is already done.
#   1. Node.js 20.9 or newer. If the PC has none (or an older one), a portable Node 22 LTS is put in tools\node (no admin rights needed).
#   2. The tool's libraries (node_modules), from package-lock.json.
#   3. Browser engines: Edge or Chrome is used when installed; otherwise Playwright's Chromium is downloaded.
#      WebKit (Safari engine), Firefox and ffmpeg (video) are added for the Playwright suite.
# Engines go to tools\ms-playwright when that folder exists (portable copy), otherwise to the usual per-user folder.
param([switch]$ForcePortableNode, [switch]$SkipEngines, [switch]$Quiet)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}
$ProgressPreference = 'SilentlyContinue'
function Say($m) { if (-not $Quiet) { Write-Host $m } }
function Fail($m) { Write-Host ''; Write-Host "SETUP STOPPED: $m" -ForegroundColor Red; exit 1 }

# ---------- 0. Windows and CPU ----------
$os = [Environment]::OSVersion.Version
if ($os.Major -lt 10) { Fail "Windows 10 or 11 is needed (this is Windows $($os.Major).$($os.Minor))." }
$arch = $env:PROCESSOR_ARCHITECTURE; if ($env:PROCESSOR_ARCHITEW6432) { $arch = $env:PROCESSOR_ARCHITEW6432 }
if ($arch -eq 'AMD64') { $nodeArch = 'x64' } elseif ($arch -eq 'ARM64') { $nodeArch = 'arm64' } else { Fail "A 64-bit Windows is needed (this PC reports $arch)." }

# ---------- 1. Node.js ----------
function NodeOk($exe) { try { $v = (& $exe -v) 2>$null; if ($v -match '^v(\d+)\.(\d+)') { $maj = [int]$Matches[1]; $min = [int]$Matches[2]; return ($maj -gt 20 -or ($maj -eq 20 -and $min -ge 9)) } } catch {} return $false }
$portable = Join-Path $Root 'tools\node\node.exe'
$node = $null
if ((Test-Path $portable) -and (NodeOk $portable)) { $node = $portable }
elseif (-not $ForcePortableNode) { $sys = Get-Command node -ErrorAction SilentlyContinue; if ($sys -and (NodeOk $sys.Source)) { $node = $sys.Source } }
if (-not $node) {
  if ($ForcePortableNode) { Say 'Downloading a portable Node.js 22 LTS (about 30 MB) into tools\node ...' } else { Say 'Node.js 20.9 or newer was not found. Downloading a portable Node.js 22 LTS (about 30 MB) into tools\node ...' }
  try { $index = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -UseBasicParsing } catch { Fail "Could not reach nodejs.org to download Node.js. Connect to the internet, or install Node.js 22 LTS from https://nodejs.org and run this again. ($($_.Exception.Message))" }
  $rel = $index | Where-Object { $_.version -like 'v22.*' -and $_.lts } | Select-Object -First 1
  if (-not $rel) { Fail 'No Node.js 22 LTS release found on nodejs.org.' }
  $name = "node-$($rel.version)-win-$nodeArch"
  $zip = Join-Path $env:TEMP "$name.zip"
  Invoke-WebRequest -Uri "https://nodejs.org/dist/$($rel.version)/$name.zip" -OutFile $zip -UseBasicParsing
  $tmp = Join-Path $env:TEMP "qcsim_node_$([guid]::NewGuid().ToString('N'))"
  Expand-Archive -Path $zip -DestinationPath $tmp -Force
  $dest = Join-Path $Root 'tools\node'
  if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
  New-Item -ItemType Directory -Force (Join-Path $Root 'tools') | Out-Null
  Move-Item (Join-Path $tmp $name) $dest
  Remove-Item -Recurse -Force $tmp, $zip -ErrorAction SilentlyContinue
  $node = $portable
  if (-not (NodeOk $node)) { Fail 'The downloaded Node.js does not start.' }
}
$nodeDir = Split-Path -Parent $node
$env:Path = "$nodeDir;$env:Path"
$npm = Join-Path $nodeDir 'npm.cmd'
if (-not (Test-Path $npm)) { $c = Get-Command npm.cmd -ErrorAction SilentlyContinue; if ($c) { $npm = $c.Source } else { Fail 'npm was not found next to Node.js.' } }
Say "Node.js $(& $node -v) ($node)"

# ---------- 2. libraries ----------
$need = @('playwright-core', '@playwright/test', 'sharp', 'docx', 'axe-core', 'parse5', 'css-tree', 'adm-zip')
$missing = $need | Where-Object { -not (Test-Path (Join-Path $Root "node_modules\$_\package.json")) }
$sharpOk = $true; if (-not $missing) { & $node -e "require('sharp')" 2>$null; if ($LASTEXITCODE -ne 0) { $sharpOk = $false } }
if ($missing -or -not $sharpOk) {
  Say 'Installing the tool''s libraries (one time, needs the internet) ...'
  if (Test-Path (Join-Path $Root 'package-lock.json')) { & $npm ci --no-audit --no-fund --loglevel=error } else { & $npm install --no-audit --no-fund --loglevel=error }
  if ($LASTEXITCODE -ne 0) { Fail 'npm could not install the libraries. Check the internet connection (or a proxy) and run this again.' }
  & $node -e "require('sharp');require('playwright-core');require('docx')"
  if ($LASTEXITCODE -ne 0) { Fail 'The libraries were installed but do not load. Delete the node_modules folder and run this again.' }
}
Say 'Libraries ready.'

# ---------- 3. browser engines ----------
$portableEngines = Join-Path $Root 'tools\ms-playwright'
if (Test-Path $portableEngines) { $env:PLAYWRIGHT_BROWSERS_PATH = $portableEngines }
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe", "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if ($edge) { Say "Browser: Microsoft Edge ($edge)" } elseif ($chrome) { Say "Browser: Google Chrome ($chrome)" } else { Say 'Browser: neither Edge nor Chrome is installed; Playwright''s Chromium will be used.' }
if (-not $SkipEngines) {
  $cli = Join-Path $Root 'node_modules\playwright-core\cli.js'
  $want = @('webkit', 'ffmpeg', 'firefox'); if (-not $edge -and -not $chrome) { $want = @('chromium') + $want }
  $check = & $node -e "const pw=require('playwright-core'),fs=require('fs');const out=[];for(const n of process.argv.slice(1)){try{const p=n==='ffmpeg'?null:pw[n].executablePath();out.push(n+'='+(p&&fs.existsSync(p)?1:0))}catch(e){out.push(n+'=0')}}console.log(out.join(' '))" @want 2>$null
  $todo = @(); foreach ($n in $want) { if ($n -eq 'ffmpeg') { $base = $env:PLAYWRIGHT_BROWSERS_PATH; if (-not $base) { $base = "$env:LOCALAPPDATA\ms-playwright" }; if (-not (Get-ChildItem -Path $base -Filter 'ffmpeg*' -ErrorAction SilentlyContinue)) { $todo += $n } } elseif ($check -notmatch "$n=1") { $todo += $n } }
  if ($todo.Count) {
    Say "Downloading browser engines: $($todo -join ', ') (about 100 MB each, one time) ..."
    & $node $cli install @todo
    if ($LASTEXITCODE -ne 0) { Say 'Some engines could not be downloaded. The tool still runs; the Playwright suite marks them Not Tested. Press "Install browser engines" in the tool to try again.' }
  }
  Say 'Browser engines ready.'
}
Say 'Setup complete.'
exit 0
