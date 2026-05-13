import test from 'node:test';
import assert from 'node:assert/strict';
import { compareResults } from '../src/services/diffService.js';

test('compares metadata field maps', () => {
  const diff = compareResults(fakeResult('left.txt', [{ key: 'author', value: 'Ada' }]), fakeResult('right.txt', [
    { key: 'author', value: 'Grace' },
    { key: 'software', value: 'MetaVault' }
  ]));

  assert.equal(diff.summary.total_changes, 2);
  assert.equal(diff.summary.added, 1);
  assert.equal(diff.summary.changed, 1);
});

function fakeResult(name, fields) {
  return {
    file: { name },
    hashes: { sha256: `${name}-hash` },
    risk: { score: 0 },
    metadata: { fields }
  };
}
