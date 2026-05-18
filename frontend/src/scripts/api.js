const API_ROOT = resolveApiRoot();

export async function health(context = {}) {
  return request('/health', { context });
}

export async function capabilities(context = {}) {
  return request('/capabilities', { context });
}

export async function dashboard(context = {}) {
  return request('/dashboard', { context });
}

export function analyzeFile(file, context = {}, onProgress = () => {}) {
  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('analyst_id', context.analystId || 'local-analyst');

  return upload('/analyze', formData, context, onProgress);
}

export function batchAnalyzeFiles(files, context = {}, onProgress = () => {}) {
  const formData = new FormData();
  for (const file of files) {
    formData.append('file', file, file.name);
  }
  formData.append('analyst_id', context.analystId || 'local-analyst');

  return upload('/batch-analyze', formData, context, onProgress);
}

export async function getAudit(limit = 100, context = {}) {
  return request(`/audit?limit=${encodeURIComponent(limit)}`, { context });
}

export async function verifyAudit(context = {}) {
  return request('/audit/verify', { context });
}

export async function listJobs(context = {}) {
  return request('/jobs', { context });
}

export async function getResult(jobId, context = {}) {
  return request(`/results/${encodeURIComponent(jobId)}`, { context });
}

export async function listCases(context = {}) {
  return request('/cases', { context });
}

export async function createCase(payload, context = {}) {
  return request('/cases', {
    method: 'POST',
    context,
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
}

export async function addJobToCase(caseId, payload, context = {}) {
  return request(`/cases/${encodeURIComponent(caseId)}/jobs`, {
    method: 'POST',
    context,
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
}

export async function compareJobs(leftJobId, rightJobId, context = {}) {
  return request('/compare', {
    method: 'POST',
    context,
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      left_job_id: leftJobId,
      right_job_id: rightJobId
    })
  });
}

export async function downloadExport(jobId, format, context = {}) {
  const response = await fetch(`${API_ROOT}/export/${encodeURIComponent(jobId)}?format=${encodeURIComponent(format)}`, {
    headers: authHeaders(context)
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload?.error?.message || response.statusText || 'Export failed');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const filename = disposition.match(/filename="([^"]+)"/)?.[1] || `metavault-export.${format}`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function request(path, options = {}) {
  const { context = {}, headers = {}, ...fetchOptions } = options;
  const response = await fetch(`${API_ROOT}${path}`, {
    ...fetchOptions,
    headers: {
      ...authHeaders(context),
      ...headers
    }
  });
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();

  if (!response.ok) {
    const message = payload?.error?.message || response.statusText || 'Request failed';
    throw new Error(message);
  }

  return payload;
}

function upload(path, formData, context, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_ROOT}${path}`);

    for (const [name, value] of Object.entries(authHeaders(context))) {
      xhr.setRequestHeader(name, value);
    }

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener('load', () => {
      const payload = parseXhrPayload(xhr);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(payload);
      } else {
        reject(new Error(payload?.error?.message || xhr.statusText || 'Upload failed'));
      }
    });

    xhr.addEventListener('error', () => reject(new Error('Upload failed before reaching the API.')));
    xhr.send(formData);
  });
}

function parseXhrPayload(xhr) {
  const contentType = xhr.getResponseHeader('content-type') || '';
  if (contentType.includes('application/json')) {
    return JSON.parse(xhr.responseText || '{}');
  }
  return xhr.responseText;
}

function authHeaders(context = {}) {
  const headers = {
    'X-Analyst-Id': context.analystId || 'local-analyst',
    'X-Analyst-Role': context.role || 'analyst'
  };

  return headers;
}

function resolveApiRoot() {
  if (window.location.protocol === 'file:') {
    return 'http://127.0.0.1:3000/api/v1';
  }
  return `${window.location.origin}/api/v1`;
}
