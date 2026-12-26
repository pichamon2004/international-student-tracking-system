// Run with: npm run test:validators
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateName, validatePhone, validateEmail, validateStudentId,
  validatePassportNo, validateDocId, validateAnyDate, validatePastDate,
  validateExpiryAfterIssue,
} from './validators';

/* ── validateName ─────────────────────────────────────────────── */

test('validateName: empty passes', () => {
  assert.equal(validateName(''), null);
  assert.equal(validateName(null), null);
  assert.equal(validateName(undefined), null);
});

test('validateName: ASCII name passes', () => {
  assert.equal(validateName('John'), null);
  assert.equal(validateName('Mary Jane'), null);
});

test('validateName: "Seresangtakul, Ph.D." passes (comma allowed)', () => {
  assert.equal(validateName('Seresangtakul, Ph.D.'), null);
});

test('validateName: Thai unicode "อินดี้" passes', () => {
  assert.equal(validateName('อินดี้'), null);
});

test('validateName: name with hyphen passes', () => {
  assert.equal(validateName('Smith-Jones'), null);
});

test('validateName: name with number fails', () => {
  assert.notEqual(validateName('John2'), null);
});

test('validateName: name with @ fails', () => {
  assert.notEqual(validateName('John@Doe'), null);
});

test('validateName: object rejected with message', () => {
  const err = validateName({});
  assert.ok(err !== null, 'expected error');
  assert.match(err!, /text value/i);
});

test('validateName: array rejected', () => {
  assert.notEqual(validateName([]), null);
});

/* ── validateEmail ────────────────────────────────────────────── */

test('validateEmail: valid email passes', () => {
  assert.equal(validateEmail('user@example.com'), null);
});

test('validateEmail: empty passes', () => {
  assert.equal(validateEmail(''), null);
});

test('validateEmail: no @ fails', () => {
  assert.notEqual(validateEmail('notanemail'), null);
});

test('validateEmail: object rejected', () => {
  assert.notEqual(validateEmail({}), null);
});

/* ── validatePhone ────────────────────────────────────────────── */

test('validatePhone: valid phone passes', () => {
  assert.equal(validatePhone('0812345678'), null);
  assert.equal(validatePhone('+66812345678'), null);
});

test('validatePhone: empty passes', () => {
  assert.equal(validatePhone(''), null);
});

test('validatePhone: too short fails', () => {
  assert.notEqual(validatePhone('12345'), null);
});

test('validatePhone: object rejected', () => {
  assert.notEqual(validatePhone({}), null);
});

/* ── validateStudentId ────────────────────────────────────────── */

test('validateStudentId: valid format passes', () => {
  assert.equal(validateStudentId('663380395-4'), null);
});

test('validateStudentId: empty passes', () => {
  assert.equal(validateStudentId(''), null);
});

test('validateStudentId: missing dash fails', () => {
  assert.notEqual(validateStudentId('6633803954'), null);
});

test('validateStudentId: object rejected', () => {
  assert.notEqual(validateStudentId({}), null);
});

/* ── validatePassportNo ───────────────────────────────────────── */

test('validatePassportNo: valid uppercase passes', () => {
  assert.equal(validatePassportNo('AB1234567'), null);
});

test('validatePassportNo: lowercase auto-uppercase comparison passes', () => {
  // function uppercases internally before checking
  assert.equal(validatePassportNo('ab1234567'), null);
});

test('validatePassportNo: too short fails', () => {
  assert.notEqual(validatePassportNo('AB1'), null);
});

test('validatePassportNo: special char fails', () => {
  assert.notEqual(validatePassportNo('AB-12345'), null);
});

test('validatePassportNo: empty passes', () => {
  assert.equal(validatePassportNo(''), null);
});

test('validatePassportNo: object rejected', () => {
  assert.notEqual(validatePassportNo({}), null);
});

/* ── validateDocId ────────────────────────────────────────────── */

test('validateDocId: alphanumeric with dash passes', () => {
  assert.equal(validateDocId('WP-2024/001'), null);
});

test('validateDocId: empty passes', () => {
  assert.equal(validateDocId(''), null);
});

