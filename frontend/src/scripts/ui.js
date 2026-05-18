import { state } from './state.js';
import { icon } from './icons.js';

export const elements = {
  apiStatus: document.querySelector('#apiStatus'),
  analystId: document.querySelector('#analystId'),
  roleSelect: document.querySelector('#roleSelect'),
  fileInput: document.querySelector('#fileInput'),
  browseButton: document.querySelector('#browseButton'),
  analyzeButton: document.querySelector('#analyzeButton'),
  selectedFile: document.querySelector('#selectedFile'),
  dropZone: document.querySelector('#dropZone'),
  resultPanel: document.querySelector('#resultPanel'),
  resultTitle: document.querySelector('#resultTitle'),
  exportFormat: document.querySelector('#exportFormat'),
  exportButton: document.querySelector('#exportButton'),
  caseSelect: document.querySelector('#caseSelect'),
  saveToCaseButton: document.querySelector('#saveToCaseButton'),
  uploadProgressCard: document.querySelector('#uploadProgressCard'),
  uploadProgressLabel: document.querySelector('#uploadProgressLabel'),
  uploadProgressBar: document.querySelector('#uploadProgressBar'),
  metadataSearch: document.querySelector('#metadataSearch'),
  tabContent: document.querySelector('#tabContent'),
  recentJobs: document.querySelector('#recentJobs'),
  auditList: document.querySelector('#auditList'),
  auditVerification: document.querySelector('#auditVerification'),
  refreshAuditButton: document.querySelector('#refreshAuditButton'),
  verifyAuditButton: document.querySelector('#verifyAuditButton'),
  leftJobSelect: document.querySelector('#leftJobSelect'),
  rightJobSelect: document.querySelector('#rightJobSelect'),
  compareButton: document.querySelector('#compareButton'),
  compareOutput: document.querySelector('#compareOutput'),
  refreshDashboardButton: document.querySelector('#refreshDashboardButton'),
  dashboardMetrics: document.querySelector('#dashboardMetrics'),
  dashboardDetails: document.querySelector('#dashboardDetails'),
  refreshCasesButton: document.querySelector('#refreshCasesButton'),
  caseName: document.querySelector('#caseName'),
  caseDescription: document.querySelector('#caseDescription'),
  createCaseButton: document.querySelector('#createCaseButton'),
  caseList: document.querySelector('#caseList'),
  metricRisk: document.querySelector('#metricRisk'),
  metricRiskLabel: document.querySelector('#metricRiskLabel'),
  metricType: document.querySelector('#metricType'),
  metricCategory: document.querySelector('#metricCategory'),
  metricFields: document.querySelector('#metricFields'),
  metricAnomalies: document.querySelector('#metricAnomalies')
};

export function setApiStatus(status, message) {
  elements.apiStatus.className = `status-pill ${status}`;
  elements.apiStatus.textContent = message;
}

export function setSelectedFile(file) {
  setSelectedFiles(file ? [file] : []);
}

export function setSelectedFiles(files) {
  state.selectedFiles = files;
  state.selectedFile = files[0] || null;

  if (!files.length) {
    elements.selectedFile.textContent = 'No file selected';
  } else if (files.length === 1) {
    elements.selectedFile.textContent = `${files[0].name} (${formatBytes(files[0].size)})`;
  } else {
    const totalBytes = files.reduce((total, file) => total + file.size, 0);
    elements.selectedFile.textContent = `${files.length} files selected (${formatBytes(totalBytes)})`;
  }

  elements.analyzeButton.disabled = files.length === 0;
}

export function setBusy(isBusy) {
  elements.analyzeButton.disabled = isBusy || state.selectedFiles.length === 0;
  elements.analyzeButton.innerHTML = `${icon('scan')} ${isBusy ? 'Analyzing' : 'Analyze'}`;
}

export function getClientContext() {
  return {
    analystId: elements.analystId.value.trim() || 'local-analyst',
    role: elements.roleSelect.value || 'analyst'
  };
}

export function setUploadProgress(percent, visible = true) {
  const safePercent = Math.max(0, Math.min(100, Number(percent) || 0));
  elements.uploadProgressCard.classList.toggle('hidden', !visible);
  elements.uploadProgressLabel.textContent = `${safePercent}%`;
  elements.uploadProgressBar.style.width = `${safePercent}%`;
}

export function showView(name) {
  document.querySelectorAll('.view').forEach((view) => view.classList.remove('active'));
  document.querySelector(`#view-${name}`)?.classList.add('active');
  document.querySelectorAll('.side-item').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === name);
  });
}

export function setActiveTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === tab);
  });
  renderActiveTab();
}

