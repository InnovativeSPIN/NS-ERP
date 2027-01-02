import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/api_hash.dart';

void main() {
  // the same two codes are printed by backend/tests/api-hash.mjs
  test('the phone makes the codes the server reads', () {
    expect(hashApi('/api/v1/auth/login'), '/api/h/a/IIs3w34--P0qe16Zr3VBlGg9pRviRQ');
    expect(hashApi('/api/v1/students?search=a%20b&x=1'), '/api/h/GvHHx2fPWfML6_VYyyG0GmXbAL0d-7YDm4UHXFp5cowxKkfbZA');
  });
}
