import { createHash, randomUUID } from 'node:crypto';
import { detectFileType, formatBytes } from '../utils/fileTypes.js';
import { extractExternalMetadata } from './externalExtractors.js';
import { extractMetadata } from './metadataExtractor.js';
import { scoreRisk } from './riskScorer.js';

export async function analyzeFile({ filename, contentType, buffer, analystId, analystRole = 'analyst' }) {
  const now = new Date().toISOString();
  const fileId = randomUUID();
  const detected = detectFileType(filename, buffer, contentType);
  const hashes = computeHashes(buffer);
  const metadata = extractMetadata({
    filename,
    buffer,
    contentType,
    detected,
    analysisTime: now
  });
  const external = await extractExternalMetadata({
    filename,
    buffer,
    detected
  });
  const mergedMetadata = mergeMetadata(metadata, external);
  const risk = scoreRisk({
    detected,
    fields: mergedMetadata.fields,
    raw: mergedMetadata.raw_fields,
    timeline: mergedMetadata.timeline
  });

  return {
    file: {
      id: fileId,
      name: filename,
      size: buffer.length,
      display_size: formatBytes(buffer.length),
      extension: detected.extension,
      mime_type: detected.mime,
      category: detected.category,
      detected_type: detected.label,
      signature: detected.signature
    },
    hashes,
    metadata: mergedMetadata,
    risk: {
      score: risk.score,
      level: risk.level,
      summary: risk.summary
    },
    anomalies: risk.anomalies,
    timeline: mergedMetadata.timeline,
    audit: {
      analyst_id: analystId || 'local-analyst',
      analyst_role: analystRole,
      analysis_time: now,
      retained_file_content: false,
      processing_model: 'in-memory-ephemeral'
    }
  };
}

function mergeMetadata(primary, external) {
  return {
    fields: [...primary.fields, ...external.fields],
    raw_fields: {
      ...primary.raw_fields,
      external: external.raw_fields
    },
    timeline: [...primary.timeline, ...external.timeline].sort((a, b) => String(a.time).localeCompare(String(b.time)))
  };
}

function computeHashes(buffer) {
  return {
    md5: createHash('md5').update(buffer).digest('hex'),
    sha1: createHash('sha1').update(buffer).digest('hex'),
    sha256: createHash('sha256').update(buffer).digest('hex'),
    sha512: createHash('sha512').update(buffer).digest('hex')
  };
}