export function renderResult() {
  const result = state.currentResult;
  if (!result) {
    return;
  }

  elements.resultPanel.classList.remove('hidden');
  elements.resultTitle.textContent = result.file.name;
  elements.metricRisk.textContent = `${result.risk.score}/100`;
  elements.metricRiskLabel.innerHTML = `<span class="badge ${riskClass(result.risk.level)}">${escapeHtml(result.risk.level)}</span>`;
  elements.metricType.textContent = result.file.detected_type;
  elements.metricCategory.textContent = result.file.category;
  elements.metricFields.textContent = result.metadata.fields.length;
  elements.metricAnomalies.textContent = result.anomalies.length;
  renderRecentJobs();
  renderCompareOptions();
  renderCaseOptions();
  renderActiveTab();
}

export function renderActiveTab() {
  const result = state.currentResult;
  if (!result) {
    elements.tabContent.innerHTML = '';
    return;
  }

  if (state.activeTab === 'metadata') {
    elements.metadataSearch.parentElement.classList.remove('hidden');
    elements.tabContent.innerHTML = renderMetadata(result, elements.metadataSearch.value);
  } else {
    elements.metadataSearch.parentElement.classList.add('hidden');
  }

  if (state.activeTab === 'anomalies') {
    elements.tabContent.innerHTML = renderAnomalies(result);
  }

  if (state.activeTab === 'hashes') {
    elements.tabContent.innerHTML = renderHashes(result);
  }

  if (state.activeTab === 'timeline') {
    elements.tabContent.innerHTML = renderTimeline(result);
  }
}

export function renderAudit(entries) {
  if (!entries.length) {
    elements.auditList.className = 'audit-list empty';
    elements.auditList.textContent = 'No audit entries yet';
    return;
  }

  elements.auditList.className = 'audit-list';
  elements.auditList.innerHTML = entries.map((entry) => `
    <article class="audit-item">
      <h3 class="title-with-icon">${icon(entry.event === 'file_deleted' ? 'archive' : 'history')} ${escapeHtml(entry.event.replace(/_/g, ' '))}</h3>
      <p>${escapeHtml(entry.file_name || 'unknown file')} - ${escapeHtml(entry.risk_level || 'unknown')} risk - ${escapeHtml(entry.created_at || '')}</p>
      <p class="mono">job: ${escapeHtml(entry.job_id || '')}<br>sha256: ${escapeHtml(entry.sha256 || '')}</p>
    </article>
  `).join('');
}

export function renderAuditVerification(payload) {
  if (!payload) {
    elements.auditVerification.className = 'audit-verification hidden';
    elements.auditVerification.innerHTML = '';
    return;
  }

  elements.auditVerification.className = 'audit-verification';
  elements.auditVerification.innerHTML = `
    <article class="audit-item">
      <h3 class="title-with-icon">${icon(payload.valid ? 'checkCircle' : 'alertTriangle')} Audit chain ${payload.valid ? 'valid' : 'needs review'}</h3>
      <p>${payload.signed_entries} signed entries, ${payload.legacy_entries} legacy entries, ${payload.total_entries} total.</p>
      <p class="mono">head: ${escapeHtml(payload.head_hash || '(empty)')}</p>
      ${payload.findings.length ? `<div class="anomaly-list">${payload.findings.slice(0, 8).map((finding) => `
        <article class="diff-item">
          <h3>${escapeHtml(finding.severity)} finding</h3>
          <p>${escapeHtml(finding.message)}</p>
        </article>
      `).join('')}</div>` : ''}
    </article>
  `;
}

export function renderCompareOptions() {
  const options = state.history.map((job) => `
    <option value="${escapeAttr(job.job_id)}">${escapeHtml(job.file_name)} - ${escapeHtml(job.risk_level)}</option>
  `).join('');

  elements.leftJobSelect.innerHTML = options || '<option value="">No jobs</option>';
  elements.rightJobSelect.innerHTML = options || '<option value="">No jobs</option>';

  if (state.history.length > 1) {
    elements.leftJobSelect.value = state.history[1].job_id;
    elements.rightJobSelect.value = state.history[0].job_id;
  }
}

