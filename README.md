# MetaVault MVP

MetaVault is a file metadata intelligence platform for security and forensic workflows. This MVP separates the browser client from the backend API while keeping the first build dependency-light and runnable with the Node.js version already available on this machine.

For a fuller pause/resume handoff, current MVP status, and next development roadmap, see [docs/MVP_HANDOFF.md](docs/MVP_HANDOFF.md).

For Render Free deployment, see [docs/RENDER_DEPLOYMENT.md](docs/RENDER_DEPLOYMENT.md).

## Structure

```text
metavault/
  Dockerfile
  render.yaml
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
        commands.js
        fileTypes.js
        request.js
        response.js
        text.js
    data/
      audit-log.json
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

## Run

```powershell
cd backend
npm start
```

Then open:

```text
http://127.0.0.1:3000
```

The backend serves the frontend and exposes the API under `/api/v1`.

## Render Free Deployment

This repo includes a Docker-based Render Blueprint:

- `render.yaml`
- `Dockerfile`
- `.dockerignore`

The Docker image installs ExifTool, FFmpeg/ffprobe, and Poppler/pdfinfo for hosted extraction quality.

Deploy through Render with **New > Blueprint** and select this repository. The configured service uses Render's Free web service plan and `/api/v1/health` as the health check.

Free-tier warning: Render Free web services use an ephemeral filesystem. Jobs, cases, and audit entries are demo data only and can be lost when the service restarts, redeploys, or spins down.

## MVP API

- `POST /api/v1/analyze` - multipart upload using field `file`
- `GET /api/v1/results/{job_id}` - retrieve analysis output
- `GET /api/v1/jobs/{job_id}/status` - retrieve job status
- `GET /api/v1/dashboard` - retrieve local investigation summary metrics
- `GET /api/v1/jobs` - list persisted jobs
- `POST /api/v1/compare` - compare two analysis jobs
- `GET /api/v1/export/{job_id}?format=json|csv|pdf|stix|splunk|elastic|sentinel` - export report
- `GET /api/v1/audit` - retrieve audit log entries
- `DELETE /api/v1/files/{job_id}` - remove a persisted job record
- `GET /api/v1/cases` - list saved investigation cases
- `POST /api/v1/cases` - create a saved case
- `POST /api/v1/cases/{case_id}/jobs` - attach an analysis job to a case
- `DELETE /api/v1/cases/{case_id}/jobs/{job_id}` - remove a job from a case
- `GET /api/v1/capabilities` - inspect available internal and optional extractors
- `GET /api/v1/schema` - retrieve the normalized metadata response contract
- `POST /api/v1/batch-analyze` - analyze up to 20 files in one multipart request
- `GET /api/v1/audit/verify` - verify the tamper-evident audit hash chain

## Local Auth

The MVP accepts `X-Analyst-Id` and `X-Analyst-Role` headers. Roles are `viewer`, `analyst`, and `admin`.

The frontend includes analyst and role controls in the top bar.

## Current Extraction Scope

The backend computes MD5, SHA-1, SHA-256, and SHA-512 hashes, detects common file signatures, extracts lightweight metadata from PNG, JPEG, PDF, ZIP/OOXML, PE, ELF, MP3, MP4, JSON, XML, HTML, SVG, YAML, and text-like files, then applies MVP risk heuristics for GPS data, email exposure, identity fields, private IPs, internal paths, device identifiers, collaboration traces, access-control fields, macros, archive executables, archive path traversal entries, external links, editing software, executable submissions, future timestamps, and wide timestamp spreads.

Exports currently support JSON, CSV, PDF, STIX 2.1 JSON, Splunk JSON, Elastic NDJSON, and Microsoft Sentinel CSV.

Audit records are stored with a hash-chain signature for tamper-evident local verification. Older entries created before this feature are reported as legacy entries by `/api/v1/audit/verify`.

If installed locally, MetaVault also runs optional external extractors against an ephemeral temp copy and deletes the temp file immediately after extraction:

- `ExifTool` for deep metadata extraction
- `ffprobe` from FFmpeg for audio/video stream and container metadata
- `pdfinfo` from Poppler for PDF document metadata

On this workstation these tools were installed with WinGet. If a fresh terminal does not immediately find the aliases, MetaVault also checks the common WinGet install locations directly.

This is intentionally structured so deeper Phase 1 extraction can be added behind `backend/src/services/metadataExtractor.js` without changing the frontend contract.

## Tests

```powershell
cd backend
npm test
```
