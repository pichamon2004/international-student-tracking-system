import { validateName, validatePassportNo, validatePhone } from '../../utils/validators';

// Checks for a submitted request form — the same rules as the student form on
// the frontend (frontend/src/lib/requestFields.ts), re-run here because the API
// can be called without it. No database access: the caller loads the template
// keys, variable definitions and student profile.

/** The input types a template variable may have */
export const TEMPLATE_INPUT_TYPES = ['auto', 'text', 'number', 'date', 'textarea', 'select', 'radio', 'staff'];

const DAY_MS = 24 * 60 * 60 * 1000;

const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';

const pad2 = (n: number | string) => String(n).padStart(2, '0');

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
 */
export function durationDays(start: string, end: string): string {
  const s = parseIsoDate(start);
  const e = parseIsoDate(end);
  if (s === null || e === null || e < s) return '';
  const n = Math.round((e - s) / DAY_MS) + 1;
  return n === 1 ? '1 day' : `${n} days`;
}

/** The student profile values that built-in auto variables are filled from */
export type StudentProfileFields = {
  phone?: string | null;
  enrollmentDate?: Date | null;
  expectedGraduation?: Date | null;
  advisor?: { titleEn?: string | null; firstNameEn?: string | null; middleNameEn?: string | null; lastNameEn?: string | null } | null;
  /** The student's own current passport (isCurrent, not a dependent's) */
  currentPassportNumber?: string | null;
  /** Expiry of the student's own active visa (not a dependent's) */
  activeVisaExpiry?: Date | null;
};

/** Built-in auto variable → whether the student's profile fills it */
export function profileFieldFlags(p: StudentProfileFields | null): Record<string, boolean> {
  const advisorName = p?.advisor
    ? [p.advisor.titleEn, p.advisor.firstNameEn, p.advisor.middleNameEn, p.advisor.lastNameEn].filter(Boolean).join(' ')
    : '';
  return {
    thai_tel:         !isBlank(p?.phone),
    passport_number:  !isBlank(p?.currentPassportNumber),
    advisor_name:     !isBlank(advisorName),
    visa_expiry:      !!p?.activeVisaExpiry,
    academic_year_be: !!p?.enrollmentDate,
    study_start_th:   !!p?.enrollmentDate,
    study_end_th:     !!p?.expectedGraduation,
  };
}

const NOT_TEXT = 'Must be a text value';
const NOT_DATE = 'Must be a real date in YYYY-MM-DD form';
const NOT_NUMBER = 'Must be a whole number using digits 0-9 only';
const NOT_THAI_DATE = 'Must be a real Thai date (e.g. 1 กรกฎาคม 2568)';
const END_BEFORE_START = 'End date must not be before the start date';

// Checks for built-in auto variables the student typed in because their
// profile has no value — a value already in the profile is never re-checked.
const PROFILE_FALLBACK_CHECKS: Record<string, (v: string) => string | null> = {
  thai_tel:         validatePhone,
  passport_number:  validatePassportNo,
  advisor_name:     validateName,
  visa_expiry:      v => (isIsoDate(v) ? null : NOT_DATE),
  academic_year_be: v => (/^\d{4}$/.test(v) ? null : 'Academic year must be 4 digits (e.g. 2568)'),
  study_start_th:   v => (thaiDateToIso(v) ? null : NOT_THAI_DATE),
  study_end_th:     v => (thaiDateToIso(v) ? null : NOT_THAI_DATE),
};

export type RequestFormCheck = {
  /** The form data to store: values as text, duration_days counted */
  formData: Record<string, string>;
  /** Fields the student must fill in that are blank */
  missing: string[];
  /** Field → why its value is wrong, one reason per field */
  errors: Record<string, string>;
};

/**
 * Checks a submitted form against the variables of the request type's documents.
 * `inputTypes` is each variable's inputType (a key without one counts as 'auto');
 * `profileHas` comes from profileFieldFlags.
 */
export function checkRequestForm(input: {
  templateKeys: string[];
  inputTypes: Record<string, string>;
  profileHas: Record<string, boolean>;
  formData: unknown;
}): RequestFormCheck {
  const errors: Record<string, string> = {};
  const setError = (key: string, message: string | null) => {
    if (message && !errors[key]) errors[key] = message;
  };

  const raw = input.formData ?? {};
  const formData: Record<string, string> = {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    setError('formData', 'Must be an object of field values');
  } else {
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === 'object' && value !== null) setError(key, NOT_TEXT);
      else formData[key] = value === null || value === undefined ? '' : String(value);
    }
  }

  const keys = new Set(input.templateKeys);
  const typeOf = (key: string) => input.inputTypes[key] ?? 'auto';
  const isStudentInput = (key: string) => keys.has(key) && typeOf(key) !== 'auto' && typeOf(key) !== 'staff';

  // With both leave dates on the form, the duration is counted from them,
  // whatever was sent
  if (isStudentInput('duration_days') && keys.has('leave_start') && keys.has('leave_end')
    && typeOf('leave_start') === 'date' && typeOf('leave_end') === 'date') {
    formData.duration_days = durationDays(formData.leave_start ?? '', formData.leave_end ?? '');
  }

  const missing = [...keys].filter(key => isStudentInput(key) && isBlank(formData[key]) && !errors[key]);

  for (const key of keys) {
    const value = formData[key];
    if (isBlank(value)) continue;
    const type = typeOf(key);
    if (type === 'number' && !/^\d+$/.test(value)) setError(key, NOT_NUMBER);
    if (type === 'date' && !isIsoDate(value)) setError(key, NOT_DATE);
    if (type === 'auto' && PROFILE_FALLBACK_CHECKS[key] && !input.profileHas[key]) {
      setError(key, PROFILE_FALLBACK_CHECKS[key](value));
    }
  }

  const checkOrder = (startKey: string, endKey: string, toIso: (v: string) => string) => {
    if (!keys.has(startKey) || !keys.has(endKey) || errors[startKey] || errors[endKey]) return;
    const s = parseIsoDate(toIso(formData[startKey] ?? ''));
    const e = parseIsoDate(toIso(formData[endKey] ?? ''));
    if (s !== null && e !== null && e < s) setError(endKey, END_BEFORE_START);
  };
  checkOrder('leave_start', 'leave_end', v => v);
  if (typeOf('study_start_th') === 'auto' && typeOf('study_end_th') === 'auto'
    && !input.profileHas.study_start_th && !input.profileHas.study_end_th) {
    checkOrder('study_start_th', 'study_end_th', thaiDateToIso);
  }

  return { formData, missing, errors };
}
