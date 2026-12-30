import test from 'node:test';
import assert from 'node:assert/strict';
import { isOfficerApplicationIntent, postLoginDestination } from '../officerOnboarding';

test('officer portal sends a resident applicant directly to the application form', () => {
  assert.equal(postLoginDestination('resident', 'officer', false), '/apply-officer');
  assert.equal(postLoginDestination('resident', 'officer', true), '/apply-officer');
  assert.equal(postLoginDestination('resident', 'resident', true), '/apply-officer');
});

test('normal role destinations remain unchanged and admin portal rejects non-admins', () => {
  assert.equal(postLoginDestination('resident', 'resident', false), '/overview');
  assert.equal(postLoginDestination('officer', 'officer', false), '/overview');
  assert.equal(postLoginDestination('admin', 'admin', false), '/admin');
  assert.equal(postLoginDestination('admin', 'officer', true), '/admin');
  assert.equal(postLoginDestination('resident', 'admin', false), null);
  assert.equal(postLoginDestination('officer', 'admin', true), null);
});

test('only the known internal officer application destination is accepted', () => {
  assert.equal(isOfficerApplicationIntent('/apply-officer'), true);
  for (const path of [null, '/admin', '//other.invalid', '/\\other.invalid', 'javascript:alert(1)']) {
    assert.equal(isOfficerApplicationIntent(path), false);
  }
});
