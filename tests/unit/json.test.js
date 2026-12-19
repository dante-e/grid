import { expect, it } from 'vitest';
import { parseJSON, stringifyJSON } from '../../src/json.js';
import { JSONGrid } from '../../src/JSONGrid.js';
import { computePathChanges } from '../../src/diff.js';
import { inferSchema } from '../../src/schema.js';

it('preserves integer tokens, string IDs and adjacent values across edits', () => {
  const source = '[9007199254740993,-9007199254740995,"9007199254740993",42]';
  const values = parseJSON(source);
  expect(stringifyJSON(structuredClone(values))).toBe(source);
  expect(inferSchema(values[0]).type).toBe('integer');
  const next = JSONGrid.parseTypedValue('9007199254740992', 'number');
  expect(stringifyJSON(next)).toBe('9007199254740992');
  expect(computePathChanges(values[0], next).modified.size).toBe(1);
});
