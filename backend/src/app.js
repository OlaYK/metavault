import path from 'node:path';
import { URL } from 'node:url';
import { FRONTEND_DIR, MAX_UPLOAD_BYTES } from './config.js';
import { analyzeFile } from './services/analyzer.js';
import { addAuditEntry, listAuditEntries, verifyAuditChain } from './services/auditStore.js';
import { getActor, requirePermission } from './services/authService.js';
import { createCase, getCase, listCases, addJobToCase, removeJobFromCase } from './services/caseStore.js';
import { getCapabilities } from './services/capabilityService.js';
import { compareResults } from './services/diffService.js';
import { exportResult } from './services/reportExporter.js';
import { createJob, deleteJob, getJob, listJobs } from './services/jobStore.js';
import { parseJsonBody, parseMultipart, readRequestBody } from './utils/request.js';
import { sendBuffer, sendError, sendJson, serveStaticFile } from './utils/response.js';
import { isApiError } from './utils/apiError.js';

export async function handleRequest(request, response) {
  applyCors(response);

  if (request.method === 'OPTIONS') {
    response.writeHead(204);
    response.end();
    return;
  }

  try {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);

    if (url.pathname.startsWith('/api/v1')) {
      await handleApi(request, response, url);
      return;
    }

    await handleFrontend(request, response, url);
  } catch (error) {
    if (isApiError(error)) {
      sendError(response, error.status, error.code, error.message);
      return;
    }
    sendError(response, 500, 'internal_error', error.message);
  }
}

