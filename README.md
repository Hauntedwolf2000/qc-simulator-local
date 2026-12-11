# QC Simulator

A local tool that runs the **four-stage frontend master QC protocol** (`Frontend_Master_QC_Four_Stages.docx`) on any project folder.
You pick a folder in the UI, it plays the project like a user, streams every screen it tests, and gives a release decision with a full report.

## Start
Double-click **`Start QC Simulator.bat`**. It installs anything missing (see below), then the page opens at http://localhost:4848/.
Or run `node server.js` in this folder. The server only accepts connections from this computer.

1. **Project folder**: paste a path, pick one from the list, or press **Browse** (Windows folder picker). It works with any project: a plain website, a multi-page site (every HTML page is tested), a built app (finds `dist/`, `build/`, `public/`), a Ulipsu project, or a **.zip** package. For a folder that holds several projects, tick **Test all projects** and they run one after another with a summary table.
2. **Stages**: all four are on by default. For a Ulipsu digital project you can also run the 34-line project rubric.
3. **Run QC simulation**. The **progress bar** shows the overall percentage, the step being done and the time left (it learns from earlier runs of the same folder). The **Live simulation** screen streams the test browser in real time, with a red box and label on whatever is about to be clicked or typed into; the strip below keeps a screenshot of every step (click one to look, **Back to live** to return).
4. When it finishes: the decision (**Ready**, **Conditionally Ready** or **Not Ready**), plus **Open full report**, **Issues CSV** and **JSON**. The tool then **asks whether to create a Word document**: one .docx per project with every issue, its screenshot with the problem boxed in red and numbered, an error comment (what is wrong, what should happen, why it matters, how to fix it), the quoted source lines for code findings, the full checklist and a sign-off table. Untick "Ask me at the end" to skip the question; the **Word document** button stays available.

Command line (same checks, no UI): `node cli.js "<folder>" [--stages 1,2,3,4] [--no-rubric]` (exit code 0 = Ready).

## Use it on another PC (Windows 10 or 11, 64-bit)
**Start QC Simulator.bat** runs **Setup.ps1** first, which installs whatever is missing, then starts the tool. Nothing needs admin rights.
1. **Node.js**: uses the PC's Node.js if it is 20.9 or newer; otherwise downloads a portable Node.js 22 LTS into `tools\node`.
2. **Libraries**: installs `node_modules` from `package-lock.json` when they are missing or broken.
3. **Browsers**: uses Microsoft Edge (built into Windows 10 and 11) or Google Chrome, machine-wide or per-user. If neither is there it downloads Playwright's Chromium. It also adds WebKit, Firefox and ffmpeg for the Playwright suite.

Two ways to move it:
- **Offline**: double-click **Make portable ZIP.bat**. It writes `dist\QC-Simulator-v<version>-portable.zip` with the tool, the libraries, Node.js 22 LTS and the browser engines. Extract it anywhere on the other PC (a USB stick works) and double-click **Start QC Simulator.bat** in the `QC-Simulator` folder. No internet needed.
- **Small**: `node scripts\pack.js --lite` makes a 20 MB ZIP (tool and libraries). On first start it downloads Node.js (if needed) and the engines.

Notes: Windows 7 and 8 and 32-bit Windows are not supported (Node.js and the image library need 64-bit Windows 10 or later). The Ulipsu project rubric needs the digital-project-builder skill on that PC; without it the rubric option is skipped. Behind a proxy, set `HTTPS_PROXY` before the first start.

## The flow
The page is four steps, shown at the top: **1 Project** (folder, ZIP or a folder of projects; project tools: visual editor, record a Playwright test; earlier runs), **2 What to check** (presets Everything, SOP compliance, Quick; the four stages, the Playwright suite, the Ulipsu rubric, every Digital Project SOP rule; what to do when the run ends), **3 Run** (progress, stages, live view; Stop) and **4 Results** (decision, report, Word document, fixes, issues, checklist, log). You can go back to any step. The choices are remembered.

## Digital Project SOP v2.2
Step 2 lists every rule of the Digital Project SOP the tool can check (60 rules in 13 sections), each with a tick box. Pick sections or single rules.
- **files**: read from the package (codes and names, package layout, fonts and licences, colour tokens and state colours, banned words, fixed wording, weights and task types, content-data and manifest fields, imsmanifest.xml, SCORM zips, size, WebP, no external requests, handover files).
- **browser**: the project is opened (1920 x 1080 stage and scaling, rotate message, no scrolling, nothing under 28 px, header/footer zones, tap targets, contrast, learner state, preview banner, six screen sizes).
- **LMS**: the project is played to the certificate against a fake SCORM 2004 and a fake SCORM 1.2 API that record every call: Initialize once, incomplete + suspend while playing, completed with the score out of 1000 (Rank Points out of 100 for 1.2), no downgrade after submit, relaunch opens the certificate, Terminate once, suspend_data limits, all right first try = 1000.
- **from the run** and **by hand**: settled by the rubric or the path explorer, or marked Not Tested with what to do (1000-seed solver test, a real LMS).

