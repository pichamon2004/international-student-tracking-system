// Run with: node --require ts-node/register/transpile-only --test src/services/domain/requestTransitions.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RequestStatus } from '@prisma/client';
import { REQUEST_TRANSITIONS, canSetStatus, canTransition } from './requestTransitions';

const ALL_STATUSES = Object.values(RequestStatus);
const ALL_ROLES = ['STAFF', 'ADVISOR', 'DEAN', 'VICE_DEAN', 'STUDENT', undefined];

// The workflow written out by hand — "from>to" → roles allowed
const EXPECTED: Record<string, string[]> = {
  'PENDING>STAFF_APPROVED':                ['STAFF'],
  'PENDING>STAFF_REJECTED':                ['STAFF'],
  'STAFF_APPROVED>FORWARDED_TO_ADVISOR':   ['STAFF'],
  'STAFF_APPROVED>STAFF_REJECTED':         ['STAFF'],
  'FORWARDED_TO_ADVISOR>ADVISOR_APPROVED': ['ADVISOR'],
  'FORWARDED_TO_ADVISOR>ADVISOR_REJECTED': ['ADVISOR'],
  'FORWARDED_TO_ADVISOR>STAFF_REJECTED':   ['STAFF'],
  'ADVISOR_APPROVED>FORWARDED_TO_DEAN':    ['STAFF'],
  'ADVISOR_APPROVED>STAFF_REJECTED':       ['STAFF'],
  'FORWARDED_TO_DEAN>DEAN_APPROVED':       ['DEAN', 'VICE_DEAN'],
  'FORWARDED_TO_DEAN>DEAN_REJECTED':       ['DEAN', 'VICE_DEAN'],
};

test('every status pair and role matches the workflow', () => {
  for (const from of ALL_STATUSES) {
    for (const to of ALL_STATUSES) {
      const allowed = EXPECTED[`${from}>${to}`] ?? [];
      for (const role of ALL_ROLES) {
        assert.equal(canTransition(from, to, role), allowed.includes(role as string), `${role} ${from} -> ${to}`);
      }
    }
  }
});

test('the table lists no transition beyond the workflow', () => {
  for (const [from, targets] of Object.entries(REQUEST_TRANSITIONS)) {
    for (const [to, roles] of Object.entries(targets ?? {})) {
      assert.deepEqual([...(roles ?? [])].sort(), [...(EXPECTED[`${from}>${to}`] ?? [])].sort(), `${from} -> ${to}`);
    }
  }
});

test('each role can set only its own target statuses', () => {
  for (const to of ALL_STATUSES) {
    for (const role of ALL_ROLES) {
      const expected = Object.entries(EXPECTED).some(([pair, roles]) => pair.endsWith(`>${to}`) && roles.includes(role as string));
      assert.equal(canSetStatus(role, to), expected, `${role} sets ${to}`);
    }
  }
});

test('PENDING and CANCELLED can never be set, and end states never move on', () => {
  const ends: string[] = ['ADVISOR_REJECTED', 'STAFF_REJECTED', 'DEAN_APPROVED', 'DEAN_REJECTED', 'CANCELLED', 'CANCEL_REQUESTED'];
  for (const role of ALL_ROLES) {
    assert.equal(canSetStatus(role, 'PENDING'), false);
    assert.equal(canSetStatus(role, 'CANCELLED'), false);
    for (const from of ends) {
      for (const to of ALL_STATUSES) assert.equal(canTransition(from, to, role), false, `${role} ${from} -> ${to}`);
    }
  }
});

test('unknown statuses and roles are refused', () => {
  assert.equal(canTransition('PENDING', 'STAFF_APPROVED', 'ADMIN'), false);
  assert.equal(canTransition('NOT_A_STATUS', 'STAFF_APPROVED', 'STAFF'), false);
  assert.equal(canSetStatus('STAFF', 'NOT_A_STATUS'), false);
  assert.equal(canTransition('PENDING', 'STAFF_APPROVED', ''), false);
});
