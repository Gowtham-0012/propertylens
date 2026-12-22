# PropertyLens redesign plan

**Approval checkpoint after Phase 1 · 22 December 2026**
Local branch `redesign/figma-ui` starts at `814b664` (main). The working tree was clean. The initial audit added only this plan. History and its wording and test changes were already committed in 814b664 before Phase 2.

## What should stay fixed

Keep the real authenticated inspection journey, including manual review without AI. The redesign changes presentation inside the existing React app. Keep all paths, API payloads, ownership checks, revisions, consent boundaries, existing data and report files. No backend work is proposed. Stop for approval if any later design requires a new contract.

## Phase 0 evidence

| Area | Finding |
|---|---|
| Rendering and routing | React 19, Vite 7, JSX, React Router DOM 7. `frontend/src/main.jsx` mounts App. `frontend/src/App.jsx` uses BrowserRouter, nested Layout, lazy pages and Suspense. Preserve literal URLs and deep links. |
| Styling | Tailwind 4 via `frontend/vite.config.js`, custom selectors and variables in `frontend/src/index.css`, `frontend/src/library.css`, `frontend/src/components/review.css` and `frontend/src/pages/History.css`. Lucide React. Current headings use Fraunces, body Inter. History explicitly imports review styles. Test direct loads as well as navigation. |
| State | React hooks, props, refs and effects. AppRoutes owns session and health. SavedAssessment holds draft state, revision, pending writes and a queue. Assessment owns step navigation. History owns filters, view and delete confirmation. Server owns records, evidence, jobs, versions and approvals. |
| Backend | Python 3.12, FastAPI/Uvicorn in `backend/main.py`, Pydantic models, SQLAlchemy, Pillow, ReportLab, Gemini SDK. Contracts in `backend/routes/{auth,library,photos,analysis,review,exports,maps}.py` and corresponding services. |
| Storage safety | `backend/services/evidence.py` uses SQLite at `PROPERTYLENS_DATA_DIR/evidence.sqlite3` or the Windows default `%LOCALAPPDATA%/PropertyLens/evidence.sqlite3`. The separate `backend/database.py` path is not the active evidence store. No origin or database override pointing to production found in the process or root environment file. Vite proxies /api to loopback port 8011 and binds port 5181. No production site access. |
| Auth | `backend/routes/auth.py` normalizes usernames, hashes passwords with scrypt and stores session digests. The eight-hour `pl_session` cookie is HttpOnly, Strict, scoped to /api and secure for HTTPS or configured production origin. Library requests enforce owner access. Guest token support remains in lower layers, with no public guest creation route in the current SPA. |
| Integrations | ArcGIS is the default. Google Maps and manual mode remain configurable. Gemini and ArcGIS credentials were present, Google map values empty. No key values recorded. ArcGIS browser calls, Google loader and map proxy, Gemini server calls, health, PDF and JSON must remain separate. No live provider checks. |
| Local and release files | `start.bat`, `launcher.py`, `frontend/vite.config.js`, `frontend/package-lock.json`, `requirements.txt`, `requirements-dev.txt`, `.github/workflows/ci.yml`, `deploy/README.md`, `deploy/nginx.conf.example`, `deploy/propertylens.service.example`, `deploy/check_secrets.py`. Leave environment, server, deployment and CI untouched. |

### Baseline results

| Check | Result and limits |
|---|---|
| Existing installs | Passed. Python 3.12.10, offline `pip install --no-index -r requirements-dev.txt` with existing packages and `pip check`. Project-local Node 22.24.0, npm 11.13.0, `npm ci --prefix frontend --prefer-offline --no-audit --no-fund`, 86 packages. Lockfile unchanged. |
| Production build | Passed. `npm --prefix frontend run build`, Vite 7.3.8, 2,280 modules. Process-only blank ArcGIS key for this baseline. No change to .env. |
| Lint and type checks | Not available. No project lint or type-check scripts or relevant tracked configs found. JSX compilation is not a type check. |
| JavaScript | Passed 9/9 via `node --test tests/arcgis.mjs`. |
| Backend | Passed 49/49 selected cases out of 60 discovered. Standard unittest discovery with the exclusions below, no live credentials, isolated new temporary fixtures and no access to the normal database. No failures observed in the selected set. |
| Full destructive flows | Not run. `tests/browser.cjs` removes photos and permanently deletes records. The unmodified full Python suite includes destructive and schema tests. `tests/arc-live.cjs` is opt-in and would contact external services. Do not treat these as passing. |
| Browser | Real bundled SPA on a disposable loopback FastAPI socket, headless Edge. A fresh empty temporary schema was created from metadata. Server lifespan disabled to avoid startup migrations, cleanup and job updates. A synthetic user and sample assessment were created through the UI. No existing data, seed scripts, resets, live AI or deletion. External browser requests blocked, including web fonts. No page errors or console errors observed in this walkthrough. No claim of visual parity, live connectivity or complete accessibility. |

The 11 excluded Python cases are listed by module below. The prefix for each case is `test_`. Exclusions cover deletion, expiry cleanup, database migration and process restart against an existing fixture.

