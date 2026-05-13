import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DATA_DIR, JOBS_FILE } from '../config.js';

export async function createJob(result) {
  const now = new Date().toISOString();
  const job = {
    job_id: result.file.id || randomUUID(),
    status: 'complete',
    created_at: now,
    completed_at: now,
    result
  };

  const jobs = await readJobs();
  jobs.unshift(job);
  await writeJobs(dedupeJobs(jobs).slice(0, 2000));
  return job;
}

export async function getJob(jobId) {
  const jobs = await readJobs();
  return jobs.find((job) => job.job_id === jobId);
}

export async function listJobs() {
  const jobs = await readJobs();
  return jobs.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function deleteJob(jobId) {
  const jobs = await readJobs();
  const job = jobs.find((item) => item.job_id === jobId);
  if (!job) {
    return undefined;
  }

  await writeJobs(jobs.filter((item) => item.job_id !== jobId));
  return job;
}

async function readJobs() {
  await ensureStore();
  try {
    const raw = await fs.readFile(JOBS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeJobs(jobs) {
  await ensureStore();
  const tempFile = `${JOBS_FILE}.tmp`;
  await fs.writeFile(tempFile, `${JSON.stringify(jobs, null, 2)}\n`, 'utf8');
  await fs.rename(tempFile, JOBS_FILE);
}

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(JOBS_FILE);
  } catch {
    await fs.writeFile(JOBS_FILE, '[]\n', 'utf8');
  }
}

function dedupeJobs(jobs) {
  const seen = new Set();
  return jobs.filter((job) => {
    if (seen.has(job.job_id)) {
      return false;
    }
    seen.add(job.job_id);
    return true;
  });
}
