export function scoreRisk({ detected, fields, raw, timeline }) {
  const anomalies = [];

  const add = (severity, title, description, affectedFields = [], type = 'metadata', confidence = 80) => {
    anomalies.push({
      severity,
      title,
      description,
      affected_fields: affectedFields,
      type,
      confidence
    });
  };

  const fieldText = fields.map((field) => `${field.key}=${field.value}`).join('\n');

  if (/gps_metadata_present=yes|gps_coordinate_candidates=/i.test(fieldText)) {
    add(
      'medium',
      'Location metadata present',
      'The file appears to contain GPS or location-related metadata. Treat this as sensitive before sharing externally.',
      ['gps_metadata_present', 'gps_coordinate_candidates'],
      'pii',
      86
    );
  }

  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(fieldText)) {
    add(
      'medium',
      'Email address exposed in metadata',
      'The metadata appears to contain an email address. This can expose employee identities, vendors, or internal routing details.',
      matchingFieldKeys(fields, /@/),
      'pii',
      84
    );
  }

  if (/\b(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)\d{1,3}\.\d{1,3}\b/.test(fieldText)) {
    add(
      'medium',
      'Private IP address exposed',
      'The metadata appears to contain RFC1918 private network addressing. This can reveal internal network structure.',
      matchingFieldKeys(fields, /\b(?:10\.|192\.168\.|172\.)/),
      'exposure',
      82
    );
  }

  if (hasMeaningfulField(fields, /author|creator|last_modified_by|lastmodifiedby|company|manager|owner/i)) {
    add(
      'low',
      'Identity metadata present',
      'Author, creator, company, owner, or modifier fields are present. These fields may be expected but should be reviewed before public release.',
      matchingFieldKeys(fields, /author|creator|last_modified_by|lastmodifiedby|company|manager|owner/i),
      'pii',
      72
    );
  }

  if (/serial|device.?id|camera.?id|lens.?id/i.test(fieldText)) {
    add(
      'medium',
      'Device identifier metadata present',
      'Serial numbers or device identifiers may be embedded in the file metadata and can link files back to specific hardware.',
      matchingFieldKeys(fields, /serial|device.?id|camera.?id|lens.?id/i),
      'device-fingerprint',
      80
    );
  }

  if (/tracked.?changes|revision|comment|template|last.?printed|total.?edit/i.test(fieldText)) {
    add(
      'medium',
      'Document collaboration traces present',
      'The file contains hints of comments, revisions, templates, edit time, print history, or tracked-change workflow metadata.',
      matchingFieldKeys(fields, /tracked.?changes|revision|comment|template|last.?printed|total.?edit/i),
      'provenance',
      76
    );
  }

  if (/encrypted.*(?:yes|true)|password|permissions/i.test(fieldText)) {
    add(
      'low',
      'Access-control metadata present',
      'The file metadata includes encryption, password, or permission-related fields. Review this when assessing document handling history.',
      matchingFieldKeys(fields, /encrypted|password|permissions/i),
      'access-control',
      70
    );
  }

  if (/internal_path_hints=.+|pdb_paths=.+/i.test(fieldText)) {
    add(
      'high',
      'Internal path disclosure',
      'The metadata contains workstation, server, or build-path hints that may expose internal infrastructure.',
      ['internal_path_hints', 'pdb_paths'],
      'exposure',
      90
    );
  }

  if (/contains_macros=yes/i.test(fieldText)) {
    add(
      'high',
      'Office macro project detected',
      'The document package contains a VBA project. Macro-enabled files need deeper security review before release or execution.',
      ['contains_macros'],
      'active-content',
      94
    );
  }

  if (/archive_executable_entries=.+/i.test(fieldText)) {
    add(
      'high',
      'Executable content inside archive',
      'The archive appears to contain executable or script content. This is relevant for malware triage and attachment review.',
      ['archive_executable_entries'],
      'active-content',
      88
    );
  }

  if (/archive_path_traversal_entries=.+/i.test(fieldText)) {
    add(
      'high',
      'Archive path traversal entry detected',
      'The archive contains entries with parent-directory, absolute-path, or drive-letter patterns. This can be dangerous when extracted unsafely.',
      ['archive_path_traversal_entries'],
      'archive',
      90
    );
  }

  if (/https?:\/\//i.test(fieldText)) {
    add(
      'low',
      'External URL metadata present',
      'The metadata contains external URLs or relationship targets. Review links for data leakage, tracking, or suspicious infrastructure.',
      matchingFieldKeys(fields, /https?:\/\//i),
      'network',
      72
    );
  }

  if (/Photoshop|GIMP|Adobe/i.test(raw.software_hints || '')) {
    add(
      'medium',
      'Post-processing software detected',
      'Creative or editing software appears in metadata. This may be expected, but it is important for provenance review.',
      ['software_hints'],
      'provenance',
      82
    );
  }

  if (detected.category === 'Executable') {
    add(
      'medium',
      'Executable file submitted',
      'Executable metadata can be useful for attribution, but the file should be handled in a controlled malware-analysis workflow.',
      ['detected_type'],
      'malware-triage',
      78
    );
  }

  const futureDates = collectDates(fields).filter((item) => item.date.getTime() > Date.now() + 24 * 60 * 60 * 1000);
  for (const item of futureDates.slice(0, 3)) {
    add(
      'high',
      'Future-dated timestamp',
      `The field ${item.key} resolves to a future timestamp (${item.original}), which may indicate tampering or clock skew.`,
      [item.key],
      'timestamp',
      88
    );
  }

  const dates = collectDates(fields);
  if (dates.length >= 2) {
    const min = Math.min(...dates.map((item) => item.date.getTime()));
    const max = Math.max(...dates.map((item) => item.date.getTime()));
    const days = Math.round((max - min) / (24 * 60 * 60 * 1000));
    if (days > 365) {
      add(
        'medium',
        'Wide timestamp spread',
        `Metadata timestamps span roughly ${days} days. This can be legitimate, but it deserves review in provenance-sensitive cases.`,
        dates.map((item) => item.key).slice(0, 8),
        'timestamp',
        76
      );
    }
  }

  if (raw.json_valid === 'no') {
    add(
      'low',
      'Structured file parse error',
      'The file extension or signature suggests structured data, but parsing failed. The file may be malformed or intentionally obfuscated.',
      ['json_parse_error'],
      'format',
      72
    );
  }

  const score = Math.min(100, anomalies.reduce((total, item) => total + severityWeight(item.severity), 0));
  const level = score >= 75 ? 'high' : score >= 40 ? 'medium' : 'low';

  return {
    score,
    level,
    summary: anomalies.length
      ? `${anomalies.length} metadata risk signal${anomalies.length === 1 ? '' : 's'} detected.`
      : 'No immediate metadata risk signals detected by the MVP heuristics.',
    anomalies,
    timeline
  };
}

function severityWeight(severity) {
  return {
    high: 32,
    medium: 18,
    low: 8
  }[severity] || 5;
}

function collectDates(fields) {
  return fields
    .filter((field) => /date|time|timestamp|created|modified/i.test(field.key))
    .map((field) => ({
      key: field.key,
      original: field.value,
      date: parseDate(field.value)
    }))
    .filter((item) => item.date && !Number.isNaN(item.date.getTime()));
}

function hasMeaningfulField(fields, pattern) {
  return fields.some((field) => pattern.test(field.key) && field.value && !/^\(?none\)?$|^unknown$|^no$/i.test(field.value));
}

function matchingFieldKeys(fields, pattern) {
  return fields
    .filter((field) => pattern.test(`${field.key} ${field.value}`))
    .map((field) => field.key)
    .slice(0, 10);
}

function parseDate(value) {
  const text = String(value);
  const pdf = text.match(/^D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/);
  if (pdf) {
    const [, year, month, day, hour = '00', minute = '00', second = '00'] = pdf;
    return new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
  }

  const exif = text.match(/\b(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})\b/);
  if (exif) {
    const [, year, month, day, hour, minute, second] = exif;
    return new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
  }

  const parsed = new Date(text);
  return parsed;
}