export function renderDashboard(summary) {
  if (!summary) {
    elements.dashboardMetrics.innerHTML = '';
    elements.dashboardDetails.innerHTML = '<p class="empty">No dashboard data available.</p>';
    return;
  }

  elements.dashboardMetrics.innerHTML = `
    ${dashboardMetric('Jobs', summary.total_jobs, 'Persisted analyses', 'fileSearch')}
    ${dashboardMetric('Cases', summary.total_cases, 'Saved investigations', 'database')}
    ${dashboardMetric('High Risk', summary.risk_counts.high || 0, 'Files needing review', 'alertTriangle')}
    ${dashboardMetric('Audit', summary.audit_entries, 'Recorded events', 'history')}
  `;

  elements.dashboardDetails.innerHTML = `
    <article class="case-card">
      <h3 class="title-with-icon">${icon('layers')} File Categories</h3>
      <div class="dashboard-list">
        ${Object.entries(summary.category_counts).map(([name, count]) => `
          <div class="dashboard-row"><span>${escapeHtml(name)}</span><strong>${count}</strong></div>
        `).join('') || '<p class="empty">No analyzed files yet.</p>'}
      </div>
    </article>
    <article class="case-card">
      <h3 class="title-with-icon">${icon('activity')} Top Findings</h3>
      <div class="dashboard-list">
        ${summary.top_anomalies.map((item) => `
          <div class="dashboard-row"><span>${escapeHtml(item.title)}</span><strong>${item.count}</strong></div>
        `).join('') || '<p class="empty">No anomaly patterns yet.</p>'}
      </div>
    </article>
  `;
}

function dashboardMetric(label, value, detail, iconName) {
  return `
    <article class="metric">
      <div class="metric-head">
        <span class="metric-label">${escapeHtml(label)}</span>
        <span class="metric-icon">${icon(iconName)}</span>
      </div>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
    </article>
  `;
}

export function renderCaseOptions() {
  const options = state.cases.map((record) => `
    <option value="${escapeAttr(record.case_id)}">${escapeHtml(record.name)} (${record.jobs.length})</option>
  `).join('');

  elements.caseSelect.innerHTML = options || '<option value="">No saved case</option>';
}

export function renderCases(cases) {
  renderCaseOptions();

  if (!cases.length) {
    elements.caseList.className = 'case-list empty';
    elements.caseList.textContent = 'No saved cases yet.';
    return;
  }

  elements.caseList.className = 'case-list';
  elements.caseList.innerHTML = cases.map((record) => `
    <article class="case-card">
      <header>
        <div>
          <h3 class="title-with-icon">${icon('database')} ${escapeHtml(record.name)}</h3>
          <p>${escapeHtml(record.description || 'No description')}</p>
        </div>
        <span class="badge low">${record.jobs.length} jobs</span>
      </header>
      <p class="mono">case: ${escapeHtml(record.case_id)}<br>updated: ${escapeHtml(record.updated_at)}</p>
      <div class="case-jobs">
        ${record.jobs.map((job) => `
          <div class="case-job">
            <div>
              <strong>${escapeHtml(job.file_name)}</strong>
              <p class="mono">sha256: ${escapeHtml(job.sha256)}</p>
            </div>
            <span class="badge ${riskClass(job.risk_level)}">${escapeHtml(job.risk_level)}</span>
          </div>
        `).join('') || '<p class="empty">No jobs saved in this case yet.</p>'}
      </div>
    </article>
  `).join('');
}

export function renderCompareResult(diff) {
  if (!diff) {
    elements.compareOutput.className = 'compare-output empty';
    elements.compareOutput.textContent = 'Run two analyses to compare metadata.';
    return;
  }

  elements.compareOutput.className = 'compare-output';
  elements.compareOutput.innerHTML = `
    <div class="summary-grid">
      <article class="metric">
        <div class="metric-head">
          <span class="metric-label">Total</span>
          <span class="metric-icon">${icon('layers')}</span>
        </div>
        <strong>${diff.summary.total_changes}</strong>
        <small>Changed fields</small>
      </article>
      <article class="metric">
        <div class="metric-head">
          <span class="metric-label">Added</span>
          <span class="metric-icon">${icon('checkCircle')}</span>
        </div>
        <strong>${diff.summary.added}</strong>
        <small>Only in right job</small>
      </article>
      <article class="metric">
        <div class="metric-head">
          <span class="metric-label">Removed</span>
          <span class="metric-icon">${icon('archive')}</span>
        </div>
        <strong>${diff.summary.removed}</strong>
        <small>Only in left job</small>
      </article>
      <article class="metric">
        <div class="metric-head">
          <span class="metric-label">Changed</span>
          <span class="metric-icon">${icon('arrowLeftRight')}</span>
        </div>
        <strong>${diff.summary.changed}</strong>
        <small>Value mismatch</small>
      </article>
    </div>
    <div class="anomaly-list">
      ${diff.changes.slice(0, 80).map((change) => `
        <article class="diff-item">
          <h3 class="title-with-icon">${icon(change.type === 'changed' ? 'arrowLeftRight' : 'fileText')} ${escapeHtml(change.key)} <span class="badge ${change.type === 'changed' ? 'medium' : 'low'}">${escapeHtml(change.type)}</span></h3>
          <p class="mono">left: ${escapeHtml(change.left || '(empty)')}</p>
          <p class="mono">right: ${escapeHtml(change.right || '(empty)')}</p>
        </article>
      `).join('') || '<p class="empty">No metadata differences found.</p>'}
    </div>
  `;
}