async function handleApi(request, response, url) {
  const route = url.pathname.replace(/^\/api\/v1/, '') || '/';
  const actor = getActor(request);

  if (request.method === 'GET' && route === '/health') {
    sendJson(response, {
      ok: true,
      service: 'metavault-api',
      version: '0.1.0',
      time: new Date().toISOString(),
      actor
    });
    return;
  }

  if (request.method === 'GET' && route === '/capabilities') {
    requirePermission(actor, 'read');
    sendJson(response, await getCapabilities());
    return;
  }

  if (request.method === 'GET' && route === '/dashboard') {
    requirePermission(actor, 'read');
    sendJson(response, await buildDashboardSummary());
    return;
  }

  if (request.method === 'GET' && route === '/schema') {
    requirePermission(actor, 'read');
    sendJson(response, unifiedMetadataSchema());
    return;
  }

  if (request.method === 'POST' && route === '/analyze') {
    requirePermission(actor, 'analyze');
    const body = await readRequestBody(request, MAX_UPLOAD_BYTES);
    const contentType = request.headers['content-type'] || '';
    const analystId = actor.id;

    let upload;
    if (contentType.includes('multipart/form-data')) {
      const parsed = parseMultipart(contentType, body);
      upload = parsed.files.file || parsed.filesList[0] || Object.values(parsed.files)[0];
      if (parsed.fields.analyst_id) {
        upload.analystId = parsed.fields.analyst_id;
      }
    } else {
      upload = {
        filename: request.headers['x-file-name'] || 'upload.bin',
        contentType: request.headers['content-type'] || 'application/octet-stream',
        buffer: body,
        analystId
      };
    }

    if (!upload || !upload.buffer || upload.buffer.length === 0) {
      sendError(response, 400, 'missing_file', 'Upload a file using multipart field "file".');
      return;
    }

    const job = await analyzeAndPersist({
      upload,
      actor,
      analystId,
      event: 'file_analyzed'
    });

    sendJson(response, {
      job_id: job.job_id,
      status: job.status,
      result: job.result,
      links: jobLinks(job.job_id)
    }, 201);
    return;
  }

  if (request.method === 'POST' && route === '/batch-analyze') {
    requirePermission(actor, 'analyze');
    const body = await readRequestBody(request, MAX_UPLOAD_BYTES);
    const contentType = request.headers['content-type'] || '';

    if (!contentType.includes('multipart/form-data')) {
      sendError(response, 400, 'invalid_content_type', 'Batch analysis requires multipart form-data.');
      return;
    }

    const parsed = parseMultipart(contentType, body);
    const uploads = parsed.filesList.filter((file) => file.buffer?.length).slice(0, 20);
    if (!uploads.length) {
      sendError(response, 400, 'missing_file', 'Upload one or more files using multipart field "file".');
      return;
    }

    const jobs = [];
    for (const upload of uploads) {
      jobs.push(await analyzeAndPersist({
        upload,
        actor,
        analystId: parsed.fields.analyst_id || actor.id,
        event: 'file_batch_analyzed'
      }));
    }

    sendJson(response, {
      batch_id: `batch_${Date.now().toString(36)}`,
      count: jobs.length,
      jobs: jobs.map((job) => ({
        job_id: job.job_id,
        status: job.status,
        result: job.result,
        links: jobLinks(job.job_id)
      }))
    }, 201);
    return;
  }

  async function analyzeAndPersist({ upload, actor, analystId, event }) {
    const result = await analyzeFile({
      filename: upload.filename,
      contentType: upload.contentType,
      buffer: upload.buffer,
      analystId: upload.analystId || analystId,
      analystRole: actor.role
    });

    const job = await createJob(result);
    await addAuditEntry({
      event,
      analyst_id: result.audit.analyst_id,
      job_id: job.job_id,
      file_name: result.file.name,
      sha256: result.hashes.sha256,
      risk_score: result.risk.score,
      risk_level: result.risk.level,
      created_at: result.audit.analysis_time
    });

    return job;
  }

  const statusMatch = route.match(/^\/jobs\/([^/]+)\/status$/);
  if (request.method === 'GET' && statusMatch) {
    requirePermission(actor, 'read');
    const job = await getJob(statusMatch[1]);
    if (!job) {
      sendError(response, 404, 'job_not_found', 'No analysis job exists for that id.');
      return;
    }

    sendJson(response, {
      job_id: job.job_id,
      status: job.status,
      created_at: job.created_at,
      completed_at: job.completed_at
    });
    return;
  }

  const resultMatch = route.match(/^\/results\/([^/]+)$/);
  if (request.method === 'GET' && resultMatch) {
    requirePermission(actor, 'read');
    const job = await getJob(resultMatch[1]);
    if (!job) {
      sendError(response, 404, 'job_not_found', 'No analysis job exists for that id.');
      return;
    }

    sendJson(response, {
      job_id: job.job_id,
      status: job.status,
      result: job.result
    });
    return;
  }

  if (request.method === 'GET' && route === '/jobs') {
    requirePermission(actor, 'read');
    const jobs = await listJobs();
    sendJson(response, {
      jobs: jobs.map((job) => ({
        job_id: job.job_id,
        status: job.status,
        file_name: job.result.file.name,
        risk_score: job.result.risk.score,
        risk_level: job.result.risk.level,
        created_at: job.created_at
      }))
    });
    return;
  }

  if (request.method === 'POST' && route === '/compare') {
    requirePermission(actor, 'compare');
    const payload = await parseJsonBody(request, MAX_UPLOAD_BYTES);
    const leftJob = await getJob(payload.left_job_id);
    const rightJob = await getJob(payload.right_job_id);

    if (!leftJob || !rightJob) {
      sendError(response, 404, 'job_not_found', 'Both left_job_id and right_job_id must exist.');
      return;
    }

    sendJson(response, compareResults(leftJob.result, rightJob.result));
    return;
  }

  const exportMatch = route.match(/^\/export\/([^/]+)$/);
  if (request.method === 'GET' && exportMatch) {
    requirePermission(actor, 'export');
    const job = await getJob(exportMatch[1]);
    if (!job) {
      sendError(response, 404, 'job_not_found', 'No analysis job exists for that id.');
      return;
    }

    const format = (url.searchParams.get('format') || 'json').toLowerCase();
    const exported = exportResult(job.result, format);
    sendBuffer(response, exported.body, exported.contentType, exported.filename);
    return;
  }

  if (request.method === 'GET' && route === '/audit') {
    requirePermission(actor, 'read');
    const limit = Number(url.searchParams.get('limit') || 100);
    sendJson(response, {
      entries: await listAuditEntries(limit)
    });
    return;
  }

  if (request.method === 'GET' && route === '/audit/verify') {
    requirePermission(actor, 'read');
    sendJson(response, await verifyAuditChain());
    return;
  }

  if (request.method === 'GET' && route === '/cases') {
    requirePermission(actor, 'read');
    sendJson(response, {
      cases: await listCases()
    });
    return;
  }

  if (request.method === 'POST' && route === '/cases') {
    requirePermission(actor, 'case:write');
    const payload = await parseJsonBody(request, MAX_UPLOAD_BYTES);
    const record = await createCase({
      name: payload.name,
      description: payload.description,
      actor
    });

    await addAuditEntry({
      event: 'case_created',
      analyst_id: actor.id,
      job_id: '',
      file_name: record.name,
      sha256: '',
      risk_score: 0,
      risk_level: 'case',
      created_at: record.created_at
    });

    sendJson(response, { case: record }, 201);
    return;
  }

  const caseMatch = route.match(/^\/cases\/([^/]+)$/);
  if (request.method === 'GET' && caseMatch) {
    requirePermission(actor, 'read');
    const record = await getCase(caseMatch[1]);
    if (!record) {
      sendError(response, 404, 'case_not_found', 'No saved case exists for that id.');
      return;
    }

    sendJson(response, { case: record });
    return;
  }

  const caseJobMatch = route.match(/^\/cases\/([^/]+)\/jobs$/);
  if (request.method === 'POST' && caseJobMatch) {
    requirePermission(actor, 'case:write');
    const payload = await parseJsonBody(request, MAX_UPLOAD_BYTES);
    const job = await getJob(payload.job_id);
    if (!job) {
      sendError(response, 404, 'job_not_found', 'No analysis job exists for that id.');
      return;
    }

    const record = await addJobToCase({
      caseId: caseJobMatch[1],
      job,
      note: payload.note,
      actor
    });

    await addAuditEntry({
      event: 'case_job_added',
      analyst_id: actor.id,
      job_id: job.job_id,
      file_name: job.result.file.name,
      sha256: job.result.hashes.sha256,
      risk_score: job.result.risk.score,
      risk_level: job.result.risk.level,
      created_at: new Date().toISOString()
    });

    sendJson(response, { case: record });
    return;
  }

  const caseJobDeleteMatch = route.match(/^\/cases\/([^/]+)\/jobs\/([^/]+)$/);
  if (request.method === 'DELETE' && caseJobDeleteMatch) {
    requirePermission(actor, 'case:write');
    const record = await removeJobFromCase({
      caseId: caseJobDeleteMatch[1],
      jobId: caseJobDeleteMatch[2]
    });

    await addAuditEntry({
      event: 'case_job_removed',
      analyst_id: actor.id,
      job_id: caseJobDeleteMatch[2],
      file_name: record.name,
      sha256: '',
      risk_score: 0,
      risk_level: 'case',
      created_at: new Date().toISOString()
    });

    sendJson(response, { case: record });
    return;
  }

  const deleteMatch = route.match(/^\/files\/([^/]+)$/);
  if (request.method === 'DELETE' && deleteMatch) {
    requirePermission(actor, 'delete');
    const job = await deleteJob(deleteMatch[1]);
    if (!job) {
      sendError(response, 404, 'job_not_found', 'No analysis job exists for that id.');
      return;
    }

    await addAuditEntry({
      event: 'file_deleted',
      analyst_id: actor.id,
      job_id: job.job_id,
      file_name: job.result.file.name,
      sha256: job.result.hashes.sha256,
      risk_score: job.result.risk.score,
      risk_level: job.result.risk.level,
      created_at: new Date().toISOString()
    });

    sendJson(response, {
      job_id: job.job_id,
      deleted: true
    });
    return;
  }

  sendError(response, 404, 'not_found', 'No API route matched this request.');
}

