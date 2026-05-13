import test from 'node:test';
import assert from 'node:assert/strict';
import { exportResult } from '../src/services/reportExporter.js';

test('exports STIX bundle with file hashes', () => {
  const exported = exportResult(fakeResult(), 'stix');
  const bundle = JSON.parse(exported.body.toString('utf8'));

  assert.equal(exported.contentType, 'application/stix+json; charset=utf-8');
  assert.equal(bundle.type, 'bundle');
  assert.ok(bundle.objects.some((object) => object.type === 'file' && object.hashes['SHA-256'] === 'b'.repeat(64)));
});

function fakeResult() {
  return {
    file: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'sample.txt',
      size: 12,
      mime_type: 'text/plain',
      display_size: '12 B',
      detected_type: 'Plain text'
    },
    hashes: {
      md5: 'a'.repeat(32),
      sha1: 'a'.repeat(40),
      sha256: 'b'.repeat(64),
      sha512: 'c'.repeat(128)
    },
    risk: {
      level: 'low',
      score: 0,
      summary: 'No risk.'
    },
    anomalies: [],
    metadata: {
      fields: []
    },
    audit: {
      analyst_id: 'test',
      analysis_time: '2026-05-12T00:00:00.000Z'
    }
  };
}