function renderMetadata(result, filter = '') {
  const query = filter.trim().toLowerCase();
  const fields = result.metadata.fields.filter((field) => {
    if (!query) {
      return true;
    }
    return `${field.key} ${field.value} ${field.standard} ${field.category}`.toLowerCase().includes(query);
  });

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Field</th>
            <th>Value</th>
            <th>Standard</th>
            <th>Category</th>
            <th>Flag</th>
          </tr>
        </thead>
        <tbody>
          ${fields.map((field) => `
            <tr>
              <td class="mono">${escapeHtml(field.key)}</td>
              <td class="mono">${escapeHtml(field.value)}</td>
              <td>${escapeHtml(field.standard)}</td>
              <td>${escapeHtml(field.category)}</td>
              <td>${field.flag ? `<span class="badge medium">${escapeHtml(field.flag)}</span>` : ''}</td>
            </tr>
          `).join('') || '<tr><td colspan="5" class="empty">No matching metadata fields.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function renderAnomalies(result) {
  if (!result.anomalies.length) {
    return '<div class="empty">No immediate metadata risk signals detected.</div>';
  }

  return `
    <div class="anomaly-list">
      ${result.anomalies.map((item) => `
        <article class="anomaly-item">
          <div>
            <h3 class="title-with-icon">${icon(item.severity === 'high' ? 'alertTriangle' : 'activity')} ${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.description)}</p>
            <p class="mono">Fields: ${escapeHtml(item.affected_fields.join(', ') || 'n/a')} - Confidence: ${escapeHtml(item.confidence)}%</p>
          </div>
          <span class="badge ${riskClass(item.severity)}">${escapeHtml(item.severity)}</span>
        </article>
      `).join('')}
    </div>
  `;
}

function renderHashes(result) {
  const sha256 = result.hashes.sha256;
  return `
    <div class="hash-list">
      ${Object.entries(result.hashes).map(([name, value]) => `
        <article class="hash-item">
          <strong class="title-with-icon">${icon('hash')} ${escapeHtml(name.toUpperCase())}</strong>
          <span class="mono">${escapeHtml(value)}</span>
          <button class="copy-button" data-copy="${escapeAttr(value)}" type="button">${icon('copy')} Copy</button>
        </article>
      `).join('')}
      <article class="hash-item">
        <strong class="title-with-icon">${icon('search')} Reputation</strong>
        <span class="mono">Open this SHA-256 in external reputation portals.</span>
        <span class="external-links">
          <a href="https://www.virustotal.com/gui/file/${encodeURIComponent(sha256)}" target="_blank" rel="noreferrer">VirusTotal</a>
          <a href="https://bazaar.abuse.ch/sample/${encodeURIComponent(sha256)}/" target="_blank" rel="noreferrer">MalwareBazaar</a>
        </span>
      </article>
    </div>
  `;
}

function renderTimeline(result) {
  if (!result.timeline.length) {
    return '<div class="empty">No timestamp metadata found.</div>';
  }

  return `
    <div class="timeline-list">
      ${result.timeline.map((item) => `
        <article class="timeline-item">
          <h3 class="title-with-icon">${icon('clock')} ${escapeHtml(item.title)}</h3>
          <p class="mono">${escapeHtml(item.time)}</p>
          <p>${escapeHtml(item.description)}</p>
        </article>
      `).join('')}
    </div>
  `;
}

function renderRecentJobs() {
  if (!state.history.length) {
    elements.recentJobs.className = 'recent-list empty';
    elements.recentJobs.textContent = 'No analyses yet';
    return;
  }

  elements.recentJobs.className = 'recent-list';
  elements.recentJobs.innerHTML = state.history.map((job) => `
    <button class="recent-job" type="button" data-job-id="${escapeAttr(job.job_id)}">
      <strong class="title-with-icon">${icon('fileText')} ${escapeHtml(job.file_name)}</strong>
      <span>${escapeHtml(job.risk_level)} - ${escapeHtml(job.risk_score)}/100</span>
    </button>
  `).join('');
}

function riskClass(level) {
  return level === 'high' ? 'high' : level === 'medium' ? 'medium' : 'low';
}

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#096;');
}