async function handleFrontend(request, response, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendError(response, 405, 'method_not_allowed', 'Frontend routes only support GET.');
    return;
  }

  const requestedPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const safePath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(FRONTEND_DIR, safePath);
  await serveStaticFile(response, filePath, FRONTEND_DIR);
}

function applyCors(response) {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Analyst-Id, X-Analyst-Role, X-File-Name');
}

function jobLinks(jobId) {
  return {
    status: `/api/v1/jobs/${jobId}/status`,
    results: `/api/v1/results/${jobId}`,
    export_json: `/api/v1/export/${jobId}?format=json`,
    export_csv: `/api/v1/export/${jobId}?format=csv`,
    export_pdf: `/api/v1/export/${jobId}?format=pdf`,
    export_stix: `/api/v1/export/${jobId}?format=stix`
  };
}

function unifiedMetadataSchema() {
  return {
    name: 'MetaVault Unified Metadata Schema',
    version: '0.1.0',
    fields: {
      file: {
        id: 'UUID assigned per analysis job',
        name: 'Original uploaded filename',
        size: 'File size in bytes',
        display_size: 'Human-readable file size',
        extension: 'Filename extension',
        mime_type: 'Detected or supplied MIME type',
        category: 'High-level file family',
        detected_type: 'Human-readable detected type',
        signature: 'Magic-signature hint when available'
      },
      hashes: {
        md5: 'MD5 digest',
        sha1: 'SHA-1 digest',
        sha256: 'SHA-256 digest',
        sha512: 'SHA-512 digest'
      },
      metadata: {
        fields: 'Normalized metadata rows: key, value, standard, category, flag',
        raw_fields: 'Source-specific raw metadata bag',
        timeline: 'Timestamp-like observations extracted from metadata'
      },
      risk: {
        score: 'Integer risk score from 0 to 100',
        level: 'low, medium, or high',
        summary: 'Human-readable risk summary'
      },
      anomalies: {
        severity: 'low, medium, or high',
        title: 'Short finding title',
        description: 'Analyst-readable explanation',
        affected_fields: 'Metadata fields used to generate the finding',
        type: 'Finding category',
        confidence: 'Heuristic confidence percentage'
      },
      audit: {
        analyst_id: 'Actor identifier from request context',
        analyst_role: 'Actor role from request context',
        analysis_time: 'ISO 8601 analysis timestamp',
        retained_file_content: 'Always false in this MVP',
        processing_model: 'Processing/storage model declaration'
      }
    }
  };
}

async function buildDashboardSummary() {
  const [jobs, cases, auditEntries] = await Promise.all([
    listJobs(),
    listCases(),
    listAuditEntries(500)
  ]);

  const risk_counts = { low: 0, medium: 0, high: 0 };
  const category_counts = {};
  const anomalyCounts = new Map();

  for (const job of jobs) {
    const level = job.result.risk.level || 'low';
    risk_counts[level] = (risk_counts[level] || 0) + 1;

    const category = job.result.file.category || 'Unknown';
    category_counts[category] = (category_counts[category] || 0) + 1;

    for (const anomaly of job.result.anomalies || []) {
      anomalyCounts.set(anomaly.title, (anomalyCounts.get(anomaly.title) || 0) + 1);
    }
  }

  const top_anomalies = [...anomalyCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([title, count]) => ({ title, count }));

  return {
    total_jobs: jobs.length,
    total_cases: cases.length,
    audit_entries: auditEntries.length,
    risk_counts,
    category_counts,
    top_anomalies,
    latest_job: jobs[0]
      ? {
        job_id: jobs[0].job_id,
        file_name: jobs[0].result.file.name,
        risk_level: jobs[0].result.risk.level,
        created_at: jobs[0].created_at
      }
      : null
  };
}
