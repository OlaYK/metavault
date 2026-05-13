import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { CASES_FILE, DATA_DIR } from '../config.js';
import { ApiError } from '../utils/apiError.js';

export async function createCase({ name, description = '', actor }) {
  const trimmedName = String(name || '').trim();
  if (!trimmedName) {
    throw new ApiError(400, 'missing_case_name', 'Case name is required.');
  }

  const now = new Date().toISOString();
  const record = {
    case_id: randomUUID(),
    name: trimmedName.slice(0, 120),
    description: String(description || '').trim().slice(0, 1000),
    created_at: now,
    updated_at: now,
    created_by: actor.id,
    jobs: []
  };

  const cases = await readCases();
  cases.unshift(record);
  await writeCases(cases);
  return record;
}

export async function listCases() {
  const cases = await readCases();
  return cases.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function getCase(caseId) {
  const cases = await readCases();
  return cases.find((record) => record.case_id === caseId);
}

export async function addJobToCase({ caseId, job, note = '', actor }) {
  const cases = await readCases();
  const record = cases.find((item) => item.case_id === caseId);
  if (!record) {
    throw new ApiError(404, 'case_not_found', 'No saved case exists for that id.');
  }

  const jobRecord = {
    job_id: job.job_id,
    file_name: job.result.file.name,
    sha256: job.result.hashes.sha256,
    risk_score: job.result.risk.score,
    risk_level: job.result.risk.level,
    added_at: new Date().toISOString(),
    added_by: actor.id,
    note: String(note || '').slice(0, 500)
  };

  record.jobs = [jobRecord, ...record.jobs.filter((item) => item.job_id !== job.job_id)];
  record.updated_at = jobRecord.added_at;
  await writeCases(cases);
  return record;
}

export async function removeJobFromCase({ caseId, jobId }) {
  const cases = await readCases();
  const record = cases.find((item) => item.case_id === caseId);
  if (!record) {
    throw new ApiError(404, 'case_not_found', 'No saved case exists for that id.');
  }

  record.jobs = record.jobs.filter((item) => item.job_id !== jobId);
  record.updated_at = new Date().toISOString();
  await writeCases(cases);
  return record;
}

async function readCases() {
  await ensureStore();
  try {
    const raw = await fs.readFile(CASES_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeCases(cases) {
  await ensureStore();
  const tempFile = `${CASES_FILE}.tmp`;
  await fs.writeFile(tempFile, `${JSON.stringify(cases, null, 2)}\n`, 'utf8');
  await fs.rename(tempFile, CASES_FILE);
}

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(CASES_FILE);
  } catch {
    await fs.writeFile(CASES_FILE, '[]\n', 'utf8');
  }
}
