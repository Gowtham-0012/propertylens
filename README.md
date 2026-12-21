# PropertyLens

See the [Phase 10.1 private GitHub and Ubuntu deployment runbook](deploy/README.md) for release checks, persistent storage, Nginx, TLS, systemd and rollback.

AI Property Condition Assessment Platform

Sign in or register at /assessment and choose **Start Assessment**. Confirm the property location, upload photographs, run Gemini with consent, review and approve under your account, then download PDF or JSON. **Save Assessment** finishes pending autosaves and verifies the existing SQLite record. Repeated saves reuse that record without rerunning analysis. **View Report History** opens your drafts and reports, including after signing back in or restarting. The location screen no longer requests or displays nearby amenities.

Double-click `start.bat` and open http://127.0.0.1:5181. The backend status refreshes every five seconds. Keep both consoles open. Press Ctrl+C in each and close both before restarting. The launcher checks ports 5181 and 8011 first.

- Health check http://127.0.0.1:8011/api/health
- Interactive API docs http://127.0.0.1:8011/docs

## ArcGIS location search (Phase 3.1)

Open http://127.0.0.1:5181/assessment using start.bat. New assessments default to ArcGIS. Use Enter address manually for the fallback. To change the default internally, set VITE_MAP_PROVIDER to arcgis, google or manual in the root .env. Restart Vite after changes and rebuild production assets. Existing saved locations retain their provider. Settings reports configuration only.

Vite reads the root .env through envDir. VITE_ARCGIS_API_KEY is a public browser credential embedded in the bundle. Restrict it to http://127.0.0.1:5181 and http://localhost:5181 for development and only the required service privileges. Keep .env and built assets private. Never put a server credential in a VITE variable. For production issue a separate key restricted to the approved HTTPS site. Avoid sharing network traces. No ArcGIS backend credential is used.

1. Search a public address, for example 350 Fifth Avenue, New York, NY, USA or India Gate, Kartavya Path, New Delhi, India. Select a suggestion or press Locate. Check the returned address carefully.
2. Try Map and Satellite, zoom and pan, then drag the marker or tap the map. Check original and adjusted coordinates. A move clears confirmation and performs reverse geocoding. Street-level imagery is unavailable in ArcGIS.
3. Elevation loads after the marker settles. Coverage varies. Elevation is ground height, not building height.
4. Enter your own report address separately and add a property name. Select Confirm location and Continue to open photos. For unavailable services choose Manual address, enter your own address and optionally independent decimal latitude and longitude separated by a comma.
5. Inspect PDF and JSON. Only the provider confirmation status and independent report fields should appear. Refreshing a saved draft requires a fresh lookup to redisplay provider content.

