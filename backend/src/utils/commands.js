import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CACHE = new Map();

const KNOWN_ROOTS = {
  exiftool: [
    ['LOCALAPPDATA', 'Programs', 'ExifTool'],
    ['ProgramFiles', 'ExifTool'],
    ['ProgramFiles(x86)', 'ExifTool']
  ],
  ffprobe: [
    ['LOCALAPPDATA', 'Microsoft', 'WinGet', 'Packages'],
    ['ProgramFiles', 'ffmpeg'],
    ['ProgramFiles', 'Gyan']
  ],
  pdfinfo: [
    ['LOCALAPPDATA', 'Microsoft', 'WinGet', 'Packages'],
    ['ProgramFiles', 'poppler'],
    ['ProgramFiles', 'Poppler']
  ]
};

export async function resolveCommand(command) {
  const normalized = command.toLowerCase();
  if (CACHE.has(normalized)) {
    return CACHE.get(normalized);
  }

  const fromPath = await resolveFromPath(command);
  if (fromPath) {
    CACHE.set(normalized, fromPath);
    return fromPath;
  }

  const fromKnownRoots = await resolveFromKnownRoots(command);
  CACHE.set(normalized, fromKnownRoots);
  return fromKnownRoots;
}

async function resolveFromPath(command) {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('where.exe', [command], { timeout: 1200 });
      return stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
    }

    const { stdout } = await execFileAsync('/bin/sh', ['-lc', `command -v ${shellQuote(command)}`], { timeout: 1200 });
    return stdout.trim();
  } catch {
    return '';
  }
}

async function resolveFromKnownRoots(command) {
  const executable = process.platform === 'win32' ? `${command}.exe` : command;
  const roots = (KNOWN_ROOTS[command.toLowerCase()] || [])
    .map((parts) => {
      const [envKey, ...segments] = parts;
      return process.env[envKey] ? path.join(process.env[envKey], ...segments) : '';
    })
    .filter(Boolean);

  for (const root of roots) {
    const found = await findFile(root, executable, 6);
    if (found) {
      return found;
    }
  }

  return '';
}

async function findFile(root, filename, depth) {
  if (depth < 0) {
    return '';
  }

  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return '';
  }

  for (const entry of entries) {
    const fullPath = path.join(root, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === filename.toLowerCase()) {
      return fullPath;
    }
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const found = await findFile(path.join(root, entry.name), filename, depth - 1);
    if (found) {
      return found;
    }
  }

  return '';
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}
