// Run with: npm run test:student-field-policy
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getForbiddenFields } from './studentFieldPolicy';

test('STAFF with forbidden fields returns empty array', () => {
  assert.deepEqual(getForbiddenFields('STAFF', { registrationStatus: 'ACTIVE', advisorId: 1 }), []);
});

test('STAFF with empty body returns empty array', () => {
  assert.deepEqual(getForbiddenFields('STAFF', {}), []);
});

test('STUDENT with only allowed fields returns empty array', () => {
  const body = {
    titleEn: 'Mr', firstNameEn: 'John', lastNameEn: 'Doe',
    gender: 'MALE', dateOfBirth: '2000-01-01', nationality: 'Thai',
    email: 'john@example.com', phone: '0812345678',
    faculty: 'Engineering', program: 'CS', level: 'MASTER',
  };
  assert.deepEqual(getForbiddenFields('STUDENT', body), []);
});

test('STUDENT with registrationStatus returns that field', () => {
  assert.deepEqual(getForbiddenFields('STUDENT', { firstNameEn: 'John', registrationStatus: 'ACTIVE' }), ['registrationStatus']);
});

test('STUDENT with advisorId: null is rejected (null counts as sent)', () => {
  assert.deepEqual(getForbiddenFields('STUDENT', { advisorId: null }), ['advisorId']);
});

test('STUDENT with allowed fields mixed with registrationStatus and registrationStep returns both', () => {
  const result = getForbiddenFields('STUDENT', {
    firstNameEn: 'John',
    email: 'john@example.com',
    registrationStatus: 'ACTIVE',
    registrationStep: 2,
  });
  assert.deepEqual(result?.sort(), ['registrationStatus', 'registrationStep'].sort());
});

test('STUDENT with advisorId: undefined is not counted', () => {
  assert.deepEqual(getForbiddenFields('STUDENT', { firstNameEn: 'John', advisorId: undefined }), []);
});

test('STUDENT with unknown field is rejected', () => {
  assert.deepEqual(getForbiddenFields('STUDENT', { firstNameEn: 'John', unknownField: 'x' }), ['unknownField']);
});

test('ADVISOR returns null', () => {
  assert.equal(getForbiddenFields('ADVISOR', { firstNameEn: 'John' }), null);
});

test('ADVISOR with empty body returns null', () => {
  assert.equal(getForbiddenFields('ADVISOR', {}), null);
});

test('unknown role returns null', () => {
  assert.equal(getForbiddenFields('SUPERADMIN', { firstNameEn: 'John' }), null);
});

test('undefined role returns null', () => {
  assert.equal(getForbiddenFields(undefined, { firstNameEn: 'John' }), null);
});

test('null body does not throw and returns empty array for STUDENT', () => {
  assert.deepEqual(getForbiddenFields('STUDENT', null), []);
});

test('undefined body does not throw and returns empty array for STUDENT', () => {
  assert.deepEqual(getForbiddenFields('STUDENT', undefined), []);
});

test('null body returns empty array for STAFF', () => {
  assert.deepEqual(getForbiddenFields('STAFF', null), []);
});
