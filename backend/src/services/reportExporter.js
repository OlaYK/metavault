import { createHash } from 'node:crypto';

export function exportResult(result, format) {
  if (format === 'stix') {
    return {
      body: Buffer.from(`${JSON.stringify(toStixBundle(result), null, 2)}\n`, 'utf8'),
      contentType: 'application/stix+json; charset=utf-8',
      filename: `${safeName(result.file.name)}-metadata.stix.json`
    };
  }

  if (format === 'splunk') {
    return {
      body: Buffer.from(`${JSON.stringify(toSplunkEvent(result), null, 2)}\n`, 'utf8'),
      contentType: 'application/json; charset=utf-8',
      filename: `${safeName(result.file.name)}-splunk-event.json`
    };
  }

  if (format === 'elastic') {
    return {
      body: Buffer.from(`${JSON.stringify({ index: { _index: 'metavault-metadata' } })}\n${JSON.stringify(toElasticDocument(result))}\n`, 'utf8'),
      contentType: 'application/x-ndjson; charset=utf-8',
      filename: `${safeName(result.file.name)}-elastic.ndjson`
    };
  }

  if (format === 'sentinel') {
    return {
      body: Buffer.from(toSentinelCsv(result), 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      filename: `${safeName(result.file.name)}-sentinel.csv`
    };
  }

  if (format === 'csv') {
    return {
      body: Buffer.from(toCsv(result), 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      filename: `${safeName(result.file.name)}-metadata.csv`
    };
  }

  if (format === 'pdf') {
    return {
      body: createPdf(result),
      contentType: 'application/pdf',
      filename: `${safeName(result.file.name)}-forensic-report.pdf`
    };
  }

  return {
    body: Buffer.from(`${JSON.stringify(result, null, 2)}\n`, 'utf8'),
    contentType: 'application/json; charset=utf-8',
    filename: `${safeName(result.file.name)}-metadata.json`
  };
}

function toStixBundle(result) {
  const now = new Date().toISOString();
  const fileObjectId = `file--${result.file.id}`;
  const noteId = `note--${deterministicUuid(result.hashes.sha256)}`;
  const observedDataId = `observed-data--${deterministicUuid(`${result.hashes.sha256}:observed`)}`;

  return {
    type: 'bundle',
    id: `bundle--${deterministicUuid(`${result.hashes.sha256}:bundle`)}`,
    objects: [
      {
        type: 'observed-data',
        spec_version: '2.1',
        id: observedDataId,
        created: now,
        modified: now,
        first_observed: result.audit.analysis_time,
        last_observed: result.audit.analysis_time,
        number_observed: 1,
        object_refs: [fileObjectId]
      },
      {
        type: 'file',
        spec_version: '2.1',
        id: fileObjectId,
        name: result.file.name,
        size: result.file.size,
        mime_type: result.file.mime_type,
        hashes: {
          MD5: result.hashes.md5,
          'SHA-1': result.hashes.sha1,
          'SHA-256': result.hashes.sha256,
          'SHA-512': result.hashes.sha512
        }
      },
      {
        type: 'note',
        spec_version: '2.1',
        id: noteId,
        created: now,
        modified: now,
        abstract: `MetaVault metadata risk: ${result.risk.level} (${result.risk.score}/100)`,
        content: [
          result.risk.summary,
          ...result.anomalies.map((item) => `${item.severity.toUpperCase()}: ${item.title} - ${item.description}`)
        ].join('\n'),
        object_refs: [observedDataId, fileObjectId]
      }
    ]
  };
}

function deterministicUuid(seed) {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function toCsv(result) {
  const rows = [
    ['file_name', result.file.name],
    ['detected_type', result.file.detected_type],
    ['file_size', result.file.display_size],
    ['risk_score', result.risk.score],
    ['risk_level', result.risk.level],
    ['sha256', result.hashes.sha256],
    [],
    ['field', 'value', 'standard', 'category', 'flag'],
    ...result.metadata.fields.map((field) => [field.key, field.value, field.standard, field.category, field.flag])
  ];

  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}

function toSplunkEvent(result) {
  return {
    time: Date.parse(result.audit.analysis_time) / 1000,
    sourcetype: 'metavault:metadata',
    source: 'metavault',
    event: toElasticDocument(result)
  };
}

function toElasticDocument(result) {
  return {
    '@timestamp': result.audit.analysis_time,
    event: {
      kind: 'event',
      category: ['file'],
      type: ['info'],
      dataset: 'metavault.metadata'
    },
    file: {
      name: result.file.name,
      size: result.file.size,
      extension: result.file.extension,
      mime_type: result.file.mime_type,
      hash: {
        md5: result.hashes.md5,
        sha1: result.hashes.sha1,
        sha256: result.hashes.sha256,
        sha512: result.hashes.sha512
      }
    },
    metavault: {
      job_id: result.file.id,
      category: result.file.category,
      detected_type: result.file.detected_type,
      risk_score: result.risk.score,
      risk_level: result.risk.level,
      anomaly_count: result.anomalies.length,
      anomalies: result.anomalies.map((item) => ({
        severity: item.severity,
        title: item.title,
        type: item.type,
        confidence: item.confidence
      }))
    },
    user: {
      name: result.audit.analyst_id,
      roles: [result.audit.analyst_role]
    }
  };
}

function toSentinelCsv(result) {
  const rows = [
    ['TimeGenerated', 'FileName', 'SHA256', 'FileType', 'RiskLevel', 'RiskScore', 'AnomalyCount', 'AnalystId'],
    [
      result.audit.analysis_time,
      result.file.name,
      result.hashes.sha256,
      result.file.detected_type,
      result.risk.level,
      result.risk.score,
      result.anomalies.length,
      result.audit.analyst_id
    ]
  ];

  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}

function csvCell(value) {
  const text = value === undefined || value === null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function createPdf(result) {
  const lines = [
    'MetaVault Forensic Metadata Report',
    `File: ${result.file.name}`,
    `Detected type: ${result.file.detected_type}`,
    `Size: ${result.file.display_size}`,
    `Risk: ${result.risk.level.toUpperCase()} (${result.risk.score}/100)`,
    `SHA-256: ${result.hashes.sha256}`,
    `Analyst: ${result.audit.analyst_id}`,
    `Analysis time: ${result.audit.analysis_time}`,
    '',
    'Anomalies:',
    ...(result.anomalies.length
      ? result.anomalies.map((item) => `${item.severity.toUpperCase()}: ${item.title}`)
      : ['No immediate metadata risk signals detected.']),
    '',
    'Metadata sample:',
    ...result.metadata.fields.slice(0, 28).map((field) => `${field.key}: ${field.value}`)
  ];

  const stream = lines
    .slice(0, 42)
    .map((line, index) => `BT /F1 9 Tf 40 ${770 - index * 16} Td (${escapePdf(line.slice(0, 115))}) Tj ET`)
    .join('\n');

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${object}\n`;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

function escapePdf(value) {
  return String(value)
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function safeName(name) {
  return String(name).replace(/[^a-z0-9._-]+/gi, '_').slice(0, 80) || 'metavault';
}
