import assert from 'assert';
import { splitBatches } from '../utils/batchSplit.js';

const students = [1, 2, 3, 5, 6, 301].map((n, i) => ({ id: i + 1, rollNumber: `921025205${String(n).padStart(3, '0')}`, studentId: '' }));
const ok = splitBatches('1-3', '5 to 6, 301', students);
assert.strictEqual(ok.error, null);
assert.deepStrictEqual([ok.a, ok.b], [[1, 2, 3], [4, 5, 6]]);
assert.strictEqual(splitBatches('921025205001-921025205003', '5,6,921025205301', students).error, null);
assert.match(splitBatches('1-3', '3-301', students).error, /In both batches/);
assert.match(splitBatches('1-2', '5-301', students).error, /In neither batch: 921025205003/);
assert.match(splitBatches('1-3,99', '5-301', students).error, /No such roll number/);
assert.match(splitBatches('1-301', '', students).error, /both batches/);
console.log('batch split OK');
