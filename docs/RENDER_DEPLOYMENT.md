# MetaVault Render Deployment

Last updated: 2026-05-18

This project is prepared for a Render Free web service deployment using Docker.

## Why Docker

The Docker image installs the metadata extraction tools MetaVault needs for better analysis quality:

- ExifTool
- FFmpeg/ffprobe
- Poppler/pdfinfo

Using Docker keeps the Render runtime close to the local workstation setup instead of relying on whatever binaries happen to exist in Render's native Node environment.

## Free-Tier Shape

The included `render.yaml` creates one Free web service:

```yaml
services:
  - type: web
    name: metavault
    runtime: docker
    plan: free
```

This does not create a database or persistent disk.

## Important Free-Tier Limits

Render Free web services are good for demos and testing, not production.

- Free services spin down after idle periods and can take about a minute to wake up.
- The service filesystem is ephemeral.
- Saved jobs, cases, and audit entries are stored as local JSON under `/tmp/metavault-data` on Render.
- That local JSON data can be lost when the service restarts, redeploys, or spins down.
- Persistent disks require paid services.
- Free Render Postgres exists, but it expires after 30 days, so it is not used for this MVP deployment.

## Security Notes

This is still an MVP/demo deployment.

- The app's role selector is not real authentication.
- Anyone with the public Render URL can use the app unless you keep the URL private.
- Do not upload sensitive production evidence to the Free deployment.
- Keep the deployment for demos, UI testing, and extraction workflow review.

## Deploy With Render Blueprint

1. Push this repository to GitHub or GitLab.
2. Open Render.
3. Choose **New > Blueprint**.
4. Select the repository.
5. Render reads `render.yaml`.
6. Confirm the `metavault` web service uses the Free plan.
7. Deploy.

After deploy, open the generated `https://<service-name>.onrender.com` URL.

Health check:

```text
/api/v1/health
```

## Manual Web Service Settings

If you deploy manually instead of using Blueprint:

- Service type: Web Service
- Runtime: Docker
- Plan: Free
- Dockerfile path: `./Dockerfile`
- Docker context: `.`
- Health check path: `/api/v1/health`

Environment variables:

```text
NODE_ENV=production
HOST=0.0.0.0
METAVAULT_DATA_DIR=/tmp/metavault-data
METAVAULT_TMP_DIR=/tmp/metavault-tmp
MAX_UPLOAD_BYTES=52428800
```

Render provides `PORT` automatically.

## Post-Deploy Checks

Open these endpoints after the first deploy:

```text
/api/v1/health
/api/v1/capabilities
```

Expected optional tool status:

- `exiftool`: available
- `ffprobe`: available
- `pdfinfo`: available

Then upload a small PDF, DOCX, image, or media file from the UI and confirm results render.

## When Moving Beyond Free Tier

Recommended next upgrades:

1. Add real authentication.
2. Replace local JSON storage with PostgreSQL.
3. Add durable object storage for evidence/report bundles.
4. Move extraction into isolated workers.
5. Add rate limits and upload policy controls.
