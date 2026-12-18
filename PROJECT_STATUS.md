# PropertyLens | Phase 10.1 preparation

Phase 10.1 preparation only. See [deployment runbook](deploy/README.md). No repository publication, billing or AWS deployment. Ubuntu runtime, systemd, Nginx, DNS, TLS, volume recovery and provider restrictions still need staging verification.

Clean Windows install with Python 3.12 and Node 22 passed dependency checks, empty SQLite initialization, all 60 backend and 9 JavaScript tests, the production build and mocked Gemini workflows at seven widths from 320 to 1920 pixels. Direct history downloads, approval, restart recovery and version access passed. Mocked ArcGIS checks passed at 375 and 1366 pixels. The five-route axe smoke test reported no violations in the tested states. Linux x86-64 wheels resolved and import casing was checked. No native Linux execution.

Sign in or register at /assessment and choose **Start Assessment**. Confirm the property location, upload photographs, run Gemini with consent, review and approve under your account, then download PDF or JSON. **Save Assessment** finishes pending autosaves and verifies the existing SQLite record. Repeated saves reuse that record without rerunning analysis. **View Report History** opens your drafts and reports, including after signing back in or restarting. The location screen no longer requests or displays nearby amenities. No schema or historical report changes.

ArcGIS is the default for new assessments. Open http://127.0.0.1:5181/assessment with the original start.bat. Provider selection, account limits and manual checks are in README.md. Google Maps remains optional and unverified. Manual entry works independently. No backend Esri credential is needed. Keep browser key referrer and privilege restrictions in place.

Previous verification included these checks. Live public US and Indian lookups, suggestions, reverse lookup, elevation, nearby hospital search and both basemaps returned HTTP 200. SDK pointer drag worked. See PHASE9_VERIFICATION.md for scope. 57 Python and 9 JS tests passed, along with the production build, health checks and two Edge viewport workflows. No new live Gemini calls.

Wait for approval before proceeding beyond Phase 10.1. Before deployment review production referrers, SDK network and CSP requirements, usage budgets, physical touch devices, Linux and the existing release checklist. Keep provider data transient. No push, deployment or billing change.

## Previous Phase 9 handoff

Phase 9 local verification is complete. See [verification results](PHASE9_VERIFICATION.md) for measurements and release blockers. All 53 backend tests and seven Edge viewport workflows passed. The production build passed. Gemini responses were simulated. Live Maps and Linux deployment remain unverified. The API now supports an external data directory and HTTPS origin configuration. See README.md before changing either setting.

Phase 10 (GitHub and AWS deployment) requires explicit approval.


## Completed

- Phase 1 established FastAPI, React/Vite and the Windows launcher.
- Phase 2 delivered the responsive site, five-step workspace and editable report shell.
- Phase 3 implemented Google Maps. Billing, restricted keys and live verification are pending. Do not enable billing or make live calls without permission.
- Phase 4 added manual unverified addresses, consent, private photo processing, annotations, previews, replacement, removal and analysis preparation.

- Phase 5 implemented consent-gated Gemini multimodal analysis, schema 1.0, authenticated background jobs, evidence versioning and separate AI and human review. Live access verified with a synthetic illustration. Real-world accuracy remains unverified.

- Phase 6 added a 42-field assessment, versioned temporary report, deterministic statistics, defect register, evidence viewer, human decisions, audit records and explicit approval.

- Phase 7 adds local registration, login, owner-only autosave and resume, report history, archived records, permanent deletion and immutable version snapshots.

## Phase 8 handoff

backend/routes/exports.py authorizes and snapshots report data and exact photo UUIDs before rendering. services/report.py prepares schema 2.0 and services/pdf.py renders A4 with ReportLab 4.5.1. Downloads.jsx handles previews, warnings and files for Step 5 and History. No database migration. Never substitute current photos for missing historical UUIDs.

