# PropertyLens Phase 9 verification

Windows, Python 3.12, Node 22.16, Vite 7.3.8. Local site http://127.0.0.1:5181/ . See README.md for commands. Phase 10 is pending approval.

## Passed

- All 47 existing tests plus 6 new tests passed (53 total). Coverage includes session rotation and expiry, access isolation, competing edits, restart persistence, validation, special characters, ten photos, Unicode addresses and historical exports.
- Production build succeeded. Site and direct and proxied API health returned HTTP 200. Signed-out library returned 401.
- Edge passed at 320, 375, 390, 768, 1024, 1366 and 1920 CSS pixels with synthetic data. Checked navigation, horizontal overflow, uploads, replacement, previews, annotations, consent, simulated analysis failure and retry, review edits, approval, regeneration, accounts, autosave, reload, version downloads, archive, restore and deletion. Signed-in AI workflow ran at 1366. Other saved workflows used manual input. No console errors recorded.
- Mock AI tests covered 400, 401, 403, 404, 429, 500, 503, network failures and timeouts. Interrupted analysis recovery and unsupported claims have regression coverage.
- Read-only database integrity returned ok with zero foreign key violations. A synthetic SQLite backup restored to a separate file passed integrity, foreign keys, schema version 2 and photo byte checks. Restart and login preserved address, photo and approval. No live restore performed.
- PDF and JSON tests passed. Visual review of all eight pages of the existing synthetic sample (reports/sample-ecfadb0e/check.png) found readable text, repeated checklist headers and page numbering, with no apparent clipping, overlap or stretched photos.
- npm audit (all and runtime) reported zero vulnerabilities. pip-audit initially reported six unique pip advisories in 12 rows. After upgrading local pip from 25.0.1 to 26.3.1, no known findings remained. pip check passed. Removed unused googlemaps dependency.
- The exact configured Gemini secret was absent from 78 checked files including application code, built assets, logs and report material. The local repository had zero commits. Environment, sample reports and database paths checked were ignored. No tracked .env or SQLite database found. This check cannot establish past sharing.

## Accessibility and timing

axe-core A/AA checks found contrast issues on Home, About, Settings, signed-out History and initial Assessment (48, 26, 26, 11 and 15 affected nodes). After fixes, zero violations were detected on those states. Added focus and skip navigation, responsive wrapping, route titles and metadata. No Lighthouse score, full assistive technology review or WCAG certification.

| Local measurement | Before | After |
|---|---:|---:|
| Initial JS bytes | 365184 | 288642 |
| Initial JS gzip kB | 117.48 | 92.50 |
| Median first contentful paint ms | 212 | 228 |
| Upload ms | 70.60 | 74.15 |
| Review generation ms (single) | 45.45 | 57.04 |
| Preview ms | 18.09 | 14.31 |
| JSON ms | 16.88 | 14.71 |
| PDF ms | 286.32 | 256.35 |
| PDF peak Python allocation bytes | 35072215 | 35075547 |

Route splitting reduced initial JS by 21%. First paint slowed in this sample. Five fresh Edge pages per build with external fonts blocked. In-process API used ten synthetic 1200 by 800 images and five export runs. Local load varied. Upload and review were slower, PDF memory essentially unchanged. JSON stayed at 12814 bytes and PDF changed from 118628 to 118622 bytes. No cloud latency measured.

## Changes and release checklist

- Updated backend/main.py, backend/routes/{auth,exports}.py and backend/services/{evidence,gemini,pdf}.py. Load configuration before storage, constrain request size and cross-site writes, secure production cookies, suppress validation input echo, add private response headers, batch export queries, limit unsupported AI claims, release decoded images and support portable fonts.
- Updated frontend/index.html and frontend/src/{App.jsx,index.css,components/Layout.jsx,components/Workspace.jsx,components/Downloads.jsx} including export MIME and attachment checks.
- Updated .env.example, requirements.txt, README.md, PROJECT_STATUS.md and tests/{run_browser.py,browser.cjs,test_analysis.py,test_restart.py}. Added this report, deploy/propertylens.service.example and tests/{audit.cjs,benchmark.py,test_hardening.py}. start.bat unchanged.

No outstanding failures in executed suites. Skipped live Gemini and Google Maps. No billing changes. Live Maps, AI accuracy, provider quotas, physical devices, Linux and AWS remain unverified.

- [ ] Test the service example, font coverage, file permissions, persistent storage and recovery on Linux staging.
- [ ] Configure HTTPS, trusted proxy, secure origin, frontend security headers, edge abuse controls and guest and signup budgets. Use one worker while rate limits are process-local.
- [ ] Protect secrets outside synced folders. Rotate the key if earlier local example configuration or OneDrive copies reached anyone untrusted. Encrypt storage and backups, establish retention and rehearse recovery.
- [ ] Review account recovery and email verification gaps, AI prompt injection and human review, accessibility and performance under realistic load. Verify Maps only with authorized configuration.
- [ ] Obtain approval before GitHub or AWS work. No push or deployment performed.

## Phase 3.1 follow-up | 17 December 2026

The Phase 9 results above predate the ArcGIS integration. Tests used the browser origin http://127.0.0.1:5181 and public addresses. Vite read the root key. Git ignores .env and frontend/dist. The browser key is visible to browser users. An exact-value scan found no matches in checked application sources, tests, reports, root docs, .env.example or local tool logs. Export redaction includes the ArcGIS key.

| Live request | Result |
| --- | --- |
| Suggest, 350 Fifth Avenue, New York | HTTP 200, one suggestion |
| Forward lookup, same US address | HTTP 200, candidate returned |
| Forward lookup, India Gate, Kartavya Path, New Delhi | HTTP 200, candidate returned |
| Reverse lookup, US point | HTTP 200, result returned |
| Elevation, US point | HTTP 200, result returned |
| Nearby hospitals, US point | HTTP 200, five search matches |
| Street and satellite | HTTP 200 for both styles and both tile services |

The REST runner initially failed during cleanup after receiving the results. Fixed cleanup without repeating the service suite. Removing an incompatible view UI override resolved SDK initialization. The final live SDK check used a synthetic marker and mocked reverse lookup. Verified WebGL2, visible canvas, street to satellite transition, real mouse drag and 375 px layout. Search matches do not prove exact property boundaries or amenity classifications. School and supermarket searches were not separately exercised live. Physical devices, Google Maps, remaining account quota and production origins are unverified.

57 backend tests passed including 8 export cases. 9 JavaScript service tests passed. Mocked GIS and disposable assessment workflows passed at 375 and 1366 px, including saved draft payload checks, reload, review, history and downloads. Run tests/run_browser.py with PL_ARC_TEST=1 and PL_WIDTHS=375,1366 after building to exercise the saved ArcGIS variant. Gemini was mocked. Vite build passed. Restarted API, direct and proxied health and assessment page returned HTTP 200.

New files include frontend/src/components/{ArcMap,ArcLocation}.jsx, frontend/src/services/arcgis.js and tests/{arc-browser.cjs,arc-live.cjs,arcgis.mjs,test_arcgis.py}. Updated App, Assessment, Settings, Workspace, Review, index.css, backend library/review/exports routes, assessment and PDF services, browser and export tests, .env.example and handoff docs.
