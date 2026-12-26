import { Response } from 'express';
import { AuthRequest } from '../types';
import * as advisorService from '../services/domain/advisor.service';
import { UpdateAdvisorDto } from '../repositories/advisor.repository';
import { validateName, validateEmail, validatePhone, toStr } from '../utils/validators';

function validateAdvisorImportRow(row: Record<string, unknown>): string | null {
  const email = toStr(row.email);
  if (!email) return 'email is required';
  const emailErr = validateEmail(row.email);
  if (emailErr) return `email: ${emailErr}`;

  const firstName = toStr(row.firstNameEn);
  if (!firstName) return 'firstNameEn is required';
  const firstErr = validateName(row.firstNameEn);
  if (firstErr) return `firstNameEn: ${firstErr}`;

  const lastName = toStr(row.lastNameEn);
  if (!lastName) return 'lastNameEn is required';
  const lastErr = validateName(row.lastNameEn);
  if (lastErr) return `lastNameEn: ${lastErr}`;

  if (row.phone !== undefined && row.phone !== null && toStr(row.phone) !== '') {
    const phoneErr = validatePhone(row.phone);
    if (phoneErr) return `phone: ${phoneErr}`;
  }

  return null;
}

export const getAdvisors = async (_req: AuthRequest, res: Response): Promise<void> => {
  const advisors = await advisorService.getAdvisors();
  res.json({ success: true, data: advisors });
};

export const getDeans = async (_req: AuthRequest, res: Response): Promise<void> => {
  const deans = await advisorService.getDeans();
  res.json({ success: true, data: deans });
};

export const getAdvisorById = async (req: AuthRequest, res: Response): Promise<void> => {
  const advisor = await advisorService.getAdvisorById(parseInt(req.params.id));
  res.json({ success: true, data: advisor });
};

export const getMyProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  const profile = await advisorService.getMyProfile(req.user!.userId);
  res.json({ success: true, data: profile });
};

export const createAdvisor = async (req: AuthRequest, res: Response): Promise<void> => {
  const { email, titleEn, firstNameEn, middleNameEn, lastNameEn, phone, nationality, position } = req.body;
  const advisor = await advisorService.createAdvisor({
    email, titleEn, firstNameEn, middleNameEn, lastNameEn, phone, nationality, position,
  });
  res.status(201).json({ success: true, data: advisor });
};

export const updateMyProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  const {
    titleEn, firstNameEn, middleNameEn, lastNameEn, phone, nationality,
    workPermitNumber, workPermitIssue, workPermitExpiry,
  } = req.body;

  const dto: UpdateAdvisorDto = {
    titleEn, firstNameEn, middleNameEn, lastNameEn, phone, nationality,
    workPermitNumber,
    workPermitIssue:  workPermitIssue  ? new Date(workPermitIssue)  : undefined,
    workPermitExpiry: workPermitExpiry ? new Date(workPermitExpiry) : undefined,
  };

  const advisor = await advisorService.updateMyProfile(req.user!.userId, dto);
  res.json({ success: true, data: advisor });
};

export const updateAdvisorById = async (req: AuthRequest, res: Response): Promise<void> => {
  const {
    titleEn, firstNameEn, middleNameEn, lastNameEn, phone, nationality, position, email,
    isActive, workPermitNumber, workPermitIssue, workPermitExpiry, workPermitFileUrl,
  } = req.body;

  // Only staff set the administrative position (it grants the VICE_DEAN role),
  // so updateMyProfile above deliberately leaves it out.
  const dto = {
    titleEn, firstNameEn, middleNameEn, lastNameEn, phone, nationality, position, email,
    isActive, workPermitNumber, workPermitFileUrl,
    workPermitIssue:  workPermitIssue  ? new Date(workPermitIssue)  : undefined,
    workPermitExpiry: workPermitExpiry ? new Date(workPermitExpiry) : undefined,
  };

  const advisor = await advisorService.updateAdvisorById(parseInt(req.params.id), dto, req.user!);
  res.json({ success: true, data: advisor });
};

export const uploadPhoto = async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ success: false, message: 'No image file provided' });
    return;
  }
  const result = await advisorService.uploadPhoto(req.user!.userId, req.file);
  res.json({ success: true, data: result });
};

// POST /api/advisors/:id/photo — staff upload for an advisor
export const uploadPhotoForAdvisor = async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ success: false, message: 'No image file provided' });
    return;
  }
  const result = await advisorService.uploadPhotoForAdvisor(parseInt(req.params.id), req.file, req.user!.userId);
  res.json({ success: true, data: result });
};

export const importAdvisors = async (req: AuthRequest, res: Response): Promise<void> => {
  const { rows } = req.body as { rows: Array<unknown> };

  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ success: false, message: 'rows array is required' });
    return;
  }

  const summary: Array<{ row: number; email: string; success: boolean; error?: string }> = [];
  let successCount = 0;
  let failCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const rowNum = i + 1;

    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      summary.push({ row: rowNum, email: '', success: false, error: 'Row must be an object' });
      failCount++;
      continue;
    }

    const row = raw as Record<string, unknown>;
    const email = toStr(row.email);

    const validationError = validateAdvisorImportRow(row);
    if (validationError) {
      summary.push({ row: rowNum, email, success: false, error: validationError });
      failCount++;
      continue;
    }

    try {
      await advisorService.createAdvisor({
        email,
        titleEn: toStr(row.titleEn) || undefined,
        firstNameEn: toStr(row.firstNameEn),
        lastNameEn: toStr(row.lastNameEn),
        nationality: toStr(row.nationality) || undefined,
        phone: toStr(row.phone) || undefined,
        position: toStr(row.position) || undefined,
      });
      summary.push({ row: rowNum, email, success: true });
      successCount++;
    } catch (e) {
      summary.push({ row: rowNum, email, success: false, error: (e as Error).message });
      failCount++;
    }
  }

  res.json({ success: true, data: { summary, successCount, failCount } });
};
