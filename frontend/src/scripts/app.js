import * as api from './api.js';
import { icon, mountIcons } from './icons.js';
import { rememberAnalysis, rememberBatch, setAudit, setCapabilities, setCases, state } from './state.js';
import {
  elements,
  getClientContext,
  renderActiveTab,
  renderAudit,
  renderAuditVerification,
  renderDashboard,
  renderCases,
  renderCaseOptions,
  renderCompareOptions,
  renderCompareResult,
  renderResult,
  setActiveTab,
  setApiStatus,
  setBusy,
  setSelectedFiles,
  setUploadProgress,
  showView
} from './ui.js';

init();

function init() {
  mountIcons();
  bindEvents();
  checkHealth();
  refreshAudit();
  refreshCases();
  hydrateJobs();
  refreshDashboard();
}

function bindEvents() {
  elements.browseButton.addEventListener('click', () => elements.fileInput.click());
  elements.fileInput.addEventListener('change', () => {
    setSelectedFiles(Array.from(elements.fileInput.files || []));
  });
  elements.analyzeButton.addEventListener('click', analyzeSelectedFile);
  elements.exportButton.addEventListener('click', exportCurrentResult);
  elements.saveToCaseButton.addEventListener('click', saveCurrentJobToCase);
  elements.metadataSearch.addEventListener('input', renderActiveTab);
  elements.refreshAuditButton.addEventListener('click', refreshAudit);
  elements.verifyAuditButton.addEventListener('click', verifyAudit);
  elements.refreshCasesButton.addEventListener('click', refreshCases);
  elements.refreshDashboardButton.addEventListener('click', refreshDashboard);
  elements.createCaseButton.addEventListener('click', createSavedCase);
  elements.compareButton.addEventListener('click', compareSelectedJobs);
  elements.roleSelect.addEventListener('change', reloadRemoteState);

  document.querySelectorAll('.side-item').forEach((button) => {
    button.addEventListener('click', () => showView(button.dataset.view));
  });

  document.querySelectorAll('.tab').forEach((button) => {
    button.addEventListener('click', () => setActiveTab(button.dataset.tab));
  });

  elements.dropZone.addEventListener('dragover', (event) => {
    event.preventDefault();
    elements.dropZone.classList.add('dragging');
  });

  elements.dropZone.addEventListener('dragleave', () => {
    elements.dropZone.classList.remove('dragging');
  });

  elements.dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    elements.dropZone.classList.remove('dragging');
    const file = event.dataTransfer.files[0];
    if (file) {
      elements.fileInput.files = event.dataTransfer.files;
      setSelectedFiles(Array.from(event.dataTransfer.files || []));
    }
  });

  document.addEventListener('click', async (event) => {
    const copyButton = event.target.closest('[data-copy]');
    if (copyButton) {
      await navigator.clipboard.writeText(copyButton.dataset.copy);
      copyButton.innerHTML = `${icon('checkCircle')} Copied`;
      setTimeout(() => {
        copyButton.innerHTML = `${icon('copy')} Copy`;
      }, 1400);
      return;
    }

    const recentJob = event.target.closest('[data-job-id]');
    if (recentJob) {
      await loadPersistedJob(recentJob.dataset.jobId);
    }
  });
}

async function checkHealth() {
  try {
    await api.health(getClientContext());
    const payload = await api.capabilities(getClientContext());
    setCapabilities(payload);
    setApiStatus('good', 'API Online');
  } catch {
    setApiStatus('bad', 'API Offline');
  }
}

async function reloadRemoteState() {
  await checkHealth();
  await hydrateJobs();
  await refreshCases();
  await refreshAudit();
  await refreshDashboard();
}

