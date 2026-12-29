// Run with: npm run test:request-fields
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkRequestForm, durationDays, isBlank, profileFieldFlags, thaiDateToIso, TEMPLATE_INPUT_TYPES,
} from './requestFields';

const NO_PROFILE = profileFieldFlags(null);
const FULL_PROFILE = profileFieldFlags({
  phone: '081-234-5678',
  enrollmentDate: new Date('2025-07-01'),
  expectedGraduation: new Date('2027-06-30'),
  advisor: { titleEn: 'Dr.', firstNameEn: 'Jane', lastNameEn: 'Doe' },
  currentPassportNumber: 'AA1234567',
  activeVisaExpiry: new Date('2026-12-31'),
});

const LEAVE_TYPES = { leave_start: 'date', leave_end: 'date', duration_days: 'text' };
const LEAVE_KEYS = ['leave_start', 'leave_end', 'duration_days'];

const check = (
  templateKeys: string[],
  inputTypes: Record<string, string>,
  formData: unknown,
  profileHas: Record<string, boolean> = NO_PROFILE,
) => checkRequestForm({ templateKeys, inputTypes, profileHas, formData });

/* ── durationDays (same results as the frontend) ──────────────── */

test('durationDays: 3 days counts both ends', () => {
  assert.equal(durationDays('2026-01-01', '2026-01-03'), '3 days');
});

test('durationDays: same day is "1 day"', () => {
  assert.equal(durationDays('2026-01-01', '2026-01-01'), '1 day');
});

test('durationDays: across a month end', () => {
  assert.equal(durationDays('2026-01-31', '2026-02-02'), '3 days');
});

test('durationDays: leap year counts Feb 29', () => {
  assert.equal(durationDays('2024-02-28', '2024-03-01'), '3 days');
  assert.equal(durationDays('2023-02-28', '2023-03-01'), '2 days');
});

test('durationDays: invalid or reversed dates give ""', () => {
  assert.equal(durationDays('2026-01-03', '2026-01-01'), '');
  assert.equal(durationDays('2026-02-30', '2026-03-01'), '');
  assert.equal(durationDays('', '2026-03-01'), '');
});

/* ── isBlank / thaiDateToIso ──────────────────────────────────── */

test('isBlank: empty, whitespace and "—" are blank', () => {
  assert.equal(isBlank(''), true);
  assert.equal(isBlank('   '), true);
  assert.equal(isBlank('—'), true);
  assert.equal(isBlank(' — '), true);
  assert.equal(isBlank('x'), false);
});

test('thaiDateToIso: real Thai dates', () => {
  assert.equal(thaiDateToIso('1 กรกฎาคม 2568'), '2025-07-01');
  assert.equal(thaiDateToIso('๒๙ กุมภาพันธ์ ๒๕๖๗'), '2024-02-29');
  assert.equal(thaiDateToIso('5 มีนาคม พ.ศ. 2568'), '2025-03-05');
});

test('thaiDateToIso: impossible or unreadable dates give ""', () => {
  assert.equal(thaiDateToIso('29 กุมภาพันธ์ 2568'), '');
  assert.equal(thaiDateToIso('1 July 2568'), '');
  assert.equal(thaiDateToIso('2025-07-01'), '');
});

/* ── checkRequestForm: shape of formData ──────────────────────── */

test('null or missing formData is checked as {}', () => {
  for (const formData of [null, undefined]) {
    const r = check(['reason'], { reason: 'text' }, formData);
    assert.deepEqual(r.errors, {});
    assert.deepEqual(r.missing, ['reason']);
    assert.deepEqual(r.formData, {});
  }
});

test('formData that is not an object is rejected', () => {
  assert.ok(check([], {}, 'abc').errors.formData);
  assert.ok(check([], {}, ['a']).errors.formData);
});

test('object or array values are rejected for any key, in the template or not', () => {
  const r = check(['reason'], { reason: 'text' }, { reason: { a: 1 }, extra: ['x'] });
  assert.ok(r.errors.reason);
  assert.ok(r.errors.extra);
  assert.deepEqual(r.missing, []);
});

test('number and boolean values become text', () => {
  const r = check(['count'], { count: 'number' }, { count: 5, flag: true, none: null });
  assert.deepEqual(r.errors, {});
  assert.deepEqual(r.formData, { count: '5', flag: 'true', none: '' });
});

/* ── required fields ──────────────────────────────────────────── */

test('"—" counts as not filled', () => {
  const r = check(['reason'], { reason: 'text' }, { reason: '—' });
  assert.deepEqual(r.missing, ['reason']);
});

test('auto and staff variables are not required', () => {
  const r = check(['student_name', 'doc_no', 'unknown_key'], { doc_no: 'staff' }, {});
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.errors, {});
});

test('only template variables are type-checked', () => {
  const r = check(['reason'], { reason: 'text', count: 'number' }, { reason: 'ok', count: 'abc' });
  assert.deepEqual(r.errors, {});
});

/* ── number / date ────────────────────────────────────────────── */

test('number: digits only', () => {
  const t = { count: 'number' };
  assert.deepEqual(check(['count'], t, { count: '12' }).errors, {});
  for (const bad of ['1.5', '-1', '1e3', ' 1', 'abc']) {
    assert.ok(check(['count'], t, { count: bad }).errors.count, bad);
  }
});

test('date: real YYYY-MM-DD only', () => {
  const t = { d: 'date' };
  assert.deepEqual(check(['d'], t, { d: '2024-02-29' }).errors, {});
  for (const bad of ['2023-02-29', '2026-13-01', '01/02/2026', '2026-1-1', '2026-01-01T00:00:00Z']) {
    assert.ok(check(['d'], t, { d: bad }).errors.d, bad);
  }
});

