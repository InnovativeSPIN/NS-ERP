import assert from 'assert';
import { festivalOn } from '../utils/festivals.js';

for (const [day, key] of Object.entries({
  '2026-12-25': 'xmas', '2026-12-31': 'newyear', '2027-01-02': 'newyear', '2027-01-06': null, '2027-01-15': 'pongal', '2027-01-26': 'republic',
  '2027-08-15': 'independence', '2027-10-28': 'deepavali', '2028-10-17': 'deepavali', '2029-10-28': null, '2027-07-01': null,
})) {
  const f = festivalOn(day);
  assert.equal(f?.key ?? null, key, day);
  if (f) assert(f.outfit && f.greeting && f.fall.length && f.lines.length && !f.days && !f.on);
}
console.log('festivals ok');
