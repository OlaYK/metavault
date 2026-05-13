export function compareResults(left, right) {
  const leftFields = toMap(left.metadata.fields);
  const rightFields = toMap(right.metadata.fields);
  const allKeys = [...new Set([...leftFields.keys(), ...rightFields.keys()])].sort();
  const changes = [];

  for (const key of allKeys) {
    const leftValue = leftFields.get(key);
    const rightValue = rightFields.get(key);

    if (leftValue === undefined) {
      changes.push({ key, type: 'added', left: '', right: rightValue });
    } else if (rightValue === undefined) {
      changes.push({ key, type: 'removed', left: leftValue, right: '' });
    } else if (leftValue !== rightValue) {
      changes.push({ key, type: 'changed', left: leftValue, right: rightValue });
    }
  }

  return {
    left: {
      file_name: left.file.name,
      sha256: left.hashes.sha256,
      risk_score: left.risk.score
    },
    right: {
      file_name: right.file.name,
      sha256: right.hashes.sha256,
      risk_score: right.risk.score
    },
    summary: {
      total_changes: changes.length,
      added: changes.filter((change) => change.type === 'added').length,
      removed: changes.filter((change) => change.type === 'removed').length,
      changed: changes.filter((change) => change.type === 'changed').length
    },
    changes
  };
}

function toMap(fields) {
  return new Map(fields.map((field) => [field.key, field.value]));
}