test('leave_end before leave_start is rejected', () => {
  const t = { leave_start: 'date', leave_end: 'date' };
  const r = check(['leave_start', 'leave_end'], t, { leave_start: '2026-01-05', leave_end: '2026-01-01' });
  assert.ok(r.errors.leave_end);
  const ok = check(['leave_start', 'leave_end'], t, { leave_start: '2026-01-05', leave_end: '2026-01-05' });
  assert.deepEqual(ok.errors, {});
});

test('one reason per field', () => {
  const r = check(['leave_start', 'leave_end'], { leave_start: 'date', leave_end: 'date' }, { leave_start: '2026-01-05', leave_end: 'bad' });
  assert.deepEqual(Object.keys(r.errors), ['leave_end']);
  assert.equal(r.errors.leave_end, 'Must be a real date in YYYY-MM-DD form');
});

/* ── duration_days ────────────────────────────────────────────── */

test('duration_days: a made-up value is replaced by the count', () => {
  const r = check(LEAVE_KEYS, LEAVE_TYPES, { leave_start: '2026-01-01', leave_end: '2026-01-03', duration_days: '99 days' });
  assert.equal(r.formData.duration_days, '3 days');
  assert.deepEqual(r.missing, []);
});

test('duration_days: counted before the required check', () => {
  const r = check(LEAVE_KEYS, LEAVE_TYPES, { leave_start: '2026-01-01', leave_end: '2026-01-01' });
  assert.equal(r.formData.duration_days, '1 day');
  assert.deepEqual(r.missing, []);
});

test('duration_days: blank leave dates leave it missing', () => {
  const r = check(LEAVE_KEYS, LEAVE_TYPES, { leave_start: '—', leave_end: '—', duration_days: '5 days' });
  assert.deepEqual(r.missing.sort(), ['duration_days', 'leave_end', 'leave_start']);
});

test('duration_days: kept as sent when not counted', () => {
  const data = { leave_start: '2026-01-01', leave_end: '2026-01-03', duration_days: '2 days' };
  // leave dates are not date inputs
  assert.equal(check(LEAVE_KEYS, { ...LEAVE_TYPES, leave_start: 'text' }, data).formData.duration_days, '2 days');
  // duration_days is auto or staff
  assert.equal(check(LEAVE_KEYS, { ...LEAVE_TYPES, duration_days: 'auto' }, data).formData.duration_days, '2 days');
  assert.equal(check(LEAVE_KEYS, { ...LEAVE_TYPES, duration_days: 'staff' }, data).formData.duration_days, '2 days');
  // a leave date is not on the template
  assert.equal(check(['leave_start', 'duration_days'], LEAVE_TYPES, data).formData.duration_days, '2 days');
});

/* ── profile fallbacks ────────────────────────────────────────── */

const BAD_FALLBACKS = {
  thai_tel: '12ab',
  passport_number: 'A-1',
  advisor_name: 'Dr. 123',
  visa_expiry: '2026-02-30',
  academic_year_be: '68',
  study_start_th: '31 กุมภาพันธ์ 2568',
  study_end_th: 'next year',
};
const FALLBACK_KEYS = Object.keys(BAD_FALLBACKS);

test('profile fallbacks: checked when the profile has no value', () => {
  const r = check(FALLBACK_KEYS, {}, BAD_FALLBACKS, NO_PROFILE);
  assert.deepEqual(Object.keys(r.errors).sort(), [...FALLBACK_KEYS].sort());
});

test('profile fallbacks: not re-checked when the profile has the value', () => {
  const r = check(FALLBACK_KEYS, {}, BAD_FALLBACKS, FULL_PROFILE);
  assert.deepEqual(r.errors, {});
});

test('profile fallbacks: not checked when the variable is not auto', () => {
  const types = Object.fromEntries(FALLBACK_KEYS.map(k => [k, 'text']));
  const r = check(FALLBACK_KEYS, types, BAD_FALLBACKS, NO_PROFILE);
  assert.deepEqual(r.errors, {});
});

test('profile fallbacks: valid values pass', () => {
  const r = check(FALLBACK_KEYS, {}, {
    thai_tel: '081-234-5678',
    passport_number: 'aa1234567',
    advisor_name: 'Dr. Jane Doe',
    visa_expiry: '2026-12-31',
    academic_year_be: '2568',
    study_start_th: '1 กรกฎาคม 2568',
    study_end_th: '30 มิถุนายน 2570',
  }, NO_PROFILE);
  assert.deepEqual(r.errors, {});
});

test('study end before study start is rejected when the profile has neither', () => {
  const data = { study_start_th: '1 กรกฎาคม 2568', study_end_th: '30 มิถุนายน 2568' };
  assert.ok(check(['study_start_th', 'study_end_th'], {}, data, NO_PROFILE).errors.study_end_th);
  // the profile has the start date — only the typed end date is checked, on its own
  const partial = { ...NO_PROFILE, study_start_th: true };
  assert.deepEqual(check(['study_start_th', 'study_end_th'], {}, data, partial).errors, {});
});

test('profileFieldFlags: blank values count as missing', () => {
  const flags = profileFieldFlags({ phone: ' ', advisor: { titleEn: null, firstNameEn: '' }, currentPassportNumber: '—' });
  assert.equal(flags.thai_tel, false);
  assert.equal(flags.advisor_name, false);
  assert.equal(flags.passport_number, false);
  assert.equal(Object.values(FULL_PROFILE).every(Boolean), true);
});

/* ── input types ──────────────────────────────────────────────── */

test('TEMPLATE_INPUT_TYPES lists every allowed type', () => {
  assert.deepEqual(TEMPLATE_INPUT_TYPES, ['auto', 'text', 'number', 'date', 'textarea', 'select', 'radio', 'staff']);
});
