import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentFile = fileURLToPath(import.meta.url);

export const SRC_DIR = path.dirname(currentFile);
export const BACKEND_DIR = path.resolve(SRC_DIR, '..');
export const PROJECT_DIR = path.resolve(BACKEND_DIR, '..');
export const FRONTEND_DIR = path.resolve(PROJECT_DIR, 'frontend');
export const DATA_DIR = process.env.METAVAULT_DATA_DIR
  ? path.resolve(process.env.METAVAULT_DATA_DIR)
  : path.resolve(BACKEND_DIR, 'data');
export const TMP_DIR = process.env.METAVAULT_TMP_DIR
  ? path.resolve(process.env.METAVAULT_TMP_DIR)
  : path.resolve(BACKEND_DIR, 'tmp');
export const JOBS_FILE = path.resolve(DATA_DIR, 'jobs.json');
export const CASES_FILE = path.resolve(DATA_DIR, 'cases.json');

export const PORT = Number(process.env.PORT || 3000);
export const HOST = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 500 * 1024 * 1024);
export const ANALYST_ID_HEADER = 'x-analyst-id';
export const ANALYST_ROLE_HEADER = 'x-analyst-role';
