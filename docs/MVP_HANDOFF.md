# MetaVault MVP Handoff Documentation

Last updated: 2026-05-12

## Purpose

This document captures the current MetaVault MVP state so development can pause cleanly here and resume later without needing to rediscover the project structure, design decisions, or next steps.

MetaVault is currently an MVP-level file metadata intelligence platform. It can analyze uploaded files, extract metadata, compute hashes, score risk signals, store local jobs/cases/audit records, compare analyses, and export reports.

## Current MVP Status

The project is safe to stop at MVP level now.

The current build is a local, dependency-light MVP. It is not yet a production system, but it is organized so production pieces can be added later without throwing away the current work.

Implemented MVP capabilities:

- Frontend and backend are separated.
- Backend serves the frontend from `frontend/`.
- File upload and metadata analysis work.
- Batch file analysis works for up to 20 files.
- MD5, SHA-1, SHA-256, and SHA-512 hashes are computed.
- Lightweight metadata extraction exists for common file families.
- Optional external extractor hooks exist for `exiftool`, `ffprobe`, and `pdfinfo`.
- Jobs persist locally in JSON.
- Saved investigation cases persist locally in JSON.
- Audit records persist locally in JSON.
- Audit records now use a tamper-evident hash chain.
- Role-based local access checks exist for `viewer`, `analyst`, and `admin`.
- API token enforcement can be enabled with `METAVAULT_API_TOKEN`.
- JSON, CSV, PDF, and STIX 2.1 JSON exports exist.
- Metadata diffing exists.
- Basic backend tests exist.

## How To Run

From the project root:

```powershell
cd backend
npm start
```

Open:

```text
http://127.0.0.1:3000
```

Run tests:

```powershell
cd backend
npm test
```

Optional local token mode:

```powershell
$env:METAVAULT_API_TOKEN="local-dev-token"
npm start
```

When token mode is enabled, the frontend Token field must match the token value.

## Project Structure

```text
metavault/
  README.md
  docs/
    MVP_HANDOFF.md
  backend/
    package.json
    src/
      app.js
      server.js
      config.js
      services/
        analyzer.js
        auditStore.js
        authService.js
        capabilityService.js
        caseStore.js
        diffService.js
        externalExtractors.js
        jobStore.js
        metadataExtractor.js
        reportExporter.js
        riskScorer.js
      utils/
        apiError.js
        fileTypes.js
        request.js
        response.js
        text.js
    test/
      analyzer.test.js
      diffService.test.js
      reportExporter.test.js
      riskScorer.test.js
    data/
      audit-log.json
      cases.json
      jobs.json
  frontend/
    index.html
    src/
      scripts/
        api.js
        app.js
        icons.js
        state.js
        ui.js
      styles/
        app.css
```

## Important Files

Backend:

- `backend/src/server.js`: starts the HTTP server.
- `backend/src/app.js`: API routing and frontend static serving.
- `backend/src/services/analyzer.js`: orchestrates file detection, extraction, hashing, and risk scoring.
- `backend/src/services/metadataExtractor.js`: internal lightweight metadata extraction.
- `backend/src/services/externalExtractors.js`: optional hooks for ExifTool, ffprobe, and pdfinfo.
- `backend/src/services/riskScorer.js`: anomaly and risk scoring rules.
- `backend/src/services/jobStore.js`: local persisted analysis jobs.
- `backend/src/services/caseStore.js`: local persisted investigation cases.
- `backend/src/services/auditStore.js`: audit log and hash-chain verification.
- `backend/src/services/reportExporter.js`: JSON, CSV, PDF, and STIX exports.
- `backend/src/services/authService.js`: local role and optional token checks.

Frontend:

- `frontend/index.html`: application shell.
- `frontend/src/scripts/app.js`: event handling and page workflow.
- `frontend/src/scripts/api.js`: API client.
- `frontend/src/scripts/ui.js`: rendering.
- `frontend/src/scripts/state.js`: frontend state.
- `frontend/src/scripts/icons.js`: centralized icon registry.
- `frontend/src/styles/app.css`: application styling.

## Current API Surface

Core:

- `GET /api/v1/health`
- `GET /api/v1/capabilities`
- `GET /api/v1/schema`
- `POST /api/v1/analyze`
- `POST /api/v1/batch-analyze`
- `GET /api/v1/jobs`
- `GET /api/v1/jobs/{job_id}/status`
- `GET /api/v1/results/{job_id}`
- `DELETE /api/v1/files/{job_id}`

Analysis and reporting:

- `POST /api/v1/compare`
- `GET /api/v1/export/{job_id}?format=json`
- `GET /api/v1/export/{job_id}?format=csv`
- `GET /api/v1/export/{job_id}?format=pdf`
- `GET /api/v1/export/{job_id}?format=stix`

Cases:

- `GET /api/v1/cases`
- `POST /api/v1/cases`
- `GET /api/v1/cases/{case_id}`
- `POST /api/v1/cases/{case_id}/jobs`
- `DELETE /api/v1/cases/{case_id}/jobs/{job_id}`

Audit:

- `GET /api/v1/audit`
- `GET /api/v1/audit/verify`

## Current Storage Model

The MVP uses local JSON files:

- `backend/data/jobs.json`
- `backend/data/cases.json`
- `backend/data/audit-log.json`

Uploaded file contents are not intentionally persisted. Analysis is performed in memory. Optional external extractors write a temporary file under `backend/tmp/` and delete it immediately after extraction.

This is good for local MVP testing, but not for production.

## Current Auth Model

The MVP uses request headers:

- `X-Analyst-Id`
- `X-Analyst-Role`
- `Authorization: Bearer <token>` when `METAVAULT_API_TOKEN` is enabled

Roles:

