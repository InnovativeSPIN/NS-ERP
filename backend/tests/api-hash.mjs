import assert from 'assert';
import { hashApi, readApi } from '../utils/apiHash.js';
for (const u of ['/api/v1/students?search=a%20b&x=1', '/api/v1/auth/login', '/api/v1/timetable-master/12/slots']) {
  assert.equal(readApi(hashApi(u)), u);
  assert(!hashApi(u).includes('v1'));
}
assert.equal(readApi('/api/v1/students'), null);
assert.equal(readApi(`${hashApi('/api/v1/students')}x`), null);
assert.equal(readApi(hashApi('/api/v1/auth/login').replace('/h/a/', '/h/')), null); // not around the sign-in limit
assert.equal(readApi(hashApi('/uploads/x')), null);
console.log('api hash OK', hashApi('/api/v1/auth/login'), hashApi('/api/v1/students?search=a%20b&x=1'));
