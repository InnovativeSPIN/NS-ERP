import assert from 'assert';
import { isWholeDay, dayPeriods } from '../utils/wholeDay.js';
assert(isWholeDay(8) && isWholeDay('8') && !isWholeDay(6) && !isWholeDay(null));
const m = dayPeriods([{ periodSlotId: 1, subjectId: 'a' }, { periodSlotId: 1, subjectId: 'b' }, { periodSlotId: 2, subjectId: 'c' }, { periodSlotId: 3 }], new Set([3]));
assert.deepEqual([...m.keys()].sort(), [1, 2]);
assert.equal(m.get(1).subjectId, 'a');
console.log('whole day OK');
