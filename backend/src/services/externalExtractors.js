import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { TMP_DIR } from '../config.js';
import { resolveCommand } from '../utils/commands.js';

const execFileAsync = promisify(execFile);
const TOOL_LOCAL_KEYS = new Set([
  'sourcefile',
  'directory',
  'filename',
  'filesize',
  'filemodifydate',
  'fileaccessdate',
  'filecreatedate',
  'filepermissions'
]);

export async function extractExternalMetadata({ filename, buffer, detected }) {
  const extractors = chooseExtractors(detected);
  if (!extractors.length) {
    return emptyExternalResult();
  }

  await fs.mkdir(TMP_DIR, { recursive: true });
  const safeExtension = detected.extension ? `.${detected.extension.replace(/[^a-z0-9]/gi, '')}` : '';
  const tempPath = path.join(TMP_DIR, `${randomUUID()}${safeExtension}`);

  try {
    await fs.writeFile(tempPath, buffer);
    const results = await Promise.all(extractors.map((extractor) => runExtractor(extractor, tempPath)));
    return mergeExternalResults(filename, results.filter(Boolean));
  } finally {
    await fs.rm(tempPath, { force: true }).catch(() => {});
  }
}

function chooseExtractors(detected) {
  const extractors = ['exiftool'];

  if (['Audio', 'Video'].includes(detected.category)) {
    extractors.push('ffprobe');
  }

  if (detected.kind === 'pdf') {
    extractors.push('pdfinfo');
  }

  return extractors;
}

async function runExtractor(name, tempPath) {
  try {
    const commandPath = await resolveCommand(name);
    if (!commandPath) {
      return {
        name,
        available: false,
        fields: [],
        raw: {}
      };
    }

    if (name === 'exiftool') {
      const { stdout } = await execFileAsync(commandPath, ['-j', '-n', tempPath], { timeout: 6000, maxBuffer: 2 * 1024 * 1024 });
      const parsed = sanitizeExternalRaw(JSON.parse(stdout)[0] || {});
      return {
        name,
        available: true,
        fields: objectToFields(parsed, 'ExifTool', 'External'),
        raw: parsed
      };
    }

    if (name === 'ffprobe') {
      const { stdout } = await execFileAsync(commandPath, ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', tempPath], {
        timeout: 6000,
        maxBuffer: 2 * 1024 * 1024
      });
      const parsed = JSON.parse(stdout || '{}');
      const flattened = flattenObject(parsed, 'ffprobe');
      return {
        name,
        available: true,
        fields: objectToFields(flattened, 'ffprobe', 'External'),
        raw: flattened
      };
    }

    if (name === 'pdfinfo') {
      const { stdout } = await execFileAsync(commandPath, [tempPath], { timeout: 6000, maxBuffer: 1024 * 1024 });
      const parsed = parseKeyValueOutput(stdout);
      return {
        name,
        available: true,
        fields: objectToFields(parsed, 'pdfinfo', 'External'),
        raw: parsed
      };
    }
  } catch (error) {
    return {
      name,
      available: true,
      fields: [{
        key: `external_${name}_error`,
        value: error.message,
        standard: name,
        category: 'External',
        flag: 'extractor-error'
      }],
      raw: {
        error: error.message
      }
    };
  }

  return undefined;
}

function mergeExternalResults(filename, results) {
  const fields = [];
  const raw_fields = {};
  const timeline = [];

  for (const result of results) {
    fields.push({
      key: `external_${result.name}_available`,
      value: result.available ? 'yes' : 'no',
      standard: 'MetaVault',
      category: 'External',
      flag: result.available ? '' : 'tool-missing'
    });

    fields.push(...result.fields.slice(0, 140));
    raw_fields[result.name] = result.raw;
  }

  fields
    .filter((field) => /date|time|created|modified/i.test(field.key) && looksLikeTimestamp(field.value))
    .slice(0, 20)
    .forEach((field) => {
      timeline.push({
        type: 'external_timestamp',
        time: field.value,
        title: `${field.standard} ${field.key}`,
        description: `${filename}: ${field.value}`
      });
    });

  return {
    fields,
    raw_fields,
    timeline
  };
}

function objectToFields(object, standard, category) {
  return Object.entries(object)
    .filter(([key, value]) => !TOOL_LOCAL_KEYS.has(normalizeKey(key)) && value !== undefined && value !== null && value !== '')
    .map(([key, value]) => ({
      key: `external_${normalizeKey(key)}`,
      value: typeof value === 'string' ? value : JSON.stringify(value),
      standard,
      category,
      flag: flagExternalField(key, value)
    }));
}

function sanitizeExternalRaw(object) {
  return Object.fromEntries(Object.entries(object).filter(([key]) => !TOOL_LOCAL_KEYS.has(normalizeKey(key))));
}

function looksLikeTimestamp(value) {
  const text = String(value);
  return /\b\d{4}[:/-]\d{1,2}[:/-]\d{1,2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?/i.test(text)
    || /\bD:\d{8,14}/i.test(text)
    || /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}/i.test(text);
}

function flattenObject(value, prefix = '') {
  if (Array.isArray(value)) {
    return Object.fromEntries(value.slice(0, 8).flatMap((item, index) => Object.entries(flattenObject(item, `${prefix}_${index}`))));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).flatMap(([key, nested]) => Object.entries(flattenObject(nested, prefix ? `${prefix}_${key}` : key))));
  }

  return {
    [prefix]: value
  };
}

function parseKeyValueOutput(stdout) {
  const parsed = {};
  for (const line of stdout.split(/\r?\n/)) {
    const match = line.match(/^([^:]+):\s*(.*)$/);
    if (match) {
      parsed[match[1].trim()] = match[2].trim();
    }
  }
  return parsed;
}

function normalizeKey(key) {
  return String(key).replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase();
}

function flagExternalField(key, value) {
  const text = `${key} ${value}`;
  if (/gps|latitude|longitude|location/i.test(text)) return 'pii';
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text)) return 'pii';
  if (/author|creator|owner|company|last.?modified.?by/i.test(text)) return 'identity';
  if (/[A-Za-z]:\\|\\\\|\/Users\/|\/home\//.test(text)) return 'internal-path';
  if (/\b(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)\d{1,3}\.\d{1,3}\b/.test(text)) return 'internal-network';
  if (/serial|device.?id|camera.?id|lens.?id/i.test(text)) return 'device-fingerprint';
  if (/tracked.?changes|revision|comment|template|last.?printed|total.?edit/i.test(text)) return 'collaboration';
  if (/macro|vba/i.test(text)) return 'macro';
  if (/encrypted|password|permission/i.test(text)) return 'access-control';
  return '';
}

function emptyExternalResult() {
  return {
    fields: [],
    raw_fields: {},
    timeline: []
  };
}
