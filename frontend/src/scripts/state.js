export const state = {
  selectedFile: null,
  selectedFiles: [],
  currentJobId: '',
  currentResult: null,
  activeTab: 'metadata',
  history: [],
  audit: [],
  cases: [],
  capabilities: null,
  uploadProgress: 0
};

export function rememberAnalysis(payload) {
  state.currentJobId = payload.job_id;
  state.currentResult = payload.result;

  const item = {
    job_id: payload.job_id,
    file_name: payload.result.file.name,
    risk_score: payload.result.risk.score,
    risk_level: payload.result.risk.level,
    created_at: payload.result.audit.analysis_time
  };

  state.history = [item, ...state.history.filter((job) => job.job_id !== item.job_id)].slice(0, 20);
}

export function rememberBatch(payload) {
  const jobs = payload.jobs || [];
  if (!jobs.length) {
    return;
  }

  state.currentJobId = jobs[0].job_id;
  state.currentResult = jobs[0].result;
  const items = jobs.map((job) => ({
    job_id: job.job_id,
    file_name: job.result.file.name,
    risk_score: job.result.risk.score,
    risk_level: job.result.risk.level,
    created_at: job.result.audit.analysis_time
  }));
  const existing = state.history.filter((job) => !items.some((item) => item.job_id === job.job_id));
  state.history = [...items, ...existing].slice(0, 20);
}

export function setAudit(entries) {
  state.audit = entries;
}

export function setCases(cases) {
  state.cases = cases;
}

export function setCapabilities(capabilities) {
  state.capabilities = capabilities;
}
