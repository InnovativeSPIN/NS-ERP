import assert from 'node:assert';
import { summarise, clLeft, splitCl, passedSlots } from '../utils/staffLeaveRules.js';

// one hour permission: a time that is over today cannot be asked for
assert.deepEqual(passedSlots('2026-12-21', '2026-12-21', '12:20'), ['morning']);
assert.deepEqual(passedSlots('2026-12-21', '2026-12-21', '09:00'), []);
assert.deepEqual(passedSlots('2026-12-21', '2026-12-21', '17:00'), ['morning', 'evening']);
assert.deepEqual(passedSlots('2026-12-22', '2026-12-21', '17:00'), []);

const cl = (from, half) => ({ kind: 'cl', from, to: from, half });
assert.equal(clLeft([], '2026-12'), 1);
assert.equal(clLeft([cl('2026-12-07')], '2026-12'), 0);
assert.equal(clLeft([cl('2026-12-07', 'morning')], '2026-12'), 0.5);
assert.equal(clLeft([cl('2026-12-07')], '2027-01'), 1);
assert.equal(clLeft([cl('2026-12-07')], '2026-12', [{ field: 'cl', month: '2026-12', days: '1.0' }]), 1);
const adj = [{ field: 'overall_cl', month: '2026-12', days: '3' }, { field: 'lop', month: '2027-01', days: '-1' }];
const s = summarise([cl('2027-01-04'), cl('2027-01-05')], '2027-01-10', adj);
// one of the two days was CL (the other is covered by the -1 on loss of pay); the credit is 2026's, not 2027's
assert.deepEqual([s.clThisMonth, s.overallCl, s.lopThisMonth, s.lopYear], [0, 11, 0, 0]);
// an unused month is not carried over, and a new year starts at twelve
assert.equal(summarise([], '2027-03-01').clThisMonth, 1);
assert.equal(summarise([], '2027-03-01').overallCl, 12);
assert.equal(summarise([cl('2027-01-04'), cl('2027-01-05')], '2027-01-10').lopYear, 1);
// CL first, then loss of pay
let cut = splitCl(['2026-12-22', '2026-12-23'], undefined, { '2026-12': 1 });
assert.deepEqual([cut.cl, cut.lop], [{ days: 1, dates: ['2026-12-22'] }, { days: 1, dates: ['2026-12-23'] }]);
cut = splitCl(['2026-12-31', '2027-01-01', '2027-01-02'], undefined, { '2026-12': 0, '2027-01': 1 });
assert.deepEqual([cut.cl.dates, cut.lop.dates], [['2027-01-01'], ['2026-12-31', '2027-01-02']]);
cut = splitCl(['2026-12-22'], 'morning', { '2026-12': 0.5 });
assert.deepEqual([cut.cl.days, cut.lop.days], [0.5, 0]);
console.log('leave rules OK');