- `viewer`: read-only
- `analyst`: analyze, compare, export, write cases
- `admin`: analyst permissions plus delete

This is intentionally simple and should be replaced before production.

## Current Extraction Scope

Internal extraction currently covers:

- Basic file identity and size
- MIME/signature detection
- PNG dimensions/chunks
- JPEG dimensions/segments and metadata hints
- PDF info dictionary hints
- ZIP/OOXML package entries, Office core properties, macro hints, embedded object hints
- PE header basics and PDB path hints
- ELF basics
- MP3 ID3 basics
- MP4 atom basics
- JSON/XML/HTML/SVG/YAML/text previews and hints
- Generic binary string samples

Optional extractors:

- `exiftool`
- `ffprobe`
- `pdfinfo`

If these tools are missing, the system reports them as unavailable and continues with internal extraction.

## Current Risk Signals

The MVP flags:

- GPS or location metadata
- Internal path disclosure
- Office macro indicators
- Executable/script content inside archives
- Editing/post-processing software hints
- Executable file submissions
- Future-dated timestamps
- Wide timestamp spread
- Structured file parse errors

Risk scoring is heuristic and should be treated as triage support, not a final forensic conclusion.

## What Is Intentionally Not Done Yet

These are not MVP blockers, but they are important before production:

- No real database yet.
- No background queue yet.
- No real authentication provider yet.
- No user/team/workspace model yet.
- No object storage yet.
- No Docker/Kubernetes deployment yet.
- No malware sandboxing beyond local process boundaries.
- No virus reputation integrations.
- No YARA matching.
- No complete ExifTool-first extraction pipeline.
- No production-grade PDF generation.
- No formal chain-of-custody signing keys.
- No comprehensive test suite.
- No browser E2E tests.
- No CI pipeline.

## What To Do Next When Development Resumes

Recommended order:

1. Replace JSON persistence with a database.

   Use PostgreSQL for jobs, cases, audit entries, users, teams, and saved metadata. Keep the current store modules as the boundary and swap their internals rather than changing every route.

2. Add real authentication.

   Replace local headers with a provider-backed model. Good options: OAuth 2.0/OIDC, SAML later for enterprise, JWT API keys for programmatic access.

3. Add a background job queue.

   Use Redis plus BullMQ, or another queue. File uploads should create queued jobs, and the frontend should poll or subscribe for job progress.

4. Containerize extraction.

   Run file analysis in isolated containers. This matters because uploaded files are untrusted. The current MVP is fine for local development but not enough for hostile samples.

5. Install and standardize external extractors.

   Add ExifTool, ffprobe, pdfinfo, and any Python parser dependencies to the runtime environment. Make extraction output more complete and normalize it into the existing metadata schema.

6. Improve metadata normalization.

   Strengthen the Unified Metadata Schema. Add stable field categories, source provenance, confidence, raw source pointer, and normalized timestamp handling.

7. Add stronger report generation.

   Replace the minimal PDF generator with a proper report renderer. Include executive summary, file identity, hashes, anomalies, timeline, raw metadata appendix, and chain-of-custody section.

8. Add case workflows.

   Cases should support notes, labels, severity, assignees, status, evidence grouping, and report bundles.

9. Add integrations.

   Priority integrations:

   - VirusTotal
   - MalwareBazaar
   - Splunk
   - Elastic
   - Microsoft Sentinel
   - STIX/TAXII workflows

10. Add CI and broader tests.

   Add linting, unit tests, API tests, and browser tests. Make sure uploads, exports, compare, cases, auth, and audit verification are covered.

## Suggested Post-MVP Milestones

Milestone 1: Production Data Layer

- PostgreSQL schema
- Migration scripts
- Replace JSON stores
- Add data validation
- Add backup/restore notes

Milestone 2: Secure Processing

- Queue-based analysis
- Sandboxed extraction workers
- File size/type policy
- Timeout enforcement
- Temp file cleanup verification

Milestone 3: Enterprise Auth

- Real login
- Teams/workspaces
- API keys
- RBAC permissions stored in DB
- Audit actor integrity

Milestone 4: Deep Metadata Extraction

- ExifTool as primary extractor
- ffprobe media extraction
- pefile or equivalent executable parser
- Office/PDF parser improvements
- Parser confidence and source tracking

Milestone 5: Reporting and Integrations

- Strong PDF reports
- STIX/TAXII improvements
- SIEM export
- Reputation lookups
- Batch report bundles

## Known Local Notes

- `exiftool` was not available during MVP verification on this machine.
- The app reports missing optional extractors through `/api/v1/capabilities`.
- Local data files under `backend/data/` are ignored by git.
- Existing audit entries created before hash-chain support are reported as legacy entries.
- The old static prototype, `metavault.html`, is preserved but not part of the running MVP app.

## Resume Checklist

When returning to the project:

1. Start the backend.

   ```powershell
   cd backend
   npm start
   ```

2. Open the app.

   ```text
   http://127.0.0.1:3000
   ```

3. Run tests.

   ```powershell
   cd backend
   npm test
   ```

4. Check optional extractor status.

   ```text
   GET /api/v1/capabilities
   ```

5. Verify audit chain.

   ```text
   GET /api/v1/audit/verify
   ```

6. Read this file before adding major features.

## Development Principle Going Forward

Keep the current boundaries:

- Routes stay in `backend/src/app.js`.
- Analysis orchestration stays in `backend/src/services/analyzer.js`.
- Extraction logic stays behind `metadataExtractor.js` and `externalExtractors.js`.
- Storage changes should stay behind store modules.
- Frontend API calls stay in `frontend/src/scripts/api.js`.
- Frontend rendering stays in `frontend/src/scripts/ui.js`.

That structure will make the next development phase much easier to continue.
