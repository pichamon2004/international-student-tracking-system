// Asia/Bangkok is UTC+7 with no DST
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

function todayBangkok(now?: Date): string {
  const ms = (now ?? new Date()).getTime() + BANGKOK_OFFSET_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

function str(v: unknown): string {
  return (v === null || v === undefined ? '' : String(v)).trim();
}

function isNonScalar(v: unknown): boolean {
  return typeof v === 'object' && v !== null;
}

function extractDatePart(s: string): string {
  if (s.length > 10 && s[10] === 'T') {
    // Validate the full ISO datetime is parseable before accepting it
    if (isNaN(new Date(s).getTime())) return s;
    return s.slice(0, 10);
  }
  return s;
}

function isValidDateStr(raw: string): boolean {
  const s = extractDatePart(raw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, day] = s.split('-').map(Number);
  const d = new Date(y, m - 1, day);
  return d.getFullYear() === y && d.getMonth() + 1 === m && d.getDate() === day;
}

const nameCharRE = new RegExp("^[\\p{L}\\p{M}\\s.,\\-'\\u2018\\u2019]+$", "u");

export function validateName(v: unknown): string | null {
  if (isNonScalar(v)) return 'Name must be a text value';
  const s = str(v);
  if (!s) return null;
  if (/\d/.test(s)) return 'Name must not contain numbers';
  if (!nameCharRE.test(s)) return 'Name contains invalid characters';
  return null;
}

export function validatePhone(v: unknown): string | null {
  if (isNonScalar(v)) return 'Phone must be a text value';
  const s = str(v);
  if (!s) return null;
  const hasPlus = s.startsWith('+');
  const rest = hasPlus ? s.slice(1) : s;
  if (rest.includes('+')) return 'Only one + is allowed, at the start';
  if (!/^[\d\s\-()]+$/.test(rest)) return 'Phone number contains invalid characters';
  const digits = s.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return 'Phone number must have 7-15 digits';
  return null;
}

export function validateEmail(v: unknown): string | null {
  if (isNonScalar(v)) return 'Email must be a text value';
  const s = str(v);
  if (!s) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'Enter a valid email address';
  return null;
}

export function validateStudentId(v: unknown): string | null {
  if (isNonScalar(v)) return 'Student ID must be a text value';
  const s = str(v);
  if (!s) return null;
  if (!/^\d{9}-\d$/.test(s)) return 'Format: 9 digits, dash, 1 digit (e.g. 663380395-4)';
  return null;
}

export function validatePassportNo(v: unknown): string | null {
  if (isNonScalar(v)) return 'Passport number must be a text value';
  const s = str(v).toUpperCase();
  if (!s) return null;
  if (!/^[A-Z0-9]{5,15}$/.test(s)) return 'Passport number: 5-15 letters/digits (A-Z, 0-9)';
  return null;
}

export function validateDocId(v: unknown): string | null {
  if (isNonScalar(v)) return 'Document ID must be a text value';
  const s = str(v);
  if (!s) return null;
  if (!/^[A-Za-z0-9\s\-\/.]+$/.test(s)) return 'Only letters, digits, spaces, - / . are allowed';
  return null;
}

export function validateAnyDate(v: unknown): string | null {
  if (isNonScalar(v)) return 'Date must be a text value';
  const raw = str(v);
  if (!raw) return null;
  if (!isValidDateStr(raw)) return 'Must be a valid date (YYYY-MM-DD)';
  return null;
}

export function validatePastDate(v: unknown, now?: Date): string | null {
  if (isNonScalar(v)) return 'Date must be a text value';
  const raw = str(v);
  if (!raw) return null;
  if (!isValidDateStr(raw)) return 'Must be a valid date (YYYY-MM-DD)';
  if (extractDatePart(raw) > todayBangkok(now)) return 'Date must not be in the future';
  return null;
}

export function validateExpiryAfterIssue(issueDate: unknown, expiryDate: unknown): string | null {
  const issue = extractDatePart(str(issueDate));
  const exp = extractDatePart(str(expiryDate));
  if (!exp || !issue) return null;
  if (exp <= issue) return 'Expiry date must be after the issue date';
  return null;
}

export function toStr(v: unknown): string {
  return str(v);
}
