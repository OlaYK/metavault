import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFile } from '../src/services/analyzer.js';

test('analyzes text-like files and computes hashes', async () => {
  const result = await analyzeFile({
    filename: 'sample.txt',
    contentType: 'text/plain',
    buffer: Buffer.from('created=2026-05-12T10:00:00Z\nowner=security'),
    analystId: 'test-analyst',
    analystRole: 'analyst'
  });

  assert.equal(result.file.category, 'Structured/Text');
  assert.equal(result.hashes.sha256.length, 64);
  assert.ok(result.metadata.fields.some((field) => field.key === 'text_preview'));
  assert.equal(result.audit.analyst_id, 'test-analyst');
});
