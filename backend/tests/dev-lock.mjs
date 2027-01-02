import assert from 'assert';
import { lockedOut, lockNotice, UNTIL } from '../utils/devLock.js';
const now = new Date(UNTIL.getTime() - 1000);
assert(lockedOut({ studentId: '921025104006' }, now) && lockedOut({ faculty_id: 1, email: 'x@nscet.org', role_id: 5 }, now));
assert(lockedOut({ faculty_id: 2, email: 'hodece@nscet.org', role_id: 7 }, now));
for (const p of [{ studentId: '921025104005' }, { faculty_id: 3, email: 'HODCSE@nscet.org', role_id: 7 }, { faculty_id: 4, email: 'hodit@nscet.org', role_id: 7 },
  { faculty_id: 5, email: 'p@nscet.org', role_id: 4 }, { id: 1, email: 'superadmin@nscet.org' }]) assert.equal(lockedOut(p, now), null);
assert.equal(lockNotice(UNTIL), null);
assert.equal(lockedOut({ studentId: '921025104006' }, UNTIL), null);
console.log('dev lock OK');
