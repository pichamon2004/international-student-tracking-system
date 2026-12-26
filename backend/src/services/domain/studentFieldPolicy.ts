const STUDENT_ALLOWED_FIELDS = new Set([
  'titleEn', 'firstNameEn', 'middleNameEn', 'lastNameEn',
  'gender', 'dateOfBirth', 'nationality', 'religion', 'homeCountry',
  'email', 'phone', 'addressInThailand', 'homeAddress',
  'emergencyContact', 'emergencyEmail', 'emergencyPhone', 'emergencyRelation',
  'faculty', 'program', 'level',
]);

/**
 * Returns forbidden field names present in `body` for the given role.
 * - null  → role cannot use this endpoint at all (respond 403, no field list needed)
 * - []    → no forbidden fields found (proceed)
 * - [...] → these fields must not be updated (respond 403 with names)
 *
 * A field is considered "sent" when its value is anything other than undefined
 * (including null). Body may be null/undefined; treated as empty.
 */
export function getForbiddenFields(
  role: string | undefined,
  body: Record<string, unknown> | null | undefined,
): string[] | null {
  if (role === 'STAFF') return [];
  if (role === 'ADVISOR') return null;
  if (role === 'STUDENT') {
    const safe = body ?? {};
    return Object.keys(safe).filter(
      key => safe[key] !== undefined && !STUDENT_ALLOWED_FIELDS.has(key),
    );
  }
  return null;
}