ArcGIS Maps SDK for JavaScript 5.2 loads from Esri when Step 1 opens and requires WebGL2. Keep the SDK attribution visible. Esri receives searches and coordinates. [Forward](https://developers.arcgis.com/rest/geocode/find-address-candidates/) and [reverse](https://developers.arcgis.com/rest/geocode/reverse-geocode/) geocoding use forStorage=false. No database or export storage of Esri results, suggestions, markers, imagery, elevation or places. Confirmation and dragging do not grant storage rights. Never copy service results into independent fields. Any future storage requires separate licensing and authorization.

[Esri pricing](https://location.arcgis.com/pricing/) lists free monthly allowances of 2 million basemap tiles under tile pricing, 20,000 non-stored geocodes, and 50,000 elevation points. Check account usage before testing. These are published allowances, not a measurement of remaining quota. Autocomplete waits 550 ms and four characters. The client limits REST calls to 30 per rolling minute per page, excluding SDK traffic. Keep pay-as-you-go disabled.

Run node --test tests/arcgis.mjs and node tests/arc-browser.cjs with the local Vite app running and a nonempty browser key for the latter. Both mock provider responses. Only with explicit authorization, node tests/arc-live.cjs services uses live REST services and node tests/arc-live.cjs map loads live SDK basemaps with a synthetic marker. Both use the allowed local browser origin.

## Phase 9 | Verification and server preparation

See PHASE9_VERIFICATION.md for measured results. Run from the root with Python 3.12 and Node 22.16 as tested on Windows. Do not set production environment variables when running the tests. Keep live-service settings out of test builds. The browser runner injects synthetic responses and starts its own private API.

    .venv\Scripts\python.exe -m pip install -r requirements-dev.txt
    npm.cmd --prefix frontend ci
    npm.cmd --prefix frontend run build
    npm.cmd install --prefix .tools/browser playwright-core axe-core --no-audit --no-fund
    .venv\Scripts\python.exe -m unittest discover -s tests
    .venv\Scripts\python.exe tests/run_browser.py
    .venv\Scripts\python.exe tests/run_browser.py --audit
    .venv\Scripts\python.exe -m unittest discover -s tests -p benchmark.py

PL_WIDTHS optionally selects comma-separated browser widths. Default tests use seven emulated widths. The audit runs axe against initial route states, with page resources outside loopback intercepted. Benchmark uses ten generated 1200 by 800 images and an in-process API. Do not treat these as cloud timings.

### Linux preparation only

The example in deploy/propertylens.service.example assumes a dedicated unprivileged user, Python virtual environment installed from requirements.txt, a protected environment file and local persistent storage. Use a single API worker. Do not use a shared network filesystem or ephemeral container storage for SQLite. Keep only compiled frontend/dist under the document root. No Node process or Vite proxy is needed at runtime. Build the frontend separately without server secrets. Prefer a supported patched Node 22 release. Recheck wheels, fonts, launch and exports on Ubuntu before deployment.

- PROPERTYLENS_DATA_DIR must be an absolute private directory outside the checkout, backed by a persistent encrypted volume. Changing this path selects a different database. Migrate by restoring a verified offline backup first.
- PROPERTYLENS_ORIGIN must be the exact public HTTPS origin without a path, e.g. https://property.example.org. Configure before first public start. Sets Secure session cookies, restricts browser writes to the configured origin and disables OpenAPI docs. Non-browser writes must include that Origin. Do not trust forwarding headers from clients.
- PROPERTYLENS_FONT_BODY, PROPERTYLENS_FONT_STRONG and PROPERTYLENS_FONT_TITLEFACE optionally specify absolute paths to licensed embeddable TrueType files. Install fonts-dejavu-core on Ubuntu or provision approved Unicode fonts. Respect font redistribution terms. Check target scripts visually.
- Use a secrets manager or root-owned service environment file. Never copy .env to a public directory, image or build artifact. Git exclusions do not prevent OneDrive synchronization. If secrets were shared through sync, restrict access and rotate them manually.

Example directives inside an HTTPS-only nginx server block with a configured certificate, exact server_name, separate unknown-host rejection and HTTP-to-HTTPS redirect:

    root /opt/propertylens/frontend/dist;
    client_max_body_size 11m;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    add_header X-Frame-Options DENY always;
    location /api/ {
        proxy_pass http://127.0.0.1:8011;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_cache off;
        proxy_read_timeout 120s;
        access_log off;
    }
    location / { try_files $uri /index.html; }

Never expose port 8011 publicly. Restrict and protect proxy temporary directories and logs, and avoid storing request bodies or query strings. Add private-page X-Robots-Tag at the edge, restrictive CSP verified against permitted font/Maps origins, TLS hardening and HSTS after HTTPS validation. Rate-limit authentication, upload, analysis and export at the edge and enforce storage and AI budgets. No permissive CORS policy is needed. Do not expose guest analysis or open registration on a public installation without abuse controls. Test backups, restores, retention, password recovery and session revocation under the target operating system before cutover.

## Phase 8 | PDF and JSON

Continue from Review to Step 5, or select View versions in History and choose a complete report. Select Download PDF or Download JSON. Unapproved and outdated downloads require confirmation in the interface. Evidence-only snapshots are not reports. Print through your PDF viewer. Downloads contain private information, including reviewer text and property information. Keep them secure. Deleting an assessment cannot recall downloaded copies.

GET /api/assessments/{key}/report/export/{output} uses the current guest bearer token or account session. GET /api/library/{key}/versions/{number}/export/{output} checks account ownership. Output is preview, pdf or json. Pass the preview snapshot as the expected query parameter to detect changed reports. HTTP 409 indicates unavailable evidence or a changed snapshot. Guest reports use the working revision. Saved reports use the matching library version. Historical approvals refer only to the selected version.

UTF-8 JSON extends report schema 2.0 with report_version, historical and exported_at. It includes permitted property details, original AI records, current fields, observations, recommendations, register, statistics, metadata and audit history without image bytes or original filenames. ReportLab selects installed Windows fonts, Linux DejaVu or bundled Vera fonts. Unsupported glyphs and complex scripts may require extra fonts. Limits include 4 MiB serialized source, 64 MiB processed photographs, 180 PDF pages and two concurrent requests. No production exports are written to disk.

Install test dependencies with .venv\Scripts\python.exe -m pip install -r requirements-dev.txt. Set PL_SAMPLE=yes for the export tests to write an explicitly synthetic example and PDFium renders under ignored reports/. Clear the variable afterward.

## Phase 7 | Local accounts, saved drafts and history

Open http://127.0.0.1:5181/history. Choose **Create account** and enter a username (3 to 48 simple letters, numbers, periods, hyphens or underscores) and a unique password (12 to 256 characters). Registration signs you in. This local application has no email verification or password reset. Use Sign out in History on a shared computer.

- Choose **New saved assessment** in History to persist work from the start. New assessments require sign-in. Guest drafts cannot be claimed by signing in later.
- Wait for Saved locally after typing or changing steps. Photo details and report notes save after a short pause. Finish individual observation forms with Save observation. Unsaved form contents can be lost when navigating away. Reopen History and choose Resume after refresh or restart. An expired session requires signing back in.
- History shows your records only. Total includes archived items. The status counters refer to active records. Drafts combines Draft and AI-generated draft. Search address, draft ID or current report ID. Creation date bounds are inclusive UTC. Results sort by modification, creation or address, eight per page.
- View versions displays read-only snapshots. Archive hides an item from active history and blocks user edits. Restore makes it editable again. Deleting with confirmation removes the entire assessment, its versions and historical images. This cannot be undone through the UI.
- Saved images and their prior versions stay on this computer until permanent assessment deletion. Removing or replacing a photo in a saved record retains historical evidence. Guest images expire after 24 hours without activity. Guest access still depends on an in-memory bearer token. No automatic cloud photo uploads are performed.

### Database and security

The server opens %LOCALAPPDATA%\PropertyLens\evidence.sqlite3 outside the project. Schema revision 2 adds tables in a SQLite transaction on startup. It does not assign pre-existing drafts to accounts or rebuild their tables. SQLAlchemy provides the relational models and parameterized queries. SQLite-specific startup PRAGMAs, secure deletion and write serialization need equivalents before a PostgreSQL migration.

| Table | Responsibility |
| --- | --- |
| accounts | Unique normalized username, random salt, scrypt password hash and creation time |
| sessions | SHA-256 digest of a random session ID, account foreign key and absolute expiry |
| drafts | Root ID for both guest and saved evidence |
| saved_assessments | One per owned draft, account ID, unique owner/client creation key, property, location, current step, revision, timestamps, archive flag and summary |
| photos | Current private optimized images, thumbnails and metadata |
| analyses | Current analysis job and validated result |
| temporary_reviews | Existing working report table, retained with owned drafts despite its legacy name |
| report_versions | Immutable numbered JSON snapshots with reason, timestamp and assessment foreign key |
| retained_evidence | Processed images referenced by historical versions after removal from current photos |

The report document stays at schema 2.0. It contains fields, register, original AI, decisions, inspector notes, approvals and audit events. Saved reviews use the account identity from the session. Prior reports remain available after edits or regeneration. Analysis completion, report generation, decisions, note saves, review, approval and pre-removal/replacement create versions. Ordinary address and step autosaves update a revision rather than creating a report version. Changed evidence or property details invalidate the working report. Identical saves reuse the draft. If a revision conflict appears, reload before editing.

Only user-entered address text, permitted place IDs and confirmation/adjustment flags are retained for location recovery. Google-returned address content, coordinates and imagery are excluded. Reopen Location to refresh the map. See [Google geocoding storage rules](https://developers.google.com/maps/documentation/geocoding/policies).

Session cookies are HttpOnly, SameSite Strict, scoped to /api and marked Secure under HTTPS. Sessions expire after eight hours. Logout revokes the current session. Passwords use scrypt (N=131072, r=8, p=1) with individual 16-byte salts. Authentication is limited to eight attempts per local IP and username and 30 per IP per five minutes, per process. Login and registration share these limits. The local development ports use HTTP. Keep them on loopback. Use TLS, trusted hosts, centrally enforced limits, account recovery and stronger operational controls before any deployment.

### API

All library calls require a current session. Saved photo, report and analysis endpoints also verify the owner. Guest tokens cannot unlock owned records. Use JSON and the same frontend origin.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /api/auth/register, /api/auth/login, /api/auth/logout | Local account session |
| GET | /api/auth/me | Current username or null |
| POST | /api/library | Create or resume by client_id UUID unique to this owner |
| GET | /api/library | Authorized records, filters, sort, pagination and aggregate counts |
| GET, PATCH | /api/library/{id} | Resume, save property/location/step with revision |
| PATCH | /api/library/{id}/archive | Set archived true or false |
| DELETE | /api/library/{id} | Require matching confirm_id and delete the full record |
| GET | /api/library/{id}/versions | Version numbers, creation times and reasons |
| GET | /api/library/{id}/versions/{number} | Snapshot, including report when available |
| GET | /api/library/{id}/versions/{number}/photos/{photo_id} | Authorized image or ?thumbnail=true |

### Backup and recovery

1. Stop both servers before copying or restoring. Verify no process has the SQLite file open. Keep backups encrypted and outside OneDrive, Git and web roots. They include photos, reviewer data and account hashes. Do not include .env.
2. Copy the entire %LOCALAPPDATA%\PropertyLens directory to a dated, access-controlled backup, including any SQLite sidecar files. Never copy over a running database. Check the copied file with SQLite PRAGMA quick_check and PRAGMA foreign_key_check. Expect ok and zero foreign-key errors.
3. For recovery, preserve the current stopped directory under a different name first. Restore the chosen backup as a complete directory at the original location. Invalidate old logins by executing DELETE FROM sessions in the restored database and committing before startup. Use a compatible application version. Start with start.bat, sign in and verify history counts, an approved report and a historical photo.
4. Keep the previous copy until verification succeeds. To roll back, stop both servers again and restore the previous directory. Retire outdated backups under your retention rules. SQLite secure_delete and cascading deletion do not erase backup copies or guarantee forensic erasure from SSDs. The live database is not separately encrypted.

## Phase 6 | Assessment engine

Open Step 4 through Review manually or Review assessment. A private working report is generated from the current server-side evidence. Opening an unchanged review returns the same report without another Gemini call. Use Checklist for grouped fields, Observations for decisions including rejected entries, and Defect register for potential problems. Search and filters affect the display only. Select a thumbnail for the enlarged processed photo.

Your signed-in username identifies the reviewer and approver. Accept, modify or reject each pending AI observation. Modifications and rejections require reasons. Add observation records human findings. Add manual defect explicitly flags a suspected issue and needs evidence. Choose a visual rating before editing severity or urgency. Save inspector notes before navigating away. Mark reviewed after resolving pending decisions and conflicts. Then explicitly check the approval statement and approve. Editing revokes review and approval. Guest reviewer labels are self-reported. Saved reviews use the signed-in identity. Approval does not certify safety or replace professional inspection.

### Method

The 42 fields cover roof and drainage, exterior, interior, kitchen, bathroom, electrical, plumbing, additional defects and two location-unspecified components. Existing Gemini schema 1.0 remains unchanged. The engine maps exact components, separates doors by explicit location and keeps broad electrical, bathroom, plumbing and finish observations broad. It does not infer a cracked foundation, leak source or hidden damage from keyword matches. A human can assign a more specific field with evidence. Matching AI content after case normalization and sorting evidence IDs is grouped, retaining all original IDs. Different ratings on one component remain separate and yield Unknown until resolved. Rejected entries are excluded from current calculations.

| Rating | Interpretation |
| --- | --- |
| Excellent | Visible finish appears intact with negligible wear |
| Good | Minor wear without material deterioration apparent in the supplied view |
| Fair | Wear or localized deterioration warrants attention |
| Poor | Substantial visible deterioration warrants specialist assessment |
| Critical — suspected | Potentially serious sign requiring prompt professional review |
| Unknown | Missing, conflicting or inadequate evidence |
| Not visible | Explicitly unobserved component |
| Not applicable | Explicitly outside the assessment scope |

Coverage = 100 times the number of fields with one unambiguous, photo-backed visual rating divided by (42 minus Not applicable fields). Round to one decimal. Show N/A for zero applicable fields. Unknown and Not visible remain in the denominator and have no condition penalty. Coverage measures how much could be rated. There is no overall score or accuracy estimate. Unreviewed AI ratings count provisionally in the draft.

Severity describes visible extent. None observed means no issue identified in the view. Minor means localized, Moderate means appreciable, Major means substantial and Potentially serious indicates a possible high-consequence issue. Urgency describes the next review step. Routine means regular follow-up, Soon means arrange a timely check, Prompt professional review means seek expert assessment promptly. Unknown means insufficient evidence. Serious flags require prompt professional review and on-site verification.

The register counts active, deduplicated observations explicitly flagged by a reviewer, rated Poor or Critical, or assigned severity Minor through Potentially serious. This counts possible issues rather than confirmed causes. Confirmation requires an explicit human statement and on-site notes. Critical remains suspected. Each entry refers to the current observation, source, category, decision, confidence if AI-derived, evidence IDs, action and notes. Verification counts active observations flagged for on-site review or involved in conflicting ratings.

### Working report API

Use the owner session or a guest assessment bearer token under /api/assessments/{assessment_id}/report. See /docs for request schemas. Every edit requires report_id and the latest revision. A stale edit returns 409. The document has schema_version 2.0 and embeds the unchanged original_ai result when present. It includes property_info, location status, assessment date, photo metadata, current observations and grouped field references, defect_register, statistics, recommendations, verification_ids, limitations, audit events and approval. Evidence IDs resolve to private photo IDs for authorized thumbnail requests. No image bytes or access tokens belong in this document.

| Method | Relative route | Action |
| --- | --- | --- |
| POST | base | Generate or resume with property_info. Explicit replace_report_id regenerates an outdated draft |
| GET | base | Retrieve the current document or Outdated marker |
| GET | /statistics | Recalculate counts and coverage |
| POST | /observations | Add a human observation |
| PATCH | /observations/{observation_id} | Accept, modify or reject |
| PATCH | /notes | Save inspector notes |
| POST | /review | Mark reviewed |
| POST | /approve | Approve a reviewed document with approve set to true |

Manual addresses are stored with the private draft. Google-derived addresses and coordinates remain in the browser. Only the reported marker confirmation status is stored for Maps. Photo changes, new AI results or changed submitted property information require regeneration. This replaces the working review after confirmation. Saved accounts retain previous versions. Guest access ends on refresh. Step 5 provides PDF and JSON downloads.

## Phase 5 | Gemini photo analysis

The local backend uses the official Google Gen AI Python SDK (tested with google-genai 2.34.0). The default [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) supports image inputs and [structured output](https://ai.google.dev/gemini-api/docs/structured-output). One synthetic live image passed schema validation with Gemini 3.1 Flash-Lite. See PROJECT_STATUS.md. The model name and key presence do not establish access, pricing or accuracy.

### Setup

Keep the key in the backend process environment or ignored root .env. Prefer the process environment on synced workstations. Do not use a VITE_ prefix. Keep existing Maps settings. Restart the backend after changes.

    GEMINI_API_KEY=
    GEMINI_MODEL=gemini-3.1-flash-lite
    GEMINI_REQUEST_TIMEOUT=90
    GEMINI_MAX_RETRIES=1

Timeout is in seconds per SDK request (5 to 180). Allow 0 to 2 extra attempts for transient network, timeout or selected server errors. Quota, configuration, safety and invalid output failures require manual action. Retries may incur charges. Check the applicable [API terms](https://ai.google.dev/gemini-api/docs/terms) and [pricing](https://ai.google.dev/gemini-api/docs/pricing) before use. Unpaid service inputs and outputs may be used for product improvement and human review. Never submit personal, confidential or sensitive material to unpaid services. Paid terms differ and may include temporary provider logging. Local expiry does not control Google retention. Obtain permission and cost approval before live testing.

### Workflow and contract

1. Complete the first two steps with permitted images. Verify evidence IDs, categories and descriptions. Remove personal information from both pixels and labels. The address field, original filenames and inspection notes stay local during analysis.
2. Review manually without a key, or authorize external processing and click Run AI Analysis. The server sends one request with paired labels and optimized JPEGs. The combined optimized image limit is 14 MiB before base64 encoding. No provider file storage API is used.
3. Review the summary, limitations and citations. Compare findings with thumbnails. Record human decisions and corrections separately. AI findings are preliminary. Confidence levels are uncalibrated. Decisions live in the working report and saved report versions. Photo changes invalidate the current review.
4. If analysis fails, check the error, resolve the cause and explicitly consent again. Returning to an unchanged completed analysis reuses it. Changing evidence cannot recall an already submitted request.

GET /api/gemini/status returns configuration flags, safe model name and setup message. With the account session or guest assessment bearer token, use the following routes under /api/assessments/{assessment_id}/analysis.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | base | Status, version, evidence manifest and sanitized error |
| POST | base | JSON with consent set to true and evidence_version from GET. Returns 202 and current state |
| GET | /result | Validated report or HTTP 409 if unavailable or outdated |

States include idle, queued, analyzing, retrying, validating, completed, failed and outdated. Jobs use FastAPI background tasks in a single local process. Restarting interrupts active jobs. The SQLite analysis record expires with its draft. No durable worker queue is configured.

Report schema 1.0 is defined by Report in backend/services/gemini.py and exposed by /docs. The backend assigns IDs, version, timestamp and count. The provider supplies summary, limitations, recommendations, observations and a list of unobserved components. Each observation contains a component, category, condition, direct visual finding, possible defect, severity, urgency, evidence references and explanation, confidence, on-site verification flag, next action and limitations. Missing coverage, invalid enums and unknown references fail validation. Schema validation cannot establish whether an interpretation is accurate.

### Offline verification

The Phase 6 browser runner starts an isolated test API. The Python suite blocks outbound Gemini calls and tests the SDK with a mocked HTTP response. The Edge test uses the local missing-key state and intercepts analysis traffic for the retry and review scenarios. No application fallback simulates AI findings.

## Phase 4 | Private photographs

1. Open http://127.0.0.1:5181/assessment. Choose Manual address, enter the full address and continue. This skips Google Maps and labels the address unverified.
2. Read the notice and confirm permission. Browse or drop up to 10 different still JPG/JPEG, PNG or WebP photographs, each at most 10 MiB.
3. Click a thumbnail to enlarge it. Choose a category, add optional descriptions and inspection notes, then select Save details or Continue. Back retains pending edits in memory. Replacing assigns a fresh evidence ID and clears old annotations and report links.
4. Continue requires processed evidence and checks the server list. Review the evidence before separately authorizing Gemini or proceed to manual review. Go back to remove photos.

### Privacy and configuration

Refreshing or closing loses guest draft access. Delete unwanted photos first. Private processed JPEGs, thumbnails and metadata including original names are stored in %LOCALAPPDATA%\PropertyLens\evidence.sqlite3 outside OneDrive. Multipart originals are discarded after processing. Avoid sensitive filenames and notes. The database relies on OS permissions and is not separately encrypted. Guest access expires after 24 hours without activity. Cleanup runs at startup and every 15 minutes while the server runs. Keep both services on loopback.

Pillow verifies and decodes still images up to 24 MP and 12000 pixels per side. Orientation is corrected before resizing. Fresh RGB pixels on white omit EXIF/GPS. Set PHOTO_MAX_DIMENSION in the root .env (default 2048, range 256 to 4096) and restart the API. JPEG quality is 92 with 4:4:4 sampling. Thumbnails fit 400 pixels at quality 84. SHA-256 detects byte-identical inputs within each draft.

### Evidence API

POST /api/assessments returns an ID and private token. Use the Authorization header with Bearer followed by the token for all operations under /api/assessments/{assessment_id}/photos.

| Method | Relative path | Purpose |
| --- | --- | --- |
| POST | collection | One multipart field named file with Content-Length and X-Photo-Consent set to yes |
| POST | ?replace={photo_id} | Same contract, atomic replacement |
| GET | collection | Metadata ordered by upload time |
| GET | /{photo_id} | Optimized JPEG, add ?thumbnail=true for preview |
| PATCH | /{photo_id} | JSON containing category, description (500 characters) and notes (1500 characters) |
| DELETE | /{photo_id} | Remove photo and thumbnail |

For the optional browser test, run both servers without Maps keys and use installed Microsoft Edge. Run from the project root. The runner uses a disposable database and a mocked Gemini service.

    npm.cmd install --prefix .tools/browser playwright-core axe-core --no-audit --no-fund
    npm.cmd --prefix frontend run build
    .venv\Scripts\python.exe tests/run_browser.py

See PROJECT_STATUS.md for verification results and limits.

## Phase 2 and Phase 3

The frontend includes the responsive landing page, About, Settings, Report History and a five-step assessment workspace. Guest access remains in memory. Processed photos stay on the local server. Report History now uses the Phase 7 account database.

The optional Google Maps provider adds address autocomplete (Places API New), geocoding, a draggable Google map marker, reverse geocoding, elevation, Street View availability/imagery, and a Static Maps reference endpoint. Coordinates and confirmation are carried in the assessment draft. Guest drafts, map coordinates, Places results (except allowed place IDs) and imagery metadata stay in browser memory. Saved assessments retain user-entered text and marker confirmation status. Print the downloaded PDF through your PDF viewer.

### Google Maps Platform setup

No Google Maps credentials are included in this repository. Automated tests use mocked responses; no live Google Maps request has been made from this project, and this implementation does not enable billing.

1. In [Google Cloud Console](https://console.cloud.google.com/), select or create a project. Google Maps Platform requires an eligible billing account; review current pricing and request approval before enabling billing or using the live integration.
2. Enable **Maps JavaScript API**, **Places API (New)**, **Geocoding API**, **Elevation API**, **Maps Static API**, and **Street View Static API** in that project.
3. Create two API keys:
   - **Browser key:** restrict application usage by HTTP referrer to `http://127.0.0.1:5181/*` and `http://localhost:5181/*` for local development. Restrict its APIs to Maps JavaScript API and Places API (New). The browser key is public by design; restrictions are essential.
   - **Server key:** restrict APIs to Places API (New), Geocoding API, Elevation API, Maps Static API and Street View Static API. For deployment, restrict application usage to the backend server's static outbound IP addresses. Never use the server key in frontend code.
4. For production Advanced Markers, create a Google Maps **Map ID** and configure it below. Local development uses Google's `DEMO_MAP_ID` if no Map ID is configured.
5. Copy `.env.example` to a private root `.env` file and set:

   ```dotenv
   GOOGLE_MAPS_SERVER_API_KEY=your-server-key
   VITE_GOOGLE_MAPS_BROWSER_API_KEY=your-referrer-restricted-browser-key
   VITE_GOOGLE_MAPS_MAP_ID=your-map-id
   ```

   Keep the root `.env` private and untracked. Do not put keys in frontend source, browser storage, screenshots, issue reports, or Git. Restart both servers after changing the file.
6. Configure appropriate per-API quotas and billing alerts in Google Cloud. The backend also applies a process-local limit of 30 location requests per client IP per minute. Configure a shared rate limiter at the edge for multi-instance production deployments.

The Maps status panel reports whether the two keys and Map ID are present; this is configuration-only and does **not** verify the keys or their Cloud restrictions. Live requests are initiated only by user interaction. Autocomplete is debounced and session-token based; elevation and Street View metadata are checked after a location resolves.

### Maps endpoints

- `POST /api/maps/geocode`
- `POST /api/maps/reverse-geocode`
- `POST /api/maps/elevation`
- `POST /api/maps/nearby`
- `POST /api/maps/street-view`
- `GET /api/maps/static-map/reference?latitude=…&longitude=…`
- `GET /api/maps/status` (configuration flags only; no key values)

Google Maps content is displayed with attribution. Saved records keep the allowed place ID and user confirmation, without provider imagery or coordinates. Do not scrape, download, or use Maps imagery for AI processing. The Static Maps endpoint currently returns safe request parameters and attribution/storage guidance; PDF generation and map image retrieval are future work.

Build the frontend with `npm.cmd --prefix frontend run build`. Run backend tests with `.venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v`; Google Maps upstream responses are mocked in these tests.

## Fresh installation on Windows

Use Python 3.12 and Node.js 22.16 with npm. Run in PowerShell from the project root.

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd --prefix frontend ci
.\start.bat
```

Vite forwards /api requests to FastAPI. Run npm.cmd --prefix frontend run build to check the frontend build.

Gemini is optional for manual review. Keep API keys in the ignored root `.env` file. Git ignores local data, uploads and reports. OneDrive may still sync these folders.

On the original machine, portable Git is available via .tools\git\cmd\git.exe status.
<!-- Automatic deployment verification -->
