import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DATA_DIR } from '../config.js';

const AUDIT_FILE = path.join(DATA_DIR, 'audit-log.json');

export async function addAuditEntry(entry) {
  await ensureAuditFile();
  const entries = await readEntries();
  const previousEntry = entries[0];
  const auditEntry = {
    id: cryptoRandomId(),
    schema_version: 2,
    previous_hash: previousEntry ? storedHash(previousEntry) : '',
    ...entry
  };
  auditEntry.entry_hash = hashEntry(auditEntry);
  entries.unshift(auditEntry);
  await fs.writeFile(AUDIT_FILE, `${JSON.stringify(entries.slice(0, 5000), null, 2)}\n`, 'utf8');
  return auditEntry;
}

export async function listAuditEntries(limit = 100) {
  await ensureAuditFile();
  const entries = await readEntries();
  return entries.slice(0, Math.max(1, Math.min(limit, 500)));
}

export async function verifyAuditChain() {
  await ensureAuditFile();
  const entries = await readEntries();
  const findings = [];
  let signedEntries = 0;

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!entry.entry_hash) {
      findings.push({
        index,
        id: entry.id || '',
        severity: 'info',
        message: 'Legacy audit entry has no hash-chain signature.'
      });
      continue;
    }

    signedEntries += 1;
    const expectedHash = hashEntry(entry);
    if (entry.entry_hash !== expectedHash) {
      findings.push({
        index,
        id: entry.id,
        severity: 'high',
        message: 'Audit entry hash does not match its contents.'
      });
    }

    const previous = entries[index + 1];
    const expectedPreviousHash = previous ? storedHash(previous) : '';
    if (entry.previous_hash !== expectedPreviousHash) {
      findings.push({
        index,
        id: entry.id,
        severity: 'high',
        message: 'Audit entry previous_hash does not match the next older entry.'
      });
    }
  }

  return {
    valid: !findings.some((finding) => finding.severity === 'high'),
    total_entries: entries.length,
    signed_entries: signedEntries,
    legacy_entries: entries.length - signedEntries,
    head_hash: entries[0] ? storedHash(entries[0]) : '',
    findings
  };
}

async function ensureAuditFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(AUDIT_FILE);
  } catch {
    await fs.writeFile(AUDIT_FILE, '[]\n', 'utf8');
  }
}

async function readEntries() {
  try {
    const raw = await fs.readFile(AUDIT_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function hashEntry(entry) {
  const { entry_hash: _entryHash, ...hashable } = entry;
  return createHash('sha256').update(stableStringify(hashable)).digest('hex');
}

function storedHash(entry) {
  return entry.entry_hash || legacyHash(entry);
}

function legacyHash(entry) {
  return `legacy:${createHash('sha256').update(stableStringify(entry)).digest('hex')}`;
}

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }

  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }

  return JSON.stringify(value);
}

function cryptoRandomId() {
  return `audit_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
