import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { TMP_DIR } from '../config.js';

const execFileAsync = promisify(execFile);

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
    if (!(await commandExists(name))) {
      return {
        name,
        available: false,
        fields: [],
        raw: {}
      };
    }

    if (name === 'exiftool') {
      const { stdout } = await execFileAsync(name, ['-j', '-n', tempPath], { timeout: 6000, maxBuffer: 2 * 1024 * 1024 });
      const parsed = JSON.parse(stdout)[0] || {};
      return {
        name,
        available: true,
        fields: objectToFields(parsed, 'ExifTool', 'External'),
        raw: parsed
      };
    }

    if (name === 'ffprobe') {
      const { stdout } = await execFileAsync(name, ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', tempPath], {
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
      const { stdout } = await execFileAsync(name, [tempPath], { timeout: 6000, maxBuffer: 1024 * 1024 });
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
    .filter((field) => /date|time|created|modified/i.test(field.key))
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
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => ({
      key: `external_${normalizeKey(key)}`,
      value: typeof value === 'string' ? value : JSON.stringify(value),
      standard,
      category,
      flag: flagExternalField(key, value)
    }));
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

async function commandExists(command) {
  try {
    if (process.platform === 'win32') {
      await execFileAsync('where.exe', [command], { timeout: 1000 });
      return true;
    }

    await execFileAsync('/bin/sh', ['-lc', `command -v ${shellQuote(command)}`], { timeout: 1000 });
    return true;
  } catch {
    return false;
  }
}

function normalizeKey(key) {
  return String(key).replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase();
}

function flagExternalField(key, value) {
  const text = `${key} ${value}`;
  if (/gps|latitude|longitude|location/i.test(text)) return 'pii';
  if (/[A-Za-z]:\\|\\\\|\/Users\/|\/home\//.test(text)) return 'internal-path';
  if (/macro|vba/i.test(text)) return 'macro';
  return '';
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function emptyExternalResult() {
  return {
    fields: [],
    raw_fields: {},
    timeline: []
  };
}