Rules marked **auto-fix** are fixed when you say yes at the end (imsmanifest file list, WebP conversion, double spaces, reduced motion), with a backup and Undo. Everything else goes to the Word document with the SOP section to follow. Command line: `node cli.js <folder> --sop all` (or `--sop SOP-4.1,SOP-13.2`).

## Fix automatically, then only the rest goes in the document
After a run the tool asks **"Fix the issues automatically?"** (untick "Ask me at the end whether to fix" to skip). It lists what it can fix safely, without changing how the project behaves: missing page language, title, charset, viewport; image alt attributes; explicit form button types; rel="noopener" on new-tab links; debugger statements; leftover files (.DS_Store, .log, .map, .bak); file-path letter case; a reduced-motion rule; a visible keyboard focus outline; a no-JavaScript message; a README; grid columns that are too wide on phones.
If you say yes it (1) backs the folder up, (2) applies the fixes to your folder, (3) runs the whole QC again to verify them, (4) asks about the Word document, which then contains **only the issues that could not be fixed**, plus a list of what was fixed and verified. **Undo the fixes** puts the folder back exactly as it was. Only issues the tool actually changed are counted as fixed; anything that merely did not show up again is listed separately.

## Visual editor: change anything yourself
**Open in visual editor** (under the folder), **Visual editor** (after a run) or **Fix it in the visual editor** (on an issue, opens at that screen size and page).
- **Select** mode: hover shows the element's box (margin orange, padding green, content blue) and size; click to edit it. **Interact** mode: use the page normally to reach another screen, then switch back.
- Change the **text**, **font** (family, size, weight, style, line height, letter spacing, colour, background, alignment), the **box model** (margin, padding, border width/colour/style, radius, width, height, max width, display, gap) or **Remove (hide)** the element. Everything shows live. **Select parent**, **Reset element**, **Undo change** (Ctrl+Z), and remove single changes from the list.
- **Apply at**: all screen sizes, this width and smaller, or wider only. **Apply to all matching elements** changes every element of the same kind (for example all cards).
- **Save to project** backs the folder up, writes style changes to `qc-edits.css` (linked from every page; the list is kept in `qc-edits.json` so you can keep editing later) and replaces changed text in the source file that holds it (HTML or script). Text that is built by code at run time cannot be found; the editor says so and names the closest file. **Undo this save** restores the backup. **Re-test this project** runs the QC again.
- Ulipsu projects: text you change in the editor is changed in `narration.js`/`project.js` of the built folder; re-record the voice for changed instructions, and copy changes back to the project source before the next build, or they will be overwritten.

## Every path
- **Ulipsu projects**: every variant x every branch combination is played to the certificate (branches are forced through each alternative), plus every variant with every answer revealed. The report has a table of every path with the tasks it took, where it ended, the score and any screen problems.
- **Other sites**: a navigation map. From the start page the tool clicks each control, then each control on the page that opens, and so on up to 4 clicks deep (30 states), replaying the route each time. Broken routes, errors, empty pages and dead ends are reported with the exact click route.

## Storage and cache
**Storage and cache** (top right) lists every run per project with its size, screenshots and backup. Delete selected runs, delete only screenshots (reports stay), delete all runs of a project, delete editor backups, or **Clear cache** (temporary copies). Project folders themselves are never deleted from here.

## What each stage does
| Stage | Protocol section | What the tool does |
|---|---|---|
| 1 Static code audit | 1A, 1B, 1C | HTML parse errors (parse5), lang/title/charset/viewport, duplicate ids, headings, alt text, button types, blocking scripts; CSS parse and validation (css-tree), !important, duplicate rules, undefined variables, z-index, reduced motion, focus styles; JS syntax, eval, debugger/console, unguarded storage, unhandled promises, timers, TODO, duplicate globals; JSON validity; README and version; secrets, unsafe HTML building, target=_blank, CSP, inline handlers; CDN/remote dependencies, missing files, letter-case mismatches, junk files, large assets, unreferenced files, file:// limits |
| 2 Runtime and visual | 2A, 2B, 2C | First load: console errors, failed requests, MIME, LCP/CLS/DOM/bytes; axe-core WCAG 2.2 AA scan; Tab through every control (visible focus, traps); 11 screen sizes (320 to 2560, portrait, landscape, short) and 125/150/200% zoom: sideways scroll, clipped text, overlapping controls, broken or stretched images, tap targets; **simulation** (Ulipsu: the whole journey to the certificate, score check, Help dialog and Escape, Restart confirmation, refresh mid-way; other sites: clicks every control once, fills forms with synthetic data, checks dialogs close with Escape, follows internal links); reduced motion at runtime; opening from file://; Google Chrome as a second browser |
| 3 Stress and negative | 3A, 3B | Abnormal input in every text field (empty, spaces, 5000 characters, emoji/Unicode, HTML/script injection, CSV formula, negative/huge/decimal numbers, invalid dates) with an XSS tripwire; rapid repeated clicks; resize storm; keyboard spam; 3 repeats under 4x CPU slowdown (long tasks, memory growth); slow 3G; network cut after loading; CDN blocked; CSS, JavaScript and images blocked; storage disabled, full and corrupted; two tabs at once; tab closed mid-task (Ulipsu) |
| 4 Regression and release | 4A, 4B | Compares with the previous run of the same folder: changed files, earlier issues verified fixed or still open, new P0-P2 issues, screenshot differences, slower load; clean extraction hosted under a sub-folder; release decision |

