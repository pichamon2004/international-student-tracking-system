// Run with: npm run test:input-schemas
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validationResult } from 'express-validator';
import {
  studentCreateSchema, studentUpdateSchema,
  passportCreateSchema, passportUpdateSchema,
  userCreateSchema, advisorUpdateSchema, userUpdateSchema,
  dependentCreateSchema, dependentUpdateSchema,
} from './inputSchemas';

type Middleware = (req: any, res: any, next: (err?: unknown) => void) => void | Promise<void>;

/** Run all ValidationChains in a schema (not the final error handler) and return results. */
async function runSchema(
  schema: Middleware[],
  body: Record<string, unknown>,
  params: Record<string, string> = {}
): Promise<{ valid: boolean; message: string | null }> {
  const req: any = { body: { ...body }, params };
  const res: any = {};

  // All elements except last are ValidationChains; last is the error-handler middleware
  for (const middleware of schema.slice(0, -1)) {
    await new Promise<void>((resolve, reject) => {
      middleware(req, res, (err?: unknown) => {
        if (err) reject(err as Error);
        else resolve();
      });
    });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errs = errors.array() as Array<{ path?: string; param?: string; msg: string }>;
    const first = errs[0];
    const field = first?.path ?? first?.param ?? 'field';
    return { valid: false, message: `${field}: ${first?.msg}` };
  }
  return { valid: true, message: null };
}

/* ── Fix 1: userCreateSchema validates name ───────────────────── */

test('userCreateSchema: valid inputs pass', async () => {
  const r = await runSchema(userCreateSchema, {
    email: 'admin@example.com',
    name: 'Alice Smith',
    role: 'STAFF',
  });
  assert.ok(r.valid, r.message ?? '');
});

