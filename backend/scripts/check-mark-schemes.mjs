// node scripts/check-mark-schemes.mjs
import assert from 'node:assert/strict';
import { compute, sheetOf, sheetsOf, schemeKey, hoursFor } from '../utils/markSchemes.js';

const run = (key, n, parts, attended, conducted) => compute(sheetOf(key, n), parts, attended, conducted);

assert.equal(run('2021-theory', 1, { exam: 80, assignment: 90 }).total, 84); // 48 + 36
assert.equal(run('2021-theory', 2, { exam: 70, assignment: 85 }).total, 76); // 42 + 34
assert.equal(run('2021-theorylab', 1, { exam: 80, assignment: 90 }).total, 85);
assert.equal(run('2021-theorylab', 2, { exam: 70, modelLab: 88 }).total, 79);
assert.equal(run('2021-lab', 1, { experiments: 88, modelLab: 80 }).total, 86); // 66 + 20
assert.equal(run('2021-project', 1, { review1: 80, review2: 90, review3: 85 }).total, 85);

const t25 = run('2025-theory', 1, { exam: 72, assignment: 90 }, 92, 100);
assert.deepEqual([t25.converted.exam, t25.converted.assignment, t25.attendanceMark, t25.total], [72, 90.1, 4.6, null]);
assert.equal(t25.complete, true);
assert.equal(run('2025-theory', 1, { exam: 72, assignment: 90 }, 0, 0).complete, false); // no attendance yet
assert.equal(run('2025-theorylab', 3, { experiments: 88, modelLab: 80 }).total, 86);
assert.equal(run('2021-theory', 1, { exam: 80, assignment: '' }).total, null);
assert.throws(() => run('2021-theory', 1, { exam: 101 }));

assert.deepEqual(hoursFor('2025-theory', 84, 105), { attended: 36, total: 45, percentage: 80 });
assert.deepEqual(hoursFor('2025-theory', 27, 30), { attended: 40.5, total: 45, percentage: 90 });
assert.deepEqual(hoursFor('2021-theory', 84, 105), { attended: 84, total: 105, percentage: 80 });

assert.equal(schemeKey(null, 'Practical'), '2021-lab');
assert.equal(schemeKey('2025', 'Theory+Practical'), '2025-theorylab');
assert.equal(sheetsOf('2025-theorylab').length, 3);
console.log('mark scheme rules OK');
