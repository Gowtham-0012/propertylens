# PropertyLens · Local redesign handoff

Branch `redesign/figma-ui` · baseline `814b664`. All changes stay local.

## Design and scope

The [Figma Make preview](https://www.figma.com/make/pU0qouYXcVaHJVwg2cwJU1/Refresh-Website-UI?t=bfE6iZ0WjVbXnaok-1&preview-route=%2F%23home) and the saved reference informed the shell, Home, location, empty History, About and Settings. Authentication, later steps, populated History, historical versions, dialogs and failure states were designed from the existing app and shared styling. Those states were not independently verified in Figma.

DM Sans and Newsreader are self-hosted. Paper, panel, moss and clay colors replace navy and gold. The house photograph has two local sizes and clearly identified sample observations. The [design log](redesign-plan.md) records the image [source](https://images.unsplash.com/photo-1570129477492-45c003edd2be), [license](https://unsplash.com/license), breakpoints and control decisions.

## Local checkpoints

| Phase | Commit | Work |
| --- | --- | --- |
| 2 | `90d60da` | Design tokens, typography and baseline audit |
| 3 | `8971ba5` | Shell, keyboard navigation, mobile menu and footer |
| 4 | `239c4a4` | Pages, editorial home, sample imagery and responsive assessment |
| 5 | `b3bff3a` | Prevent interrupted step saves and preserve the open editor |
| 6 | `83e2897` | Session, upload and deletion states |
| 7 | `544b585` | Focus, touch controls and form readability |
| 8 | `7b1c20e` | Repeatable isolated mobile browser regression |
| 9 | This document's commit | Handoff and final verification |

## Verification

- Each checkpoint used the production frontend build, 9 JavaScript cases and the same 49 non-destructive Python cases. The selected tests passed. The design log lists the 11 excluded cases.
- Headless Edge served the built app on loopback with temporary storage, disabled startup lifespan, external browser requests blocked and provider credentials disabled. No regular database was opened by the walkthrough.
- Tested 360, 390, 768, 1024, 1440 and 1920 px. Verified 132 full-page PNG files covering 22 states. No page overflow, console errors, page exceptions or unexpected HTTP errors in the final capture run. Axe ran 56 color-contrast checks, with zero failures or incomplete results. This is a partial accessibility check.
- Checked keyboard focus, Escape, menu navigation, reduced motion, sample interactions, protected routes, registration, re-login, sign-out, expiry after removing the session cookie, a second account with no visible records, direct History loading and the unknown URL redirect.
- Checked invalid uploads and recovery, manual location, photo consent, real synthetic image processing, metadata retention on Back, manual review, pending notes with an open editor, adding and editing a finding, approval, saving, report preview and downloads. PDF signatures matched and JSON parsed with expected property or edited finding content.
- Checked empty, draft, approved, multiple and archived History states. Tested search, date and status filtering, changing sort, archive, restore, resume, report and version viewers, and delete cancellation. Settings exposed three integration rows and no removed preferences.
- The compact target rule initially shrank primary controls. After restricting it to secondary targets, the primary button size and navigation checks passed again. No outstanding failed checks in the executed set.

## Evidence on this machine

Open `.tools/redesign-final/index.html` in the workspace for side-by-side comparisons. Use the width selector and open any capture for full size. Six additional states have after captures only. Baseline images live in `.tools/redesign-before`, intermediate images in `.tools/redesign-system`, and final images plus `qa.json` in `.tools/redesign-final`. Captures are intentionally excluded from Git.

## Limits

No live ArcGIS, Google Maps or Gemini transactions, permanent deletion, cleanup, restart or migration tests. The destructive legacy browser suite was excluded. No physical device, screen reader, cross-browser, exhaustive control combination or live deployment checks. Provider status in the captures reflects an isolated environment. There is no configured lint or type-check script. No backend, schema, prompt, key, infrastructure or deployment changes.

## Local use

From PowerShell in the repository, with the installed virtual environment and dependencies, run `.\start.bat` to launch the normal application at `http://127.0.0.1:5181/`. The launcher can reuse running servers and uses normal configured storage by default. For a new preview, first ensure ports 8011 and 5181 are free and run in a fresh PowerShell window.

```powershell
$env:Path = "$(Resolve-Path .tools/node22/node_modules/node-win-x64/bin);$env:Path"
$env:PROPERTYLENS_DATA_DIR = Join-Path $env:LOCALAPPDATA ("PropertyLens-Preview-" + [guid]::NewGuid())
.\start.bat
```

For the isolated regression, use the existing local Node 22, Edge and Playwright Core installation. Run `npm.cmd --prefix frontend run build` with the browser provider key disabled, then `.venv\Scripts\python.exe tests/run_workspace.py`. This uses its own disposable storage and ephemeral port.

## Changed files by path

- `docs/redesign-handoff.md`
- `docs/redesign-plan.md`
- `frontend/index.html`
- `frontend/public/fonts/dm-sans.woff2`
- `frontend/public/fonts/dmsans-OFL.txt`
- `frontend/public/fonts/newsreader-OFL.txt`
- `frontend/public/fonts/newsreader-italic.woff2`
- `frontend/public/fonts/newsreader.woff2`
- `frontend/src/App.jsx`
- `frontend/src/assets/field-house-1440.webp`
- `frontend/src/assets/field-house-720.webp`
- `frontend/src/components/Downloads.jsx`
- `frontend/src/components/Layout.jsx`
- `frontend/src/components/PhotosStep.jsx`
- `frontend/src/components/Review.jsx`
- `frontend/src/components/StepFooter.jsx`
- `frontend/src/components/Workspace.jsx`
- `frontend/src/components/review.css`
- `frontend/src/design-system.css`
- `frontend/src/index.css`
- `frontend/src/library.css`
- `frontend/src/pages/About.jsx`
- `frontend/src/pages/Assessment.jsx`
- `frontend/src/pages/History.css`
- `frontend/src/pages/History.jsx`
- `frontend/src/pages/Home.css`
- `frontend/src/pages/Home.jsx`
- `frontend/src/pages/Settings.jsx`
- `frontend/src/services/photos.js`
- `tests/browser.cjs`
- `tests/run_workspace.py`
- `tests/workspace.cjs`