test('userCreateSchema: name with numbers fails', async () => {
  const r = await runSchema(userCreateSchema, {
    email: 'admin@example.com',
    name: 'Alice123',
    role: 'STAFF',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /name/i);
});

test('userCreateSchema: name "Seresangtakul, Ph.D." passes', async () => {
  const r = await runSchema(userCreateSchema, {
    email: 'admin@example.com',
    name: 'Seresangtakul, Ph.D.',
    role: 'STAFF',
  });
  assert.ok(r.valid, r.message ?? '');
});

test('userCreateSchema: empty name fails', async () => {
  const r = await runSchema(userCreateSchema, {
    email: 'admin@example.com',
    name: '',
    role: 'STAFF',
  });
  assert.ok(!r.valid);
});

/* ── Fix 1: role must be a string ────────────────────────────── */

test('userCreateSchema: role as number fails', async () => {
  const r = await runSchema(userCreateSchema, {
    email: 'admin@example.com',
    name: 'Alice Smith',
    role: 1,
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /role/i);
});

test('userCreateSchema: role as boolean fails', async () => {
  const r = await runSchema(userCreateSchema, {
    email: 'admin@example.com',
    name: 'Alice Smith',
    role: true,
  });
  assert.ok(!r.valid);
});

/* ── Fix 2: non-string values rejected (optVal fields) ────────── */

test('studentUpdateSchema: phone as number fails', async () => {
  const r = await runSchema(studentUpdateSchema, { phone: 812345678 });
  assert.ok(!r.valid);
  assert.match(r.message!, /phone.*text/i);
});

test('studentUpdateSchema: phone as boolean fails', async () => {
  const r = await runSchema(studentUpdateSchema, { phone: true });
  assert.ok(!r.valid);
});

test('studentUpdateSchema: phone as array fails', async () => {
  const r = await runSchema(studentUpdateSchema, { phone: ['0812345678'] });
  assert.ok(!r.valid);
});

test('studentUpdateSchema: email as object fails', async () => {
  const r = await runSchema(studentUpdateSchema, { email: {} });
  assert.ok(!r.valid);
});

test('passportCreateSchema: passportNumber as number fails', async () => {
  const r = await runSchema(passportCreateSchema, {
    passportNumber: 123456789,
    issuingCountry: 'Thailand',
    issueDate: '2000-01-01',
    expiryDate: '2030-12-31',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /passportNumber/i);
});

/* ── Fix 2: non-string rejected (reqVal/reqText fields) ──────── */

test('studentCreateSchema: firstNameEn as number fails', async () => {
  const r = await runSchema(studentCreateSchema, {
    firstNameEn: 999,
    lastNameEn: 'Smith',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /firstNameEn/i);
});

test('passportCreateSchema: issuingCountry as number fails', async () => {
  const r = await runSchema(passportCreateSchema, {
    passportNumber: 'AB12345',
    issuingCountry: 66,
    issueDate: '2000-01-01',
    expiryDate: '2030-12-31',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /issuingCountry/i);
});

/* ── Fix 3: whitespace-only values rejected (required fields) ─── */

test('studentCreateSchema: whitespace-only firstNameEn fails', async () => {
  const r = await runSchema(studentCreateSchema, {
    firstNameEn: '   ',
    lastNameEn: 'Smith',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /firstNameEn/i);
});

test('passportCreateSchema: whitespace-only issuingCountry fails', async () => {
  const r = await runSchema(passportCreateSchema, {
    passportNumber: 'AB12345',
    issuingCountry: '   ',
    issueDate: '2000-01-01',
    expiryDate: '2030-12-31',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /issuingCountry/i);
});

test('userCreateSchema: whitespace-only role fails', async () => {
  const r = await runSchema(userCreateSchema, {
    email: 'admin@example.com',
    name: 'Alice Smith',
    role: '   ',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /role/i);
});

/* ── Fix 6: passportCreateSchema issueDate must be in the past ── */

test('passportCreateSchema: past issueDate passes', async () => {
  const r = await runSchema(passportCreateSchema, {
    passportNumber: 'AB12345',
    issuingCountry: 'Thailand',
    issueDate: '2000-01-01',
    expiryDate: '2030-12-31',
  });
  assert.ok(r.valid, r.message ?? '');
});

test('passportCreateSchema: future issueDate fails', async () => {
  const r = await runSchema(passportCreateSchema, {
    passportNumber: 'AB12345',
    issuingCountry: 'Thailand',
    issueDate: '2099-12-31',
    expiryDate: '2199-12-31',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /issueDate/i);
});

test('passportUpdateSchema: future issueDate fails', async () => {
  const r = await runSchema(passportUpdateSchema, { issueDate: '2099-12-31' });
  assert.ok(!r.valid);
  assert.match(r.message!, /issueDate/i);
});

test('passportUpdateSchema: past issueDate passes', async () => {
  const r = await runSchema(passportUpdateSchema, { issueDate: '2000-06-15' });
  assert.ok(r.valid, r.message ?? '');
});

test('passportUpdateSchema: empty body passes (all optional)', async () => {
  const r = await runSchema(passportUpdateSchema, {});
  assert.ok(r.valid, r.message ?? '');
});

/* ── PUT partial body — only unvalidated fields must pass ──────── */

test('studentUpdateSchema: body with only advisorId passes', async () => {
  // advisorId is not in the schema
  const r = await runSchema(studentUpdateSchema, { advisorId: 5 });
  assert.ok(r.valid, r.message ?? '');
});

test('studentUpdateSchema: body with only registrationStatus passes', async () => {
  const r = await runSchema(studentUpdateSchema, { registrationStatus: 'ACTIVE' });
  assert.ok(r.valid, r.message ?? '');
});

test('advisorUpdateSchema: body with only isActive passes', async () => {
  const r = await runSchema(advisorUpdateSchema, { isActive: false });
  assert.ok(r.valid, r.message ?? '');
});

test('userUpdateSchema: body with only isActive passes (no DB query needed)', async () => {
  // params.id = '0' ensures no DB lookup; isActive is not in schema
  const r = await runSchema(userUpdateSchema, { isActive: false }, { id: '0' });
  assert.ok(r.valid, r.message ?? '');
});

test('userUpdateSchema: invalid name with params.id=0 fails (no DB lookup)', async () => {
  const r = await runSchema(userUpdateSchema, { name: 'Invalid123' }, { id: '0' });
  assert.ok(!r.valid);
  assert.match(r.message!, /name/i);
});

test('userUpdateSchema: null name passes (clearing allowed)', async () => {
  const r = await runSchema(userUpdateSchema, { name: null }, { id: '0' });
  assert.ok(r.valid, r.message ?? '');
});

/* ── optVal: null and empty string allowed ─────────────────────── */

test('studentUpdateSchema: null phone passes (clearing)', async () => {
  const r = await runSchema(studentUpdateSchema, { phone: null });
  assert.ok(r.valid, r.message ?? '');
});

test('studentUpdateSchema: empty string phone passes (clearing)', async () => {
  const r = await runSchema(studentUpdateSchema, { phone: '' });
  assert.ok(r.valid, r.message ?? '');
});

test('studentUpdateSchema: valid phone string passes', async () => {
  const r = await runSchema(studentUpdateSchema, { phone: '+66812345678' });
  assert.ok(r.valid, r.message ?? '');
});

/* ── dependentCreateSchema ─────────────────────────────────────── */

const DEP_BASE = {
  firstName: 'John',
  lastName: 'Doe',
  relationship: 'Spouse',
  gender: 'MALE',
  nationality: 'Thai',
  dateOfBirth: '2000-01-01',
};

test('dependentCreateSchema: required fields only → passes', async () => {
  const r = await runSchema(dependentCreateSchema, { ...DEP_BASE });
  assert.ok(r.valid, r.message ?? '');
});

test('dependentCreateSchema: no passport and no visa fields → passes', async () => {
  const r = await runSchema(dependentCreateSchema, { ...DEP_BASE });
  assert.ok(r.valid, r.message ?? '');
});

test('dependentCreateSchema: all null images → passes', async () => {
  const r = await runSchema(dependentCreateSchema, {
    ...DEP_BASE,
    passportImageUrl: null,
    visaImageUrl: null,
    arrivalImageUrl: null,
    departedImageUrl: null,
  });
  assert.ok(r.valid, r.message ?? '');
});

test('dependentCreateSchema: visaStatus only → passes', async () => {
  const r = await runSchema(dependentCreateSchema, { ...DEP_BASE, visaStatus: 'ACTIVE' });
  assert.ok(r.valid, r.message ?? '');
});

test('dependentCreateSchema: passport and visa complete → passes', async () => {
  const r = await runSchema(dependentCreateSchema, {
    ...DEP_BASE,
    passportNumber: 'AB123456',
    passportExpiry: '2030-12-31',
    visaType: 'Non-O (Dependent)',
    visaExpiry: '2026-06-30',
  });
  assert.ok(r.valid, r.message ?? '');
});

test('dependentCreateSchema: missing relationship → fails', async () => {
  const { relationship: _, ...body } = DEP_BASE;
  const r = await runSchema(dependentCreateSchema, body);
  assert.ok(!r.valid);
  assert.match(r.message!, /relationship/i);
});

test('dependentCreateSchema: gender as invalid value → fails', async () => {
  const r = await runSchema(dependentCreateSchema, { ...DEP_BASE, gender: 'UNKNOWN' });
  assert.ok(!r.valid);
  assert.match(r.message!, /gender/i);
});

test('dependentCreateSchema: passportNumber without passportExpiry → fails', async () => {
  const r = await runSchema(dependentCreateSchema, { ...DEP_BASE, passportNumber: 'AB123456' });
  assert.ok(!r.valid);
  assert.match(r.message!, /passportExpiry/i);
});

test('dependentCreateSchema: passportImageUrl without passportExpiry → fails', async () => {
  const r = await runSchema(dependentCreateSchema, {
    ...DEP_BASE,
    passportImageUrl: 'https://example.com/passport.jpg',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /passportExpiry/i);
});

test('dependentCreateSchema: visaType without visaExpiry → fails', async () => {
  const r = await runSchema(dependentCreateSchema, { ...DEP_BASE, visaType: 'Non-O (Dependent)' });
  assert.ok(!r.valid);
  assert.match(r.message!, /visaExpiry/i);
});

test('dependentCreateSchema: visaImageUrl only (no visaType/visaExpiry) → fails', async () => {
  const r = await runSchema(dependentCreateSchema, {
    ...DEP_BASE,
    visaImageUrl: 'https://example.com/visa.jpg',
  });
  assert.ok(!r.valid);
});

/* ── dependentUpdateSchema ─────────────────────────────────────── */

test('dependentUpdateSchema: only passportNumber → passes', async () => {
  const r = await runSchema(dependentUpdateSchema, { passportNumber: 'AB123456' });
  assert.ok(r.valid, r.message ?? '');
});

test('dependentUpdateSchema: only firstName → passes', async () => {
  const r = await runSchema(dependentUpdateSchema, { firstName: 'Jane' });
  assert.ok(r.valid, r.message ?? '');
});

test('dependentUpdateSchema: firstName as empty string → fails', async () => {
  const r = await runSchema(dependentUpdateSchema, { firstName: '' });
  assert.ok(!r.valid);
  assert.match(r.message!, /firstName/i);
});

test('dependentUpdateSchema: lastName as whitespace-only → fails', async () => {
  const r = await runSchema(dependentUpdateSchema, { lastName: '   ' });
  assert.ok(!r.valid);
  assert.match(r.message!, /lastName/i);
});

test('dependentUpdateSchema: firstName absent, only passportNumber → passes', async () => {
  const r = await runSchema(dependentUpdateSchema, { passportNumber: 'AB123456' });
  assert.ok(r.valid, r.message ?? '');
});

/* ── studentUpdateSchema date validation ───────────────────────── */

test('studentUpdateSchema: graduation before enrollment → fails with correct message', async () => {
  const r = await runSchema(studentUpdateSchema, {
    enrollmentDate: '2025-08-01',
    expectedGraduation: '2024-05-01',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /expectedGraduation/i);
  assert.match(r.message!, /Expected graduation must be after the enrollment date/);
});

test('studentUpdateSchema: graduation same day as enrollment → fails', async () => {
  const r = await runSchema(studentUpdateSchema, {
    enrollmentDate: '2025-08-01',
    expectedGraduation: '2025-08-01',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /expectedGraduation/i);
});

test('studentUpdateSchema: valid YYYY-MM-DD dates, graduation after enrollment → passes', async () => {
  const r = await runSchema(studentUpdateSchema, {
    enrollmentDate: '2025-08-01',
    expectedGraduation: '2027-05-01',
  });
  assert.ok(r.valid, r.message ?? '');
});

test('studentUpdateSchema: valid ISO dates, graduation after enrollment → passes', async () => {
  const r = await runSchema(studentUpdateSchema, {
    enrollmentDate: '2025-08-01T00:00:00.000Z',
    expectedGraduation: '2027-05-01T00:00:00.000Z',
  });
  assert.ok(r.valid, r.message ?? '');
});

test('studentUpdateSchema: invalid enrollmentDate → fails', async () => {
  const r = await runSchema(studentUpdateSchema, {
    enrollmentDate: '2025-13-01',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /enrollmentDate/i);
});

test('studentUpdateSchema: invalid expectedGraduation → fails', async () => {
  const r = await runSchema(studentUpdateSchema, {
    expectedGraduation: 'not-a-date',
  });
  assert.ok(!r.valid);
  assert.match(r.message!, /expectedGraduation/i);
});

test('studentUpdateSchema: only enrollmentDate present (valid), no graduation → passes', async () => {
  const r = await runSchema(studentUpdateSchema, {
    enrollmentDate: '2025-08-01',
  });
  assert.ok(r.valid, r.message ?? '');
});

test('studentUpdateSchema: neither date sent → passes', async () => {
  const r = await runSchema(studentUpdateSchema, {});
  assert.ok(r.valid, r.message ?? '');
});
