// node tests/password-policy.mjs  (from backend/)
import assert from 'node:assert/strict';
import { mustChangePassword, validateNewPassword, validateOwnPassword } from '../utils/passwordPolicy.js';

process.env.REQUIRE_STRONG_PASSWORDS = 'true';
for (const p of ['student123', 'faculty123', 'hod123', 'principal123', 'vp123', 'executive123', 'academicadmin123', 'superadmin123', 'examcell123', ' HOD123 ', 'abc']) assert.equal(mustChangePassword(p), true, p);
for (const p of ['Reset#4821', 'student1234', 'myhod123']) assert.equal(mustChangePassword(p), false, p);

const refused = (check, newPassword) => { let error; check({ body: { newPassword } }, {}, (e) => (error = e)); return Boolean(error); };
assert.equal(refused(validateOwnPassword, 'faculty123'), true);   // keeping a default is not a change
assert.equal(refused(validateNewPassword, 'faculty123'), false);  // an admin may hand one out
assert.equal(refused(validateOwnPassword, 'Reset#4821'), false);
console.log('password policy OK');