async function analyzeSelectedFile() {
  if (!state.selectedFiles.length) {
    return;
  }

  setBusy(true);
  setApiStatus('neutral', 'Analyzing');
  setUploadProgress(0, true);

  try {
    const payload = state.selectedFiles.length > 1
      ? await api.batchAnalyzeFiles(state.selectedFiles, getClientContext(), (percent) => {
        setUploadProgress(percent, true);
      })
      : await api.analyzeFile(state.selectedFiles[0], getClientContext(), (percent) => {
      setUploadProgress(percent, true);
    });
    if (state.selectedFiles.length > 1) {
      rememberBatch(payload);
    } else {
      rememberAnalysis(payload);
    }
    renderResult();
    await refreshAudit();
    setApiStatus('good', 'API Online');
  } catch (error) {
    setApiStatus('bad', error.message);
  } finally {
    setBusy(false);
    setTimeout(() => setUploadProgress(0, false), 900);
  }
}

async function refreshAudit() {
  try {
    const payload = await api.getAudit(100, getClientContext());
    setAudit(payload.entries || []);
    renderAudit(state.audit);
  } catch {
    renderAudit([]);
  }
}

async function verifyAudit() {
  try {
    const payload = await api.verifyAudit(getClientContext());
    renderAuditVerification(payload);
  } catch (error) {
    setApiStatus('bad', error.message);
  }
}

async function refreshCases() {
  try {
    const payload = await api.listCases(getClientContext());
    setCases(payload.cases || []);
    renderCases(state.cases);
  } catch {
    setCases([]);
    renderCases([]);
  }
}

async function refreshDashboard() {
  try {
    const payload = await api.dashboard(getClientContext());
    renderDashboard(payload);
  } catch (error) {
    renderDashboard(null);
    setApiStatus('bad', error.message);
  }
}

async function hydrateJobs() {
  try {
    const payload = await api.listJobs(getClientContext());
    state.history = payload.jobs || [];
    renderCompareOptions();
    renderCaseOptions();
  } catch {
    renderCompareOptions();
  }
}

async function loadPersistedJob(jobId) {
  try {
    const payload = await api.getResult(jobId, getClientContext());
    state.currentJobId = payload.job_id;
    state.currentResult = payload.result;
    renderResult();
    showView('workbench');
  } catch (error) {
    setApiStatus('bad', error.message);
  }
}

function exportCurrentResult() {
  if (!state.currentJobId) {
    return;
  }

  api.downloadExport(state.currentJobId, elements.exportFormat.value, getClientContext()).catch((error) => {
    setApiStatus('bad', error.message);
  });
}

async function createSavedCase() {
  try {
    const payload = await api.createCase({
      name: elements.caseName.value,
      description: elements.caseDescription.value
    }, getClientContext());
    setCases([payload.case, ...state.cases.filter((record) => record.case_id !== payload.case.case_id)]);
    elements.caseName.value = '';
    elements.caseDescription.value = '';
    renderCases(state.cases);
    setApiStatus('good', 'Case saved');
  } catch (error) {
    setApiStatus('bad', error.message);
  }
}

async function saveCurrentJobToCase() {
  if (!state.currentJobId || !elements.caseSelect.value) {
    setApiStatus('bad', 'Create or select a case first');
    return;
  }

  try {
    const payload = await api.addJobToCase(elements.caseSelect.value, {
      job_id: state.currentJobId
    }, getClientContext());
    setCases([payload.case, ...state.cases.filter((record) => record.case_id !== payload.case.case_id)]);
    renderCases(state.cases);
    setApiStatus('good', 'Saved to case');
  } catch (error) {
    setApiStatus('bad', error.message);
  }
}

async function compareSelectedJobs() {
  const leftJobId = elements.leftJobSelect.value;
  const rightJobId = elements.rightJobSelect.value;

  if (!leftJobId || !rightJobId || leftJobId === rightJobId) {
    renderCompareResult({
      summary: { total_changes: 0, added: 0, removed: 0, changed: 0 },
      changes: []
    });
    return;
  }

  try {
    const diff = await api.compareJobs(leftJobId, rightJobId, getClientContext());
    renderCompareResult(diff);
  } catch (error) {
    elements.compareOutput.className = 'compare-output empty';
    elements.compareOutput.textContent = error.message;
  }
}