The 40 earlier tests and seven export cases passed across regression and targeted runs. Vite built and health returned HTTP 200. Desktop and mobile Edge exercised both formats and historical downloads with mocked analysis. Visually inspected all eight pages of reports/sample-ecfadb0e/sample.pdf (116766 bytes), with sample.json (13025 bytes). This is an illustrative synthetic report only. No live AI calls.

## Phase 7 handoff

README describes the API, retention, recovery procedure and security limits. Start at /history and choose New saved assessment. Guest drafts remain independent. The backend uses additive SQLite user_version 2 tables in the existing private evidence database. Old drafts remain guests. SQLAlchemy models live in services/evidence.py. routes/auth.py handles hashed local credentials and expiring cookie sessions. routes/library.py enforces owner access. services/library.py records version snapshots inside the originating write transaction. The existing photos.authorize path switches to account ownership for saved drafts. Reviewers on saved reports come from the authenticated account. The 2.0 report is preserved inside the version envelope.

React Workspace.jsx loads the saved URL, tracks revisions and autosaves property details and workflow step. Photo details and inspector notes debounce independently. History.jsx provides the owner dashboard, archive actions, deletion and read-only versions. Use only the protected version and version-photo services for future export. No credential belongs in export data. Replaced photos are copied once to retained_evidence and shared by prior versions. Deleting the root draft cascades through all live and retained data. Credentials and evidence remain private but the SQLite file requires OS protection.

Verification includes synthetic accounts, isolated migration, rollback, expired sessions, foreign-owner access, history filters, photo recovery, approvals, snapshots and deletion. tests/test_restart.py starts two separate API processes sequentially against the same temporary database. tests/run_browser.py runs the production SPA with a mocked Gemini service. No Phase 7 Google calls, billing, deployment or push.

Final Phase 7 checks passed. All 40 Python tests passed, comprising 31 previous cases and nine account, storage and process-restart cases. The Vite production build passed. Edge desktop 1366 x 840 and touch emulation 375 x 840 passed account registration, annotation autosave, refresh recovery, approval, sign-out and sign-in, historical evidence, archive, restore and deletion alongside the earlier mocked analysis workflow. The development database moved from user_version 0 to 2 with the same ten existing draft rows. SQLite quick_check returned ok and foreign_key_check found zero violations. The Vite proxy returned 200 for health, 401 for signed-out history and 403 for a foreign-origin write. Backup restoration is documented but has not been exercised.

## Phase 6 handoff (historical)

backend/services/assessment.py defines the checklist, definitions, validated edits, AI mapping and deterministic projections. backend/routes/review.py derives each document from the authorized Analysis row and private photos. It never accepts a client AI payload. Report schema 2.0 embeds unchanged Gemini schema 1.0, human working values and a local audit log. The temporary_reviews table is created at startup in the existing evidence database. Version checks, revision checks and draft expiry protect the review. There is one temporary report per assessment. Regeneration discards the previous review after explicit confirmation.

frontend/src/components/Review.jsx and review.css implement Step 4. The Step 5 preview uses current status, date and summary. No final export. See README for the route table, coverage denominator, uncertainty treatment, confirmation rules and limitations. Only manual addresses are stored in temporary report data. Maps addresses remain in memory. Reviewer identifiers are optional and self-declared.

Verification uses 31 backend tests including nine Phase 6 cases. Run the frontend production build before .venv\\Scripts\\python.exe tests/run_browser.py. The runner starts a disposable loopback API, serves the built UI and substitutes the Gemini service for this test process. The private key is not needed. No Phase 6 live Gemini or Maps calls.

## Phase 5 handoff

backend/services/gemini.py holds the Google Gen AI adapter, prompt, strict Pydantic schemas and safe errors. Default gemini-3.1-flash-lite, tested SDK 2.34.0. See README for the four backend settings, API terms, size limit, retry behavior and endpoints.