- `test_analysis` — config_consent_access_and_empty, mutations_discard_result
- `test_exports` — access_expiry_missing
- `test_hardening` — secure_cookie_rotation_and_cleanup
- `test_library` — migration_reopen_and_rollback, saved_retention_and_archive, approval_snapshots_replacement_and_deletion
- `test_photos` — annotations_delete_and_access, limit_duplicate_atomic_replace_and_expiry
- `test_restart` — process_restart
- `test_review` — outdated_after_mutations

### Before images and design evidence

[Local screenshot index](../.tools/redesign-before/index.html) · [Desktop Home](../.tools/redesign-before/home-1440.png) · [Mobile History](../.tools/redesign-before/history-390.png) · [Tablet review](../.tools/redesign-before/review-768.png)

96 local PNGs in `.tools/redesign-before/{state}-{width}.png`, full-page at viewport height 900, widths 360, 390, 768, 1024, 1440 and 1920 CSS pixels. No document-level horizontal overflow measured in those captures. States are home, about, settings, signin, signup, empty, start, location, manual, photos, evidence, analysis, review, export, history and version. The map and AI captures show safe unavailable states. They omit live maps, live model output, real property photos and production data. Phase 2 images are listed separately below.

Neither `design-reference/screenshots/` nor `design-reference/prototype/` was supplied in the checkout. The [Figma Make preview](https://www.figma.com/make/pU0qouYXcVaHJVwg2cwJU1/Refresh-Website-UI?t=bfE6iZ0WjVbXnaok-1&preview-route=%2F%23home) opened in Edge. Checked Home, the first Assessment step, empty History, About and Settings. [Local preview capture](../.tools/figma-preview.png). Later prototype states, source code and pixel-level differences remain unverified. Use the preview and brief provisionally. If supplied, screenshots take priority over the export, then Figma. Record mismatches before implementing. Keep all captures and test helpers in ignored .tools outside frontend, public assets and checks. Do not import future references or use prototype package scripts. Explicitly exclude future reference folders if repo-wide checks are introduced.

## Phase 1 screen map

Paths in this table are relative to `frontend/src/`. All browser routes use the same layout.

| Design screen | Current URL and access | Existing implementation and required mapping |
|---|---|---|
| Header, Brand, Footer | Every route, public chrome | `App.jsx` App, AppRoutes, SavedRoute. `components/Layout.jsx` Layout, Brand, header, footer, nav, skip link, Outlet. `components/PageHeader.jsx` page intro and actions. |
| Home, FieldPhoto | `/` public | `pages/Home.jsx` hero illustration, workflow, categories, audience, CTA. No FieldPhoto component or existing interactive markers. |
| Sign-in placeholder | Signed-out `/assessment`, `/assessment/:id`, `/history` | `components/Workspace.jsx` Account handles login and registration in place. NewSaved starts a record. SavedAssessment loads and saves it. No separate sign-in URL. |
| Assessment start | `/assessment` signed in | `App.jsx` workspace strip, NewSaved and History link. A visit alone must not create records. |
| Assessment | `/assessment/:id` active owner | `pages/Assessment.jsx` Assessment, StepNavigation, AnalysisStep, SparkleIcon, ExportStep. `components/StepFooter.jsx` Back and Continue. Five steps within one route. |
| Location | Step 1 | `components/ArcLocation.jsx` ArcLocation and Details, `components/ArcMap.jsx`, `components/PropertyDetails.jsx`, `components/LocationStep.jsx` LocationStep and LocationFact, `components/GooglePropertyMap.jsx`. Manual mode in Assessment. `services/arcgis.js`, `services/maps.js`. |
| Photographs | Step 2 | `components/PhotosStep.jsx` PhotosStep, EvidenceImage, ReplacePhoto. `services/photos.js` handles fetch and multipart XHR. |
| Observations | Steps 3 and 4 | `components/Analysis.jsx` AnalysisPanel, Summary, useGeminiStatus. Preserve optional AI and manual review. Actual human findings are entered in Review. |
| ReportSummary and review | Steps 4 and 5, historical detail inside History | `components/Review.jsx` ReviewStep, Select, Observation, Editor. `components/Downloads.jsx` preview and exports. `pages/History.jsx` Versions. No independent report permalink. |
| History | `/history` signed in | `pages/History.jsx` History and Versions, `pages/History.css`, `services/library.js`. Owner-only API. Preserve saved drafts and historical snapshots. |
| About | `/about` public | `pages/About.jsx` principles, limitations and assessment CTA. |
| Settings | `/settings` public | `pages/Settings.jsx` Settings and StatusBadge, health from AppRoutes, Gemini hook and ArcGIS key presence. Account actions currently live elsewhere. |
| Unknown URL | `*` | `App.jsx` redirects home with replace. A visible 404 would change existing fallback behavior. Hold that change for a decision. |

## Control inventory

Controls sharing the same behavior are grouped. Application API paths are relative to `/api`. Browser SDK and Esri calls go directly to their providers. A means `/assessments/{id}`, R means `/assessments/{id}/report`, L means `/library/{id}` and V means `/library/{id}/versions/{number}`. Local means browser state or navigation with no direct request. Route changes still invoke the target screen’s loaders. Native disclosures toggle locally and do not mutate records.

Public controls require no login. Account controls require a valid session. Owner controls require the owning account. Editing additionally requires a non-archived assessment. Historical reads allow archived records. The lower-level photo, job and report helpers can also send the existing bearer token for a guest draft. Do not surface a new guest path. Missing or foreign records must not reveal another user's content. `services/library.js` dispatches session-ended on non-auth 401s. Other clients have their own alerts. Preserve those distinctions.

### Shell, landing, public content and authentication

| Control | Handler and request | Permission and validation | Success and failure |
|---|---|---|---|
| Skip to content | Layout native link to #content | Public, focusable main target | Jump past navigation. Maintain focus destination. |
| Header and footer house/wordmark | Brand Link / | Public | Home. Router handles navigation. |
| Desktop and mobile Home, New Assessment, Report History, About, Settings | Layout NavLink to /, /assessment, /history, /about, /settings | Public links, protected destinations gated | Active underline, title and metadata update. Suspense shows loading. Signed-out protected visits show Account. |
| Open/close navigation | Layout setMenuOpen and pathname effect | Public, mobile | Toggle aria-expanded. Link click or path change closes. Escape and focus return are work for Phase 3. |
| Header/mobile Start Assessment, footer Start an assessment, Home hero and closing CTA, Explore the assessment, About Start an assessment | Link /assessment | Public | Auth gate or start strip. No implicit POST. |
| Footer About PropertyLens, Privacy & settings, Settings About PropertyLens | Link /about or /settings | Public | Show public destination. No mutation. |
| Home Explore the process | Anchor #how-it-works | Public | Scroll to workflow. Current illustration, workflow items, category arrows and audience copy are static. |
| API indicator in footer and Settings | AppRoutes checkHealth GET /health initially and every 5 s, 4 s timeout | Public, service PropertyLens and status ok | Checking, Connected or Offline. Never infer external service health. |
| Settings integration badges and privacy | Settings and StatusBadge read defaultProvider, arcKey and useGeminiStatus GET /gemini/status | Public read-only | Key presence only, model/config message or unavailable. Distinguish a failed check from missing configuration. No account editor, Google Maps row or preference switches. |
| Session check and protected routes | AppRoutes check GET /auth/me on mount, focus and every 30 s, session-ended listener | Cookie or anonymous | Checking, then account or signed-in surface. Check failure currently clears user. Preserve deep link when signing in. |
| Create account / Use an existing account | Account setRegister and setError | Signed out | Switch form in place and clear error. No request. |
| Username, password | Native form fields, FormData in Account.submit | Both required. Username 3–48 letters, digits, dot, underscore or hyphen, lowercased server-side. Password 12–256. Appropriate autocomplete. | Invalid fields block submit. No password recovery endpoint. |
| Register / Sign in | Account.submit POST /auth/register or /auth/login, onUser | Signed out, busy disables submit, backend throttles attempts | Cookie plus username, render current protected route. Inline conflict, bad credentials, rate or network error, allow retry. |
| Sign out | History calls AppRoutes.logout POST /auth/logout | Signed in, currently in History | Clear cookie, user and assessment state. Failure goes to History error state. Ensure visibility in version view during later redesign. |
| Start Assessment in signed-in strip / New Assessment in History | NewSaved.create POST /library with stable client_id, navigate /assessment/{id} | Account, one pending submission, idempotent key | Open saved record or show inline failure. Keep this distinct from header navigation. |
| Report history in start and saved strips, View Report History in export | Link /history | Account | Library view, gate on expired session. |

### Draft, steps and location

| Control | Handler and request | Permission and validation | Success and failure |
|---|---|---|---|
| Saved route, save indicator and Reload | SavedRoute → SavedAssessment GET L, GET R for step 5. Reload calls window.location.reload | Owner. Reject archived edits. Check location confirmation, evidence and report freshness. | Restore saved step or cap at location, photos or review. Show errors and reload. Confirmed markers are not reconstructed from invented coordinates. |
| Changes to serializable property fields and step | updateAssessment → serialize → persist PATCH L with revision. 350 ms queue, flush on pagehide/unmount | Active owner. Server checks owner and archive state, then accepts identical saves without revision changes. Other updates must match revision and location constraints. | Saving and saved indicators or failure and reload on conflict. Keep drafts and independent photo/note queues. Reload can discard pending edits. |
| Five step buttons, Back and Continue | StepNavigation onSelect, goTo, setCurrentStep, StepFooter callbacks | Active owner. No future step jumps, busy guard on step selection. Individual forward requirements below. | Revisit current/earlier step, update saved step, scroll up. Do not bypass consent, evidence or review requirements. Preserve OS motion preferences. |
| Property name and report address in all modes | PropertyDetails updateAssessment, queued PATCH L | Active owner. Name optional 150, address 400. Google uses reportAddress, other modes address. | User-entered data retained separately from provider results. Field limits and save error handling apply. |
| Enter address manually / Back to map | Assessment.choose manual or arcgis | Active owner | Clear map selection, confirmation, saved location and regional fields, retain applicable address. Manual mode does not request maps. |
| Manual coordinates and Continue | updateAssessment, valid, nextFromLocation, PATCH L | Active owner. Nonblank address. Optional 50-character latitude,longitude pair, finite values within ±90 and ±180. | Mark manual unverified and open photos. Invalid values show alert and block progress. |
| ArcGIS search, suggestions, Escape and Locate | ArcLocation reset, run, find. arc.suggest and arc.find use Esri suggest and findAddressCandidates | Active owner, browser key. Max 300 chars, suggest at 4 after 550 ms. Locate requires text and idle. | Suggestions or selected point. Escape dismisses. Ignore stale requests. Show key, quota, no match, timeout or network error and manual alternative. Client budget 30 requests/minute. |
| Use my current location | locateMe → currentPosition → move | Active owner, browser permission and device support, idle | Place marker or explain denied/unavailable location. Keep search available. |
| Tap/click map, drag marker, details | ArcMap select → ArcLocation.move, arc.reverse and Details arc.elevation | Active owner, map ready, valid point | Show temporary coordinates, adjusted marker, nearest address and elevation. Elevation can be unavailable. Never persist ArcGIS results or imagery. |
| Map, Satellite, Zoom in/out | ArcMap.switchTo, view.zoom ±1 via SDK | Map handle ready | Change basemap/zoom. Loading, map error and fallback messages. |
| Confirm location and Continue | nextFromLocation, updateAssessment and PATCH L | ArcGIS point, user-entered nonblank report address and no pending location lookup | Commit confirmation and adjusted flags with independent fields, then photos. Disabled if incomplete. |
| Google street, city, state/province, postal code, country | LocationStep.updateAddressField, Places autocomplete via loadMapsLibrary | Existing Google-mode records/config only. Street required. Suggestions at 4 characters. Saved address 400, city/state 200, postal 40, country 150. | Clear old result and confirmation on edits. Suggestions or error. Preserve user-entered fields. |
| Choose Google suggestion / Locate Property | selectSuggestion fetches place fields, locateProperty POST /maps/geocode, applyLocation | Configured Google path, required street, disable locate while resolving or resolved | Populate resolved result, flag partial match or show lookup error. Reject stale responses. |
| Google pin adjustment and location facts | GooglePropertyMap callback → adjustMarker POST /maps/reverse-geocode. POST /maps/elevation and /maps/street-view on selection | Resolved location | Update adjusted position and original reference. Report unavailable elevation, imagery or failed address refresh separately. |
| Google Map, Satellite, Street View | chooseView → setViewMode, Maps SDK | Google path with loaded location for display | Switch mode or show loading, unavailable or failed overlays. |
| Google marker checkbox and Continue | updateAssessment locationConfirmed, nextFromLocation | Ready map, selected point, explicit confirmation | Proceed to photos or disable/show step error. No provider switch in Settings. |

### Evidence and analysis

| Control | Handler and request | Permission and validation | Success and failure |
|---|---|---|---|
| Photo permission checkbox | PhotosStep updateAssessment consent | Active owner, idle | Enable file selection. Independent of Gemini consent. |
| Drop files / Browse files / hidden multiple picker | add → run → upload POST A/photos, multipart X-Photo-Consent yes. Existing guest fallback POST /assessments only without a session. | Permission required. JPEG/JPG, PNG or WebP, 10 MiB each, 10 maximum. Server checks content, duplicates, MIME, printable name up to 255 characters, still image only, 24 MP and 12,000 pixels per side. | Sequential progress, processed photos and per-file errors. Preserve accepted files on partial failure. Clear stale client report/preview when evidence changes. |
| Replace photo and single picker | ReplacePhoto → add → POST A/photos?replace={photoId} | Permission, idle, same file limits | Swap evidence, clear its annotations. Failed replacement keeps prior photo. |
| Remove photo | run → DELETE A/photos/{photoId} | Active owner, idle | Remove after success or show error. Current button has no confirmation. Destructive test excluded. |
| Thumbnail, Enlarge, Close and Escape | EvidenceImage GET A/photos/{photoId}?thumbnail=true or full path. setPreview, native dialog showModal/close | Authorized evidence only | Loading, image or unavailable. Revoke blob URL. Close clears preview. Reused by review. |
| Category, description, inspection notes | edit marks dirty. Category enum in PhotosStep, text limits 500 and 1,500 | Active owner, idle | Pending edit state. Owner autosave after 1,200 ms when clean of errors. Keep original categories. |
| Save details / Continue / Back | save PATCH A/photos/{photoId} per dirty photo, then GET A/photos. Back calls onBack when idle | Save details for dirty rows. Continue requires a processed photo and idle. | Refresh list then advance on success. Failure keeps editor and error. Back does not itself save. Verify pending edits before changing navigation. |
| Analysis manifest and Refresh status | AnalysisPanel.poll GET A/analysis, GET A/analysis/result on completion. setRefresh retries. GET /gemini/status via hook | Authorized session. Validate photo IDs, evidence labels, category, description, version and assessment ID. | Poll active jobs every 1.5 s. Show stage, preliminary Summary, unavailable, failed or outdated result. Mismatch directs user back to photos. |
| External-processing consent / Run AI Analysis / Retry analysis | setConsent, start POST A/analysis with consent and evidence_version | Active owner, configured Gemini, current evidence, explicit permission, no pending submission | Clear consent on submission, poll job, surface provider errors and require fresh consent on retry. Keep disclosure of what goes externally and possible charges. |
| Review manually / Review assessment / Back | AnalysisPanel StepFooter → goTo | Continue requires known job status, idle and no polling error. AI completion optional. | Enter review with valid AI result or manual route. Back returns to evidence. Preserve original output and limitations. |

### Review, original evidence and export

All report mutations use the current report ID and revision, reviewer and action-specific data. ReviewStep.save blocks concurrent saves, replaces the document on success, clears approval confirmation and closes the editor. On error the current document remains, and the message appears inside the open editor or in the review panel. Server attribution, audit and version recording must remain authoritative.

| Control | Handler and request | Permission and validation | Success and failure |
|---|---|---|---|
| Open review / Retry / Regenerate report | ReviewStep.load POST R with property_info and optional replace_report_id | Active owner, processed evidence, matching saved location and no running job. Replacement identifies stale report. | Load current report or create next one. Show stale warning, existing Downloads and regeneration, or retry on error. Preserve saved history. |
| Original AI summary, condition distribution and definitions, category groups, original AI finding, review activity | Native details/summary in ReviewStep and Observation | Authorized report, relevant data present | Toggle local sections. Keep original evidence, human decisions, confidence caveats, conflicts and review trail distinct. |
| Reviewer identifier | setReviewer, sent on report changes | Owner read-only username, optional guest identifier up to 100 | Server derives authenticated identity. No ability to reassign owner. |
| Checklist, Observations, Defect register | setTab | Loaded document | Change presentation of current fields/rows, preserving filters. No mutation. |
| Search, Condition, Severity, Verification required, Clear filters | setSearch, setCondition, setSeverity, setVerify, reset all four | Conditions from ratings, severity from server. Free case-insensitive text. | Filter groups, observations and register locally. Allow clearing zero matches. |
| Add observation / Add manual defect | open with selected component or Other visible deterioration and defect flag | Active owner, document loaded | Open Editor with manual defaults. No mutation until submit. |
| Linked evidence / Close | enlarge → setPhoto, viewer.showModal, EvidenceImage, viewer.close | Referenced photo available | Show full image or unavailable. Native dismissal clears selection. |
| Accept | save PATCH R/observations/{id} with Accepted | Pending AI observation only, idle | Record acceptance or show conflict/validation error. |
| Modify / Reject | open existing row or rejection mode | Active owner, Reject hidden on rejected findings | Prefill editor or reason-only decision. Preserve AI source. |
| Component, visible observation, possible defect or interpretation, recommended next action, inspector notes | Editor.field on select and textareas | Valid checklist component, required visible text, up to 2,000 characters per text field | Update draft. Server validates component, evidence and duplicate findings before persistence. |
| Condition, severity, urgency and Requires on-site verification | Editor.field | Unknown, Not visible or Not applicable force Unknown severity/urgency. Critical or potentially serious concerns force prompt professional review and verification. | Update dependent controls and definition. Invalid combinations rejected on save. |
| Evidence checkboxes, suspected defect and confirmed on site | Editor.field updates evidence_ids, suspected_defect, verified_on_site | Up to 10 unique current evidence IDs. Rated findings require evidence. Suspected issues require evidence and cannot be not visible or inapplicable. On-site confirmation needs a rated non-critical finding and notes. | Preserve selections until submit or cancellation. Validation errors remain actionable. |
| Reason for decision, Save observation, Confirm rejection | Editor form → save POST R/observations for new, PATCH R/observations/{id} for Modified or Rejected | Changes/rejections require nonblank reason up to 500. Reject sends no values. Server limits report to 200 observations, disallows active duplicates. | Refresh report, audit and totals on success. Keep dialog open on failure. |
| Cancel / Escape | close → open(null), dialog onCancel | Editor open | Dismiss unsaved editor without request. |
| Inspector notes / Save notes | setNotes, save PATCH R/notes, 1,200 ms owner autosave | Up to 4,000 chars, dirty and idle. Autosave paused on error. | Persist or show error. Keep status and pending-edit warning. |
| Mark reviewed | save POST R/review | Idle, notes saved, not Reviewed/Approved, no pending AI decisions or unresolved conflicts | Move to Reviewed or show specific blocking error. |
| Approval checkbox / Approve report | setConfirm, save POST R/approve with approve true | Reviewed, explicit limitations acceptance, idle and clean notes | Record approval and reviewer or show stale/validation error. Retain licensed-inspection disclaimer. |
| Back / Continue in review | StepFooter, updateAssessment preview and goTo | Continue requires idle and saved notes. Approval is not mandatory for export. | Back to analysis or forward to export. Do not silently discard pending notes. |
| Report preview / Refresh preview | Downloads.readPreview GET R/export/preview or V/export/preview, reload retry counter | Authorized current or historical report, including approved compact History actions on demand | Show summary and version or retry/error. Evidence-only snapshots cannot export. |
| Download PDF / Download JSON / warning OK or Cancel | Downloads.download GET R/export/{pdf,json} or V/export/{pdf,json} with expected snapshot | One pending download per control group. Confirm non-approved report. Check snapshot, MIME and attachment response. | Cancel stops request. Success uses blob download with report ID/version and status. Show failure if stale or invalid. Keep watermarks, original contents and formats. |
| Save Assessment | ExportStep.save → SavedAssessment.saveAssessment flush PATCH queue then GET L | Active owner, expected revision and step 5, not archived, disable during save | Confirm the server still has step 5 and the expected revision, or display failure. No new duplicate record. |
| View Report History / Back | Link /history or StepFooter callback in ExportStep | Active owner | Library or previous review. Printing remains through the PDF. |

### History and version detail

| Control | Handler and request | Permission and validation | Success and failure |
|---|---|---|---|
| Seven read-only totals and result count | History effect GET /library with filters. Response includes items, count and stats | Account. Totals are owner-wide and independent of list filters. Archived items contribute to Archived and Total saved only. | Total saved, Drafts including AI-generated drafts, Under review, Reviewed, Approved, Outdated and Archived. Separate filtered result count, loading, empty and failure states. |
| Search, Created from, Created through, Review status, Sort by | change and debounced GET /library after 180 ms | Owner. q matches property name, stored address, report address, assessment ID or report ID. The API caps q at 400 characters. The search input does not enforce this. UTC dates inclusive, status any of Draft, AI-generated draft, Under review, Reviewed, Approved, Outdated or all. Recent, newest, oldest or address. | Return to page one, ignore stale responses. Show matching records or empty/error message. Preserve query during version drill-down. |
| Show archived / Show active / Reset filters | change archived or set initial query | Account | Requery correct list. Reset clears dates, text and status, restores active view, recent order and page one. |
| Previous / Next | change page → GET /library | More than eight results, bounds disabled | Load eight per page. Step back if last page empties. Report query errors. |
| Resume | Link /assessment/{id} | Active owner only | Load saved work subject to revision, evidence and location checks. No resume for archived. |
| View Report / View versions | History.show. Versions effects GET L/versions and GET V | Owner with versions. View Report requires Approved and versions > 0. Archived reads allowed. | Start at row.versions. View Report sets preview, View versions opens the same read-only detail without the preview flag. An evidence-only snapshot has no report download. Loading/error states. No edit controls. |
| Compact PDF and JSON | Downloads compact with latest version | Approved and versions > 0 | Fetch preview on demand and use historical download safeguards above. |
| Archive / Restore | History.action PATCH L/archive with inverted archived flag | Owner, disabled while busy. Immediate action, no existing archive dialog. | Requery same page, record moves between active and read-only lists. On failure show error and release busy state. |
| Delete / Cancel / Delete permanently | confirm(row.id), confirm(null), action(row,true) DELETE L with matching confirm_id | Owner. Inline irreversible warning covers evidence, approvals and versions. Permanent action disabled while busy. | Cancel has no effect. Success refreshes list. Failure keeps error visible. Do not execute destructive checks without changed instructions. |
| Historical version selector | select(number) → GET V | Versions returned for this owner | Change reason/date/number, clear prior data and zoom, show snapshot or error. |
| Version photo thumbnails, enlarge, Close image | img GET V/photos/{photoId}?thumbnail=true, setZoom, full image GET V/photos/{photoId}, setZoom(null) | Owner, snapshot photo exists | Read-only zoom and close. Current native image load failure has limited feedback. |
| Condition fields, Review activity, Original AI, Download outdated working report | Native disclosures in Versions. Outdated branch mounts current Downloads. | Snapshot contains corresponding report/AI, working download only on Outdated | Toggle details and preserve audit and limitations. Apply same export confirmation and error handling. |
| Back to history | show(null) | Version view | Restore list with its existing filters. |

## Design reconciliation and work after approval

| Reference or gap | Decision for the implementation phase |
|---|---|
| Sample property file | Home currently uses CSS illustration. The preview has roof, window and entry markers plus next observation. Require a supplied or properly licensed photo and verified reuse rights before shipping. Label sample, match markers to real features at each crop, give equivalent list controls and reserve dimensions. Never use private uploads or sample findings as records. |
| Home interactions | Preview has five workflow selectors and seven area disclosures. Existing workflow and categories are informational. Add only explanatory disclosure behavior, keyboard support and real links. Do not unlock assessment steps or present invented data. Preserve audiences and professional limitations. |
| Routing, account and session | Keep path routing and account gate. Preview account link must lead to existing access controls. Sign-out currently only in History. Plan signed-in/out shell variants, accessible mobile focus, Escape and route dismissal. No password recovery support. Preserve wildcard redirect until a 404 change is approved. |
| Location and AI | Keep real ArcGIS, Google-compatible saved location path, manual fallback, photo constraints, optional Gemini and independent permissions. Preview Observations maps to analysis plus human review. No embedded sample results. Never imply live availability from a key. |
| Reports and privacy | Replace preview session-only assumptions with private persisted records, owner isolation and read-only archive. Keep all totals, sorting, filters, pagination, evidence retention, version selection, confirmation, review statuses and real exports. No plain-text export. Avoid device-specific persistence claims including saved-locally labels. |
| Settings | Preserve ArcGIS, Gemini and API status with explicit checking/unavailable states. Preserve privacy and limitations link. The preview History link can use /history. Do not restore Google Maps settings or application preferences. |
| Missing or unverified screens | Design authenticated launcher, sign-up/in, session expiry, permissions, save conflicts, offline, loading, failure, upload/replacement, analysis retry, manual review, original AI and human edits, stale data, version detail, unavailable image, unapproved export, filtered empty states, archive and delete confirmation. No fake actions. Show why controls are disabled. |
| Risk to existing work | Test rapid step changes, in-flight notes and annotations, unmount flush, duplicate creation, logout, stale revision and focus after dialogs. Preserve useful input on failures. Verify existing API behavior before attributing a problem to styling. |

### Approved sequence through Phase 2 and proposed next phases

1. **Phase 2, shared UI.** Keep Tailwind and existing CSS. Use DM Sans and Newsreader with Georgia fallback, subject to font license and CSP review. Self-host if required. Paper #f7f5ee, panel #fdfbf6, ink #222c24, muted #535d50, moss #29392d, clay #8f492f, rule #d9d4c8, secondary #eeece2 and #eae9dc, gold on moss #efdbaf. Start with 4 px controls, 6 px panels, thin rules, minimal shadow, 48 px buttons. Define default, hover, focus, active, disabled and loading treatments for shared elements before pages.
2. **Phase 3, shell.** Use 1360 px maximum width, 20/36/56 px insets and 76 px header. Keep house brand, clay Lens and active underline. Prioritize reachable actions and uncrowded navigation at 768 and below 1024. No hash router.
3. **Phases 4–6, individual pages.** Home, authentication, assessment, report review, History, About, Settings. Build and exercise each before proceeding. Review each inventory row including loading, validation and retry. Distinguish original AI, human decisions and uncertainty. Keep the licensed inspection disclaimer visible.
4. **Phase 7, accessibility and responsiveness.** Compare six baseline widths, keyboard order, focus restoration, skip target, announcements, motion preferences, WCAG 2.2 AA contrast, 44 px minimum targets, crop alignment, long names, addresses, filenames and many records. Document deviations and reasons.
5. **Phases 8–9, verification and handoff.** Repeat allowed baseline checks on isolated data. Compare browser requests, response shapes and screenshots at matching widths. Check all shared routes and direct loading. No destructive tests, live calls, migrations or real records. The requested delete walkthrough conflicts with the prohibition on destructive tests. Verify warning and cancellation only unless explicitly authorized later. Report exclusions, remaining differences, files and safe local startup instructions. No automatic commit, merge, push or deployment.

## Phase 2 verification of the inventory

Compared the plan with the checked-out router, page and component handlers, API clients, backend routes and validators at 814b664. No route, permission or handler changes are planned for Phase 2.

- History is lazy-loaded and imports both components/review.css and pages/History.css. Its header also includes account identity, Sign out and New Assessment during version detail. Route key, selected view and page changes scroll the view to the top. Dates are inclusive UTC filters but the row timestamps use the browser locale. Search runs after 180 ms. Archive and Restore toggle immediately. Delete has an inline confirmation. Empty results on later pages step back one page. No History layout or action redesign is needed.
- The auth gate is inline on the original protected URL. The public Settings view shows presence of an ArcGIS key and configured Gemini status, neither a live connectivity test. Only the health badge reflects a health request. The About link is the actionable control in Settings.
- The 350 ms revision queue for location and step changes is distinct from the 1,200 ms owner photo and review-note saves. Saved route loading can move a stale step 5 back to review. Approval governs the list shortcuts, while non-approved exports elsewhere require confirmation. The report editor enforces evidence, decision reasons, and conflict checks server-side.
- Back to map selects ArcGIS, even though a Google-mode record can still mount LocationStep. ArcGIS forward navigation requires both a point and a nonblank independently typed address. A saved confirmation does not recreate a map point.
- The explicit guest draft API POST /api/assessments is available to the photo helper. The SPA has no guest creation screen. Keep guest authorization separate from account access.

### Phase 2 decisions and local evidence

[Before and after index](../.tools/redesign-system/index.html) / [History at 1440](../.tools/redesign-system/history-1440.png) / [Settings at 768](../.tools/redesign-system/settings-768.png) / [Observation editor at 390](../.tools/redesign-system/editor-390.png)

The branch remains local at `814b664`. The seven files from the History change, including the copy and browser test, were already committed together. No new commit was required. The previously untracked plan is retained. The work below stops before Phase 3.

| Decision | Reason and boundary |
|---|---|
| Retain the current CSS and Tailwind pipeline. Import `frontend/src/design-system.css` in `frontend/src/index.css`. | The new sheet owns fonts, named palette, control and panel tokens, interaction states, feedback and dialog defaults. Existing styles reference these variables. Keep route-specific structure and lazy CSS loading. No dependency or package changes. |
| Serve Latin variable WOFF2 files from `frontend/public/fonts/` with their two upstream OFL files. | The original online fonts were unavailable in the isolated baseline. Use DM Sans 400-700 for UI, Newsreader upright and italic 400-600 for editorial headings with system and Georgia fallbacks. Additional scripts use fallbacks. Assets came from [Google Fonts CSS](https://fonts.googleapis.com/css2?family=DM+Sans:wght@400..700&family=Newsreader:ital,wght@0,400..600;1,400..600&display=swap) and the Google Fonts [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans) and [Newsreader](https://github.com/google/fonts/tree/main/ofl/newsreader) directories. No live font request is required. |
| Adopt the seven requested palette values, two secondary surfaces and a light accent on dark moss. | Use the warm rule for dividers and a darker #827f71 edge for interactive fields, giving 3.89 to 1 against panel. Measured ink/paper 13.24, muted/paper 6.31, clay/paper 6.09, paper/moss 11.21 and light accent/moss 8.98 to 1. Retain distinct success and danger text with labels. Browser theme color now matches paper. |
| 48 px shared buttons and fields, 4 px control corners, 6 px panels, restrained shadows and clay focus ring with a light separation. | Reuse current markup, icons and validation. Existing busy state drives aria-busy and a loading indicator on account submission, new record creation, observation submit, export save and downloads. No request code changed. Let the existing reduced-motion CSS determine step scrolling instead of forcing smooth movement. |
| Use the existing tablet navigation with tighter typography and spacing. | First inspection showed two wrapped links and a wrapped action at 768. The adjusted tablet rules fit them on a line. Menu behavior, focus management on dismissal and shell restructuring remain Phase 3. |
| Keep the existing Home illustration and all page layouts. | The previous caption could overlap the illustration background. It now has an opaque secondary surface. The photographic hero, markers and accordion belong to later page work. No sample property assets copied. |
| Preserve History's grid definitions, responsive breakpoints, filter behavior, actions and explicit review stylesheet import. | Only theme and shared control styles in `frontend/src/pages/History.css` changed. No change to History.jsx. Direct signed-in and signed-out /history loads were tested. |

**Figma coverage.** Reopened the public preview and inspected computed typography on Home, New assessment location, empty History, About and Settings, alongside the local Figma capture. No local design-reference export or screenshot set was available. Later assessment steps, populated History, version detail, authentication, failures and dialog designs were not independently verified in Figma. Local app screenshots are implementation evidence only.

**Verification.** Used the same isolated settings as Phase 0. No existing database opened by the walkthrough, no migrations, no provider calls, no destructive test run. The capture harness served fonts and assets directly from the production build. A disposable user created a manual assessment with a synthetic image, opened and dismissed the editor, marked it reviewed, approved it, opened the export screen and loaded History directly. Both historical file downloads completed. The deletion warning was canceled. The version viewer opened successfully.

| Check | Phase 2 result |
|---|---|
| Build and tests | Production build passed. JavaScript 9/9. Backend 49/49 in the same selected subset. The 11 Phase 0 exclusions still apply. Lint and type checks have no configured command. |
| Layout and console | 18 states at 360, 390, 768, 1024, 1440 and 1920 px, 108 validated full-page PNGs. Same 16 state names as Phase 0 plus editor and confirmation. No page-level horizontal overflow, console errors, page exceptions or local HTTP error responses observed. History summary grid present with seven values. |
| Focus and motion | Tab checks on skip link, brand, active nav link, password field, account submit, dialog textarea, History date field and mobile menu controls showed 3 px outlines. Escape dismissed the editor. Emulated reduced motion gave auto scroll behavior. These are sampled checks, not full screen-reader or keyboard certification. |
| Contrast | axe color-contrast rule on 18 states at 390 and 1440 plus the four other widths on Home, Settings and History. No reported violations. Five Home checks initially could not determine the caption background. After the surface fix the final Home-only rerun passed all six widths with zero inconclusive results. The other states were unchanged. |
| Scope | No server, schema, auth logic, provider code, record storage, configuration, workflow, package, CI or AWS changes. No live integration, production CSP, destructive, provider-failure or visual parity claims. |

**Approval checkpoint.** Stop after Phase 2. Await explicit approval before Phase 3.

## Phases 3–9 · approved local implementation

The subsequent instruction authorized a local checkpoint per phase through the handoff. It supersedes the Phase 2 stopping point above. The historical inventory and baseline describe the earlier revisions.

| Decision | Implemented behavior |
| --- | --- |
| Navigation | At 960 px and wider, show the desktop navigation. Below that, provide a menu with first-link focus, Escape dismissal, outside dismissal and route-change handling. The account footer uses the existing sign-out action. History retains its own sign-out control. |
| Home | Use one uncropped 3:2 exterior photograph with numbered observations, a next control and an equivalent text list. All observations are labeled as sample content. The five workflow controls change explanatory text. Seven native disclosures describe the assessment areas. |
| Assessment | Keep five gated steps. Use a vertical rail from 1024 px, with a compact horizontal sequence on smaller screens. Provide accessible step names and move focus into the stage when the step changes. Protect unsaved step edits during navigation. |
| Auth and review | Preserve the two account form modes and password guidance. Keep manual review available without AI. An autosave of notes leaves the observation editor open. Keep review, acceptance and export controls tied to actual state. |
| History | Keep the seven counts, filters, grid, responsive report actions and direct CSS imports. The irreversible action now uses a native modal with Cancel first and an explicit permanent action. The request still uses the existing confirmation ID. |
| Status | Show sign-in guidance after losing a session. Distinguish a session check failure from an expired account session. Show invalid-file feedback and preserve successful uploads. Use account-based save wording and separate integration setup from connectivity. |
| Access | Maintain 48 px primary controls and increase compact targets to 44 px. Use native keyboard controls, visible focus and system reduced motion. Continue redirecting unknown URLs to Home. No preferences, password recovery or Google Maps Settings row added. |

The sample house comes from the [Unsplash source image](https://images.unsplash.com/photo-1570129477492-45c003edd2be) under the [Unsplash License](https://unsplash.com/license). The two local WebP renditions use 720 and 1440 pixel widths. Loading Home makes no photo CDN request. See [the final local handoff](redesign-handoff.md) for coverage and limitations.
