/**
 * Which role may move a request from one status to the next. Pure data — the
 * service checks the student and dean-delegation rules on top of this.
 * Anything not listed is not allowed, so PENDING and CANCELLED can never be set
 * here and the rejected/approved end states cannot move on.
 */
import type { RequestStatus } from '@prisma/client';

type Transitions = Partial<Record<RequestStatus, Partial<Record<RequestStatus, readonly string[]>>>>;

const STAFF = ['STAFF'] as const;
const ADVISOR = ['ADVISOR'] as const;
const DEAN = ['DEAN', 'VICE_DEAN'] as const;

export const REQUEST_TRANSITIONS: Transitions = {
  PENDING:              { STAFF_APPROVED: STAFF, STAFF_REJECTED: STAFF },
  STAFF_APPROVED:       { FORWARDED_TO_ADVISOR: STAFF, STAFF_REJECTED: STAFF },
  FORWARDED_TO_ADVISOR: { ADVISOR_APPROVED: ADVISOR, ADVISOR_REJECTED: ADVISOR, STAFF_REJECTED: STAFF },
  ADVISOR_APPROVED:     { FORWARDED_TO_DEAN: STAFF, STAFF_REJECTED: STAFF },
  FORWARDED_TO_DEAN:    { DEAN_APPROVED: DEAN, DEAN_REJECTED: DEAN },
};

/** The role may move the request from `from` to `to`. */
export function canTransition(from: string, to: string, role?: string): boolean {
  if (!role) return false;
  return REQUEST_TRANSITIONS[from as RequestStatus]?.[to as RequestStatus]?.includes(role) ?? false;
}

/** The role may set `to` from at least one status. */
export function canSetStatus(role: string | undefined, to: string): boolean {
  return Object.keys(REQUEST_TRANSITIONS).some(from => canTransition(from, to, role));
}
