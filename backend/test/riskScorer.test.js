import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRisk } from '../src/services/riskScorer.js';

test('flags GPS and internal path metadata', () => {
  const scored = scoreRisk({
    detected: { category: 'Image' },
    fields: [
      { key: 'gps_metadata_present', value: 'yes' },
      { key: 'internal_path_hints', value: 'C:\\Users\\builder\\secret.pdb' }
    ],
    raw: {
      gps_metadata_present: 'yes',
      internal_path_hints: 'C:\\Users\\builder\\secret.pdb'
    },
    timeline: []
  });

  assert.equal(scored.level, 'medium');
  assert.ok(scored.score >= 40);
  assert.ok(scored.anomalies.some((item) => item.title === 'Location metadata present'));
  assert.ok(scored.anomalies.some((item) => item.title === 'Internal path disclosure'));
});