test('validateDocId: @ character fails', () => {
  assert.notEqual(validateDocId('WP@2024'), null);
});

test('validateDocId: object rejected', () => {
  assert.notEqual(validateDocId({}), null);
});

/* ── validateAnyDate ──────────────────────────────────────────── */

test('validateAnyDate: YYYY-MM-DD passes', () => {
  assert.equal(validateAnyDate('2026-12-27'), null);
});

test('validateAnyDate: ISO full format passes', () => {
  assert.equal(validateAnyDate('2026-12-27T00:00:00.000Z'), null);
});

test('validateAnyDate: empty passes', () => {
  assert.equal(validateAnyDate(''), null);
});

test('validateAnyDate: invalid date fails', () => {
  assert.notEqual(validateAnyDate('2026-13-01'), null);
});

test('validateAnyDate: free text fails', () => {
  assert.notEqual(validateAnyDate('today'), null);
});

test('validateAnyDate: "2000-01-31Tabc" fails (invalid ISO datetime)', () => {
  assert.notEqual(validateAnyDate('2000-01-31Tabc'), null);
});

test('validateAnyDate: "2000-01-32T00:00:00.000Z" fails (day 32)', () => {
  assert.notEqual(validateAnyDate('2000-01-32T00:00:00.000Z'), null);
});

test('validateAnyDate: object rejected', () => {
  assert.notEqual(validateAnyDate({}), null);
});

/* ── validatePastDate ─────────────────────────────────────────── */

test('validatePastDate: past date passes', () => {
  const now = new Date('2026-12-27T12:00:00.000Z');
  assert.equal(validatePastDate('2026-12-26', now), null);
});

test('validatePastDate: today in Bangkok (UTC 00:00-07:00 window) passes', () => {
  // UTC 2026-12-26T18:00Z = Bangkok 2026-12-27T01:00 — Bangkok "today" is 2026-12-27
  const now = new Date('2026-12-26T18:00:00.000Z');
  assert.equal(validatePastDate('2026-12-27', now), null);
});

test('validatePastDate: today in Bangkok (UTC 23:59 window) passes', () => {
  const now = new Date('2026-12-26T23:59:00.000Z');
  assert.equal(validatePastDate('2026-12-27', now), null);
});

test('validatePastDate: tomorrow in Bangkok fails', () => {
  const now = new Date('2026-12-26T18:00:00.000Z'); // Bangkok 2026-12-27
  assert.notEqual(validatePastDate('2026-12-28', now), null);
});

test('validatePastDate: future date fails', () => {
  const now = new Date('2026-12-27T12:00:00.000Z');
  assert.notEqual(validatePastDate('2027-01-01', now), null);
});

test('validatePastDate: empty passes', () => {
  assert.equal(validatePastDate(''), null);
});

test('validatePastDate: ISO full past date passes', () => {
  const now = new Date('2026-12-27T12:00:00.000Z');
  assert.equal(validatePastDate('2026-12-26T00:00:00.000Z', now), null);
});

test('validatePastDate: object rejected', () => {
  assert.notEqual(validatePastDate({}), null);
});

/* ── validateExpiryAfterIssue ─────────────────────────────────── */

test('validateExpiryAfterIssue: expiry after issue passes', () => {
  assert.equal(validateExpiryAfterIssue('2026-01-01', '2027-01-01'), null);
});

test('validateExpiryAfterIssue: expiry same as issue fails', () => {
  assert.notEqual(validateExpiryAfterIssue('2026-01-01', '2026-01-01'), null);
});

test('validateExpiryAfterIssue: expiry before issue fails', () => {
  assert.notEqual(validateExpiryAfterIssue('2026-06-01', '2026-01-01'), null);
});

test('validateExpiryAfterIssue: missing either date passes', () => {
  assert.equal(validateExpiryAfterIssue('', '2027-01-01'), null);
  assert.equal(validateExpiryAfterIssue('2026-01-01', ''), null);
  assert.equal(validateExpiryAfterIssue(null, '2027-01-01'), null);
});

test('validateExpiryAfterIssue: ISO full format passes', () => {
  assert.equal(
    validateExpiryAfterIssue('2026-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'),
    null
  );
});
