import { body } from 'express-validator';
import { Request, Response, NextFunction } from 'express';
import { validate } from './validate.middleware';
import {
  validateName, validatePhone, validateEmail, validateStudentId,
  validatePassportNo, validateDocId, validateAnyDate, validatePastDate,
  validateExpiryAfterIssue,
} from '../utils/validators';
import prisma from '../utils/prisma';

function check(err: string | null): void {
  if (err) throw new Error(err);
}

/** Optional field: skip if undefined; allow null/"" (clearing); reject non-string; validate non-empty strings. */
function optVal(field: string, validator: (v: unknown) => string | null) {
  return body(field).optional().custom(v => {
    if (v === null || v === '') return true;
    if (typeof v !== 'string') throw new Error('Must be a text value');
    check(validator(v));
    return true;
  });
}

/** Required string field: reject missing/whitespace-only/non-string; run format validator. */
function reqVal(field: string, validator: (v: unknown) => string | null, msg?: string) {
  return body(field)
    .notEmpty({ ignore_whitespace: true }).withMessage(msg ?? `${field} is required`)
    .bail()
    .custom(v => {
      if (typeof v !== 'string') throw new Error('Must be a text value');
      check(validator(v));
      return true;
    });
}

/** Required string field with no format check beyond being a non-empty string. */
function reqText(field: string, msg?: string) {
  return body(field)
    .notEmpty({ ignore_whitespace: true }).withMessage(msg ?? `${field} is required`)
    .bail()
    .custom(v => {
      if (typeof v !== 'string') throw new Error('Must be a text value');
      return true;
    });
}

/** Present-but-non-empty: skip when field is absent; reject null / '' / whitespace; validate non-empty strings. */
function reqIfPresent(field: string, validator: (v: unknown) => string | null) {
  return body(field).optional().custom(v => {
    if (v === null || typeof v !== 'string' || !v.trim()) throw new Error(`${field} must not be blank`);
    check(validator(v));
    return true;
  });
}

/** Cross-field: expiryField must be after issueField when both are present. */
function expiryAfterIssue(expiryField: string, issueField: string, msg?: string) {
  return body(expiryField).optional().custom((expiry, { req }) => {
    if (!expiry) return true;
    const issue = (req as Request & { body: Record<string, unknown> }).body?.[issueField];
    const err = validateExpiryAfterIssue(issue, expiry);
    if (err) throw new Error(msg ?? err);
    return true;
  });
}

/* ── Student ──────────────────────────────────────────────────── */

export const studentCreateSchema = validate([
  reqVal('firstNameEn', validateName),
  reqVal('lastNameEn', validateName),
  optVal('middleNameEn', validateName),
  optVal('email', validateEmail),
  optVal('studentId', validateStudentId),
  optVal('dateOfBirth', validatePastDate),
  optVal('phone', validatePhone),
]);

export const studentUpdateSchema = validate([
  optVal('firstNameEn', validateName),
  optVal('lastNameEn', validateName),
  optVal('middleNameEn', validateName),
  optVal('email', validateEmail),
  optVal('studentId', validateStudentId),
  optVal('dateOfBirth', validatePastDate),
  optVal('phone', validatePhone),
  optVal('emergencyEmail', validateEmail),
  optVal('emergencyPhone', validatePhone),
  optVal('enrollmentDate', validateAnyDate),
  optVal('expectedGraduation', validateAnyDate),
  expiryAfterIssue('expectedGraduation', 'enrollmentDate', 'Expected graduation must be after the enrollment date'),
]);

/* ── Passport ─────────────────────────────────────────────────── */

export const passportCreateSchema = validate([
  reqVal('passportNumber', validatePassportNo),
  reqText('issuingCountry'),
  reqVal('issueDate', (v) => validatePastDate(v)),
  reqVal('expiryDate', validateAnyDate),
  expiryAfterIssue('expiryDate', 'issueDate'),
]);

export const passportUpdateSchema = validate([
  optVal('passportNumber', validatePassportNo),
  optVal('issueDate', (v) => validatePastDate(v)),
  optVal('expiryDate', validateAnyDate),
  expiryAfterIssue('expiryDate', 'issueDate'),
]);

/* ── Visa ─────────────────────────────────────────────────────── */

export const visaCreateSchema = validate([
  reqText('visaType'),
  reqText('issuingCountry'),
  reqVal('issueDate', validateAnyDate),
  reqVal('expiryDate', validateAnyDate),
  expiryAfterIssue('expiryDate', 'issueDate'),
  optVal('visaNumber', validateDocId),
]);

export const visaUpdateSchema = validate([
  optVal('visaNumber', validateDocId),
  optVal('issueDate', validateAnyDate),
  optVal('expiryDate', validateAnyDate),
  expiryAfterIssue('expiryDate', 'issueDate'),
]);

/* ── Health Insurance ─────────────────────────────────────────── */

export const healthInsuranceCreateSchema = validate([
  reqText('provider'),
  reqVal('startDate', validateAnyDate),
  reqVal('expiryDate', validateAnyDate),
  expiryAfterIssue('expiryDate', 'startDate'),
  optVal('policyNumber', validateDocId),
]);