Ulipsu projects are recognised automatically. The rubric option adds the project's own 34-line rubric (`tools/audit.js` in the digital-project-builder skill): wrong, hint and reveal screens, scoring through the real screens, PDF order and layout, SCORM 2004 and 1.2, resume and voice timing.

## Rules it follows from the protocol
- Tests run on a **safe copy** in the temp folder. Your folder is never changed.
- Every check is recorded as **Pass, Fail, N/A, Blocked or Not Tested** with the reason. A stage that cannot finish is marked Blocked and its tests do not count as passes.
- Every issue has the mandatory fields: ID, category, finding type, file/line or page, description, environment, test data, steps, expected and actual result, suspected root cause, impact, severity **P0 to P4**, recommendation, regression risk, evidence, owner, status and verification method.
- Decision: **Not Ready** if any P0/P1 is open, a critical test is blocked, or Stage 2 or 3 was not run; **Conditionally Ready** if P2 issues are open; **Ready** otherwise.
- Runs are repeatable: page randomness is seeded the same way every time, so a retest uses the same test data and screenshots can be compared.
- The CSV export neutralises spreadsheet formulas.

## Playwright suite
On by default (option **Playwright suite**; `--no-playwright` on the command line). It runs after Stage 2 and adds what Playwright can do beyond the four stages:

| Playwright feature | What the tool does with it |
|---|---|
| Other browser engines | Loads the project in the **Safari engine (WebKit)** and **Firefox** at 1366 and 390 px (Ulipsu: plays the first screens): errors, blank pages, layout problems. An engine that is not installed or does not start is marked Not Tested with the reason. |
| Device profiles | Pixel 7, Galaxy S24, iPhone 15 (portrait and landscape), iPad, iPad Pro landscape, with touch, mobile user agent and pixel ratio. Checks the fit and **taps** the top control (taps go through Playwright's actionability checks, so a control under an overlay is not tapped). |
| Emulation | **Dark mode** (new colour-contrast failures), **high contrast / forced colours** (controls drawn only with background images), **print** layout plus an A4 **PDF**, other **languages and time zones** (German UTC+14, Arabic UTC-10, Japanese UTC+9). |
| Clock control | Starts the page one minute before midnight, runs past it, then jumps two hours: timers, dates and session timeouts must survive. |
| API request client | Every internal link and file referenced by every page is requested; broken ones are issues. **Download** links must deliver a file. |
| Accessibility tree (ariaSnapshot) | The first screen's tree is saved (`playwright/aria.yml`); controls without a name are issues; changes between runs with identical files are flagged. |
| Trace, video, HAR | The journey is recorded: **trace** (press **Open trace** for Trace Viewer: every action with before/after DOM snapshots, console and network), **video** (`journey.webm`, playable in the report) and the **network log** (`network.har`). |
| Playwright Test | A real Playwright Test suite is generated for the project (`playwright/suite`): load, every page, sideways scroll, broken images, **screenshot baseline**, keyboard, accessibility tree, every click route of the navigation map. It runs with Playwright Test on desktop Edge, Android phone, and (when WebKit works) desktop Safari, iPhone and iPad, with retries and traces on failure. Failures become issues with the failure screenshot; flaky tests are flagged. Baseline screenshots are carried to the next run, so later runs catch visual changes. The **Playwright report** button opens Playwright's HTML report. |
| Recorder (codegen) | **Record a test** opens the project in Playwright's recorder: click through it and the steps are written as a test. Recorded tests are kept per folder and run in every later QC run. |
| Your own CI | **Download test suite** gives a standalone folder: `npm i -D @playwright/test && npx playwright install && npx playwright test` (`--ui` for the interactive runner). It serves the project itself. |

**Install browser engines** downloads WebKit, Firefox and ffmpeg (video) from Playwright's CDN, about 250 MB. On this PC Firefox does not start (a Windows side-by-side error), so it is reported as Not Tested.

## What it cannot do (marked Not Tested in every report)
Real Android and iOS hardware and real Safari (the WebKit engine and device profiles are close, not identical); screen readers (NVDA, JAWS, VoiceOver); field performance on real devices; whether facts, wording and pictures are right. Static findings such as "HTML built by joining strings" are **potential risks** to confirm, not proven defects.

## Files
`server.js` (UI server), `cli.js`, `lib/` (`core`, `stage1` to `stage4`, `sim` simulation player, `run` orchestrator, `report`, `pwsuite` Playwright suite, `pwtests` generated Playwright Test suite), `public/` (UI), `runs/<folder-key>/<time>/` (report.html, results.json, issues.csv, frames/, playwright/), `runs/<folder-key>/recorded/` (recorded tests). The latest run of a folder is the baseline for its next regression.
