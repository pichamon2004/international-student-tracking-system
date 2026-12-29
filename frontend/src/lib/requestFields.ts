import { validateName, validatePassportNo, validatePhone } from './validators';

// Helpers for the student request form: computed fields, Thai date text and
// per-field checks. All values stay strings, as they are stored in formData.

const DAY_MS = 24 * 60 * 60 * 1000;

const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';

const pad2 = (n: number | string) => String(n).padStart(2, '0');

/** Thai official letters: Buddhist-era date, e.g. 1 กรกฎาคม 2568 */
export const thaiDate = (d: Date) => d.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });

/** No answer: empty, whitespace, or the "—" placeholder of an unfilled variable */
export const isBlank = (v?: string | null) => !v || !v.trim() || v.trim() === '—';

/** A real calendar date in YYYY-MM-DD form → its UTC midnight (ms), else null */
function parseIsoDate(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : null;
}

export const isIsoDate = (s: string) => parseIsoDate(s) !== null;

/** YYYY-MM-DD → the same text thaiDate gives, or '' when not a real date */
export function isoToThaiDate(iso: string): string {
  if (!isIsoDate(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return thaiDate(new Date(y, m - 1, d));
}

/** Thai date text ("1 กรกฎาคม 2568") → YYYY-MM-DD, or '' when it can't be read */
export function thaiDateToIso(text: string): string {
  const s = text
    .replace(/[๐-๙]/g, c => String(THAI_DIGITS.indexOf(c)))
    .replace(/\s+/g, ' ')
    .trim();
  const m = /^(\d{1,2}) (\S+) (?:พ\.ศ\. ?)?(\d{4})$/.exec(s);
  if (!m) return '';
  const month = THAI_MONTHS.indexOf(m[2]) + 1;
  if (!month) return '';
  const iso = `${Number(m[3]) - 543}-${pad2(month)}-${pad2(m[1])}`;
  return isIsoDate(iso) ? iso : '';
}

/**
 * Days from start to end, counting both ends: Jan 1–3 → "3 days", same day → "1 day".
 * '' when either date is missing or invalid, or end is before start.
 * Counted on UTC midnights so time zones and DST can't shift it.
 */
export function durationDays(start: string, end: string): string {
  const s = parseIsoDate(start);
  const e = parseIsoDate(end);
  if (s === null || e === null || e < s) return '';
  const n = Math.round((e - s) / DAY_MS) + 1;
  return n === 1 ? '1 day' : `${n} days`;
}

/** Error for the end date of a start/end pair, when both are real dates */
export function dateOrderError(start: string, end: string): string | null {
  const s = parseIsoDate(start);
  const e = parseIsoDate(end);
  if (s === null || e === null) return null;
  return e < s ? 'End date must not be before the start date' : null;
}

/** Keep digits only (whole numbers from 0), dropping leading zeros: "05" → "5" */
export const digitsOnly = (v: string) => v.replace(/\D/g, '').replace(/^0+(?=\d)/, '');

/**
 * Error message for one form answer, or null. Blank answers pass here — the
 * "all fields filled" check handles them. Profile fallbacks are the inputs shown
 * when the student's profile has no value for a built-in variable.
 */
export function validateRequestField(key: string, type: string, value: string | undefined, isProfileFallback: boolean): string | null {
  if (isBlank(value)) return null;
  const v = value as string;
  if (type === 'date' && !isIsoDate(v)) return 'Not a valid date. Please pick the date again';
  if (type === 'number' && !/^\d+$/.test(v)) return 'Enter a whole number using digits 0-9 only';
  if (!isProfileFallback) return null;
  switch (key) {
    case 'thai_tel':         return validatePhone(v);
    case 'passport_number':  return validatePassportNo(v);
    case 'advisor_name':     return validateName(v);
    case 'academic_year_be': return /^\d{4}$/.test(v) ? null : 'Academic year must be 4 digits (e.g. 2568)';
  }
  return null;
}