backend/routes/analysis.py uses the existing bearer token and SQLAlchemy evidence transaction. Each job has a server-issued evidence version. Photo mutations rotate the version and clear stored results atomically. Delayed workers check the version before sending and committing. Repeated submissions for unchanged running or completed evidence reuse the job. A single local API worker is assumed. A restart marks unfinished jobs failed. Do not run multiple workers without coordinated job ownership.

frontend/src/components/Analysis.jsx checks the evidence manifest, handles separate external consent and polls real states. Review preserves immutable AI findings beside editable human decisions and notes. Phase 6 moved saved review edits to temporary local storage. Data sent to Gemini includes only the optimized photos and their evidence IDs, categories and descriptions. Never put secrets or personal data in descriptions.

Final checks passed with 22 Python tests (10 Maps, 5 photos, 7 analysis), production build, HTTP 200 health and Edge at 1366 x 840 and 375 x 840. Both viewports passed missing key, consent, polling, retry, review and human edit retention with no page or console errors. Gemini transport and successful browser analysis were mocked. These automated checks are separate from the live test below. No billing, deployment or push.

## Live Gemini smoke test

The authenticated model list returned HTTP 200. The first 3.6 Flash request returned HTTP 400 with no confirmed cause. Switching to 3.1 Flash-Lite and simplifying provider schema constraints returned HTTP 200 in 8.56 seconds. Full schema 1.0 validation remains local. The single 512 x 384 synthetic facade yielded one exterior wall observation (Poor, PHOTO-001) and 15 components marked not visible. Usage was 1408 input and 464 output tokens, 1872 total. No quota error or remaining allowance reported. This is a connectivity and validation test only. No client photos or billing changes.

## Architecture

React App holds the draft and ephemeral bearer token. PhotosStep uses XMLHttpRequest for progress and fetch for authenticated requests through Vite's /api proxy. Blob URLs are revoked on unmount. Save details and Continue persist annotations.

backend/routes/photos.py checks the hashed token for each assessment. backend/services/evidence.py uses SQLAlchemy and a separate SQLite database outside OneDrive. UUID keys reference private BLOBs. Original filenames are display metadata only. BEGIN IMMEDIATE serializes limits, duplicate checks and monotonic PHOTO-001 numbering. Replacement is transactional. Expiry cascades to photos. See README for retention.

backend/services/images.py prepares clean JPEGs. analysis_input(photo) accepts an authorized Photo within the database session and returns bytes, MIME type, evidence ID, category and description. Inspection notes stay local. Upload consent does not authorize AI transmission.

## Phase 4 verification

- Python 3.12, Node 22.16, Vite 7.3.8. Production build passed. API health HTTP 200 and Vite proxy verified. Original start.bat unchanged. Service commands run separately in the background.
- 15 unittest cases passed including 10 mocked Maps and 5 evidence tests covering consent, access isolation, limits, malformed images, processing, EXIF/GPS removal, metadata, duplicates, replacement, deletion and expiry.
- Headless Edge at 1366 x 840 and emulated touch 375 x 840 passed all five routes, manual entry, consent gate, invalid extension and size, single and multiple selection, enlargement, editing, navigation, deletion, replacement, drag-and-drop limit and analysis preparation. No console errors or page exceptions. External page requests including web fonts intercepted. No physical handset or live Maps test.
- Synthetic solid-color samples with EXIF rotation, measured in bytes. Inputs were 3200 x 1600, optimized copies 1024 x 2048 and thumbnails 200 x 400. Compact inputs may grow during JPEG conversion.

| Input | Original | JPEG | Thumbnail |
| --- | ---: | ---: | ---: |
| JPEG | 80715 | 24863 | 1224 |
| PNG | 18793 | 24863 | 1224 |
| WebP | 9288 | 24898 | 1225 |

## Next steps

Stop before Phase 10 pending approval. Further live tests require authorization and permitted images. Print via the downloaded PDF. Before deployment review authentication, quotas, TLS, encryption at rest and retention. Verify fine defect visibility with permitted real photographs. No deployment or push performed.
