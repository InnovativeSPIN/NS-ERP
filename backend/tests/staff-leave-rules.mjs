import assert from 'node:assert';
import { summarise, clLeft } from '../utils/staffLeaveRules.js';

const cl = (from, half) => ({ kind: 'cl', from, to: from, half });
assert.equal(clLeft([], '2026-12'), 1);
assert.equal(clLeft([cl('2026-12-07')], '2026-12'), 0);
assert.equal(clLeft([cl('2026-12-07', 'morning')], '2026-12'), 0.5);
assert.equal(clLeft([cl('2026-12-07')], '2027-01'), 1);
assert.equal(clLeft([cl('2026-12-07')], '2026-12', [{ field: 'cl', month: '2026-12', days: '1.0' }]), 1);
const adj = [{ field: 'overall_cl', month: '2026-12', days: '3' }, { field: 'lop', month: '2027-01', days: '-1' }];
const s = summarise([cl('2027-01-04'), cl('2027-01-05')], '2027-01-10', adj);
assert.deepEqual([s.clThisMonth, s.overallCl, s.lopThisMonth, s.lopYear], [0, 4, 0, 0]);
assert.equal(summarise([cl('2027-01-04'), cl('2027-01-05')], '2027-01-10').lopYear, 1);
console.log('leave rules OK');