export const healthInsuranceUpdateSchema = validate([
  optVal('startDate', validateAnyDate),
  optVal('expiryDate', validateAnyDate),
  expiryAfterIssue('expiryDate', 'startDate'),
  optVal('policyNumber', validateDocId),
]);

/* ── Dependent ────────────────────────────────────────────────── */

/** undefined / null / '' all count as "not given" */
const nonEmpty = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

export const dependentCreateSchema = validate([
  reqVal('firstName', validateName),
  reqVal('lastName', validateName),
  reqText('relationship'),
  reqText('nationality'),
  reqVal('dateOfBirth', validatePastDate),
  body('gender')
    .notEmpty({ ignore_whitespace: true }).withMessage('gender is required')
    .bail()
    .custom(v => {
      if (typeof v !== 'string') throw new Error('Must be a text value');
      if (!['MALE', 'FEMALE', 'OTHER'].includes(v)) throw new Error('gender must be MALE, FEMALE or OTHER');
      return true;
    }),
  optVal('title', validateName),
  optVal('middleName', validateName),
  optVal('email', validateEmail),
  optVal('phone', validatePhone),
  optVal('passportNumber', validatePassportNo),
  optVal('passportExpiry', validateAnyDate),
  optVal('visaExpiry', validateAnyDate),
  // Cross-field: passport number or image → expiry required
  body('passportExpiry').custom((expiry, { req }) => {
    const b = (req as Request).body as Record<string, unknown>;
    if ((nonEmpty(b.passportNumber) || nonEmpty(b.passportImageUrl)) && !nonEmpty(expiry)) {
      throw new Error('passportExpiry is required when passport data is provided');
    }
    return true;
  }),
  // Cross-field: any visa field (not just status) → both type and expiry required
  body('visaType').custom((visaType, { req }) => {
    const b = (req as Request).body as Record<string, unknown>;
    const hasOther = nonEmpty(b.visaExpiry) || nonEmpty(b.visaImageUrl) ||
      nonEmpty(b.arrivalImageUrl) || nonEmpty(b.departedImageUrl);
    if (hasOther && !nonEmpty(visaType)) {
      throw new Error('visaType is required when visa data is provided');
    }
    return true;
  }),
  body('visaExpiry').custom((visaExpiry, { req }) => {
    const b = (req as Request).body as Record<string, unknown>;
    const hasOther = nonEmpty(b.visaType) || nonEmpty(b.visaImageUrl) ||
      nonEmpty(b.arrivalImageUrl) || nonEmpty(b.departedImageUrl);
    if (hasOther && !nonEmpty(visaExpiry)) {
      throw new Error('visaExpiry is required when visa data is provided');
    }
    return true;
  }),
]);

export const dependentUpdateSchema = validate([
  reqIfPresent('firstName', validateName),
  reqIfPresent('lastName', validateName),
  optVal('title', validateName),
  optVal('middleName', validateName),
  optVal('email', validateEmail),
  optVal('phone', validatePhone),
  optVal('dateOfBirth', validatePastDate),
  optVal('passportNumber', validatePassportNo),
  optVal('passportExpiry', validateAnyDate),
  optVal('visaExpiry', validateAnyDate),
]);

/* ── Advisor ──────────────────────────────────────────────────── */

export const advisorCreateSchema = validate([
  reqVal('email', validateEmail),
  reqVal('firstNameEn', validateName),
  reqVal('lastNameEn', validateName),
  optVal('middleNameEn', validateName),
  optVal('phone', validatePhone),
  optVal('workPermitNumber', validateDocId),
  optVal('workPermitIssue', validateAnyDate),
  optVal('workPermitExpiry', validateAnyDate),
  expiryAfterIssue('workPermitExpiry', 'workPermitIssue'),
]);

export const advisorUpdateSchema = validate([
  optVal('email', validateEmail),
  optVal('firstNameEn', validateName),
  optVal('lastNameEn', validateName),
  optVal('middleNameEn', validateName),
  optVal('phone', validatePhone),
  optVal('workPermitNumber', validateDocId),
  optVal('workPermitIssue', validateAnyDate),
  optVal('workPermitExpiry', validateAnyDate),
  expiryAfterIssue('workPermitExpiry', 'workPermitIssue'),
]);

/* ── User ─────────────────────────────────────────────────────── */

export const userCreateSchema = validate([
  reqVal('email', validateEmail),
  reqVal('name', validateName),
  reqText('role'),
]);

export const userUpdateSchema = validate([
  optVal('email', validateEmail),
  body('name').optional().custom(async (name, { req }) => {
    if (name === null || name === '') return true;
    const userId = parseInt((req as Request & { params: Record<string, string> }).params?.id ?? '0');
    if (userId > 0) {
      const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true },
      });
      if (existing && String(name).trim() === existing.name) return true;
    }
    check(validateName(name));
    return true;
  }),
]);

/* ── Normalize passport number ────────────────────────────────── */

export const normalizePassportNumber = (req: Request, _res: Response, next: NextFunction): void => {
  if (typeof req.body?.passportNumber === 'string') {
    req.body.passportNumber = req.body.passportNumber.trim().toUpperCase();
  }
  next();
};
