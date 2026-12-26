function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function str(v: unknown): string {
  return (v === null || v === undefined ? '' : String(v)).trim();
}

function isValidDateStr(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, day] = s.split('-').map(Number);
  const d = new Date(y, m - 1, day);
  return d.getFullYear() === y && d.getMonth() + 1 === m && d.getDate() === day;
}

const nameCharRE = new RegExp("^[\\p{L}\\p{M}\\s.,\\-'\\u2018\\u2019]+$", "u");

export function validateName(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (/\d/.test(s)) return 'Name must not contain numbers';
  if (!nameCharRE.test(s)) return 'Name contains invalid characters';
  return null;
}

export function validatePhone(v: unknown): string | null {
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
  const s = str(v);
  if (!s) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'Enter a valid email address';
  return null;
}

export function validateStudentId(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (!/^\d{9}-\d$/.test(s)) return 'Format: 9 digits, dash, 1 digit (e.g. 663380395-4)';
  return null;
}

export function validatePassportNo(v: unknown): string | null {
  const s = str(v).toUpperCase();
  if (!s) return null;
  if (!/^[A-Z0-9]{5,15}$/.test(s)) return 'Passport number: 5-15 letters/digits (A-Z, 0-9)';
  return null;
}

export function validateDocId(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (!/^[A-Za-z0-9\s\-\/.]+$/.test(s)) return 'Only letters, digits, spaces, - / . are allowed';
  return null;
}

export function validatePastDate(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (!isValidDateStr(s)) return 'Must be a valid date (YYYY-MM-DD)';
  if (s > todayStr()) return 'Date must not be in the future';
  return null;
}

export function validateExpiryAfterIssue(issueDate: string, expiryDate: unknown): string | null {
  const exp = str(expiryDate);
  if (!exp || !issueDate) return null;
  if (exp <= issueDate) return 'Expiry date must be after the issue date';
  return null;
}
