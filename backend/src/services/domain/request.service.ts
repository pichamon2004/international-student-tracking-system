import { RequestStatus } from '@prisma/client';
import prisma from '../../utils/prisma';
import * as requestRepository from '../../repositories/request.repository';
import * as advisorRepository from '../../repositories/advisor.repository';
import * as studentRepository from '../../repositories/student.repository';
import * as documentTemplateRepository from '../../repositories/documentTemplate.repository';
import * as templateVariableRepository from '../../repositories/templateVariable.repository';
import * as deanDelegationRepository from '../../repositories/deanDelegation.repository';
import * as requestEventRepository from '../../repositories/requestEvent.repository';
import * as generatedDocRepository from '../../repositories/generatedDoc.repository';
import * as deanDelegationService from './deanDelegation.service';
import * as generatedDocService from './generatedDoc.service';
import { createNotification, createNotifications } from '../notification.service';
import { sendEmail, frontendLink } from '../external/email.service';
import * as fileService from './file.service';
import { assertCanViewStudentRequests } from './requestAccess';
import { canSetStatus, canTransition } from './requestTransitions';
import { checkRequestForm, profileFieldFlags, type StudentProfileFields } from './requestFields';
import { escapeHtml } from '../../utils/htmlPdf';

type AttachmentRow = { fileId: number; file: { id: number; storageKey: string } };

/**
 * The attachments JSON the API has always returned, from request_attachments,
 * oldest first — plus attachmentFileIds in the same order, for downloading through
 * GET /files/:id/download (storage sends no CORS headers, so the browser can't fetch the URLs).
 */
export async function presentAttachments<T extends { attachmentFiles: AttachmentRow[] }>(row: T) {
  const { attachmentFiles, ...rest } = row;
  const urls = await Promise.all(attachmentFiles.map(a => fileService.urlFor(a.file)));
  return {
    ...rest,
    attachments: urls.length ? JSON.stringify(urls) : null,
    attachmentFileIds: attachmentFiles.map(a => a.fileId),
  };
}

export const getRequests = async (
  query: { status?: string; studentId?: string; advisorId?: string },
  userRole?: string,
  userId?: number
) => {
  let advisorWhereClause: object | undefined;

  if (userRole === 'DEAN') {
    advisorWhereClause = { status: 'FORWARDED_TO_DEAN' };
  } else if (userRole === 'VICE_DEAN' && userId !== undefined) {
    // A vice dean only ever sees dean-level requests while an active
    // delegation names them — otherwise they get nothing, not everyone's.
    const activeDelegation = await deanDelegationRepository.findActiveByDelegateId(userId);
    advisorWhereClause = activeDelegation
      ? { status: 'FORWARDED_TO_DEAN' }
      : { id: -1 };
  } else if (userRole === 'ADVISOR' && userId !== undefined) {
    const advisor = await advisorRepository.findStudentIdsByUserId(userId);
    const myStudentIds = advisor?.students.map((s) => s.id) ?? [];
    advisorWhereClause = { studentId: { in: myStudentIds } };
  } else if (userRole === 'STUDENT' && userId !== undefined) {
    // A student only ever lists their own requests, whatever studentId the query asks for
    const me = await studentRepository.findByUserId(userId);
    advisorWhereClause = { studentId: me?.id ?? -1 };
  }

  const requests = await requestRepository.findMany({
    ...(query.status    ? { status: query.status as RequestStatus }             : {}),
    ...(query.studentId ? { studentId: parseInt(query.studentId) }              : {}),
    ...(query.advisorId ? { student: { advisorId: parseInt(query.advisorId) } } : {}),
    ...advisorWhereClause,
  });
  return Promise.all(requests.map(r => presentAttachments(r)));
};

export const getRequestById = async (
  id: number,
  userRole?: string,
  userId?: number
) => {
  const request = await requestRepository.findById(id);
  if (!request) {
    throw Object.assign(new Error('Request not found'), { statusCode: 404 });
  }

  await assertCanViewStudentRequests(request.studentId, userRole, userId);

  const documentTemplates = request.requestTypeId
    ? await documentTemplateRepository.findByRequestTypeId(request.requestTypeId)
    : [];

  return {
    ...(await presentAttachments(request)),
    requestType: request.requestType
      ? { ...request.requestType, documentTemplates }
      : null,
  };
};

// The profile values built-in auto variables are filled from — only the
// student's own passport and visa, never a dependent's.
const findProfileFields = async (studentId: number): Promise<StudentProfileFields | null> => {
  const s = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      phone: true, enrollmentDate: true, expectedGraduation: true,
      advisor: { select: { titleEn: true, firstNameEn: true, middleNameEn: true, lastNameEn: true } },
      passports: { where: { isCurrent: true, dependentId: null }, select: { passportNumber: true }, take: 1 },
      visas: { where: { status: 'ACTIVE', dependentId: null }, select: { expiryDate: true }, take: 1 },
    },
  });
  if (!s) return null;
  return {
    phone: s.phone,
    enrollmentDate: s.enrollmentDate,
    expectedGraduation: s.expectedGraduation,
    advisor: s.advisor,
    currentPassportNumber: s.passports[0]?.passportNumber ?? null,
    activeVisaExpiry: s.visas[0]?.expiryDate ?? null,
  };
};

// The "Submit disabled until filled" check on the frontend is only a UI
// nicety — it can be bypassed (devtools, direct API calls), and the
// student-entered data that fills it is not trustworthy on its own. Re-check
// the form against the variables of the request type's document templates;
// returns the form data to store (values as text, duration_days counted).
const validateFormData = async (requestTypeId: number, studentId: number, rawFormData: unknown) => {
  const templates = await documentTemplateRepository.findByRequestTypeId(requestTypeId);
  const templateKeys = new Set<string>();
  for (const t of templates) {
    const vars: string[] = t.variables ? JSON.parse(t.variables) : [];
    for (const token of vars) {
      const key = token.replace(/[{}]/g, '');
      if (!key.startsWith('sig_')) templateKeys.add(key);
    }
  }

  const [varDefs, profile] = templateKeys.size > 0
    ? await Promise.all([templateVariableRepository.findAll(), findProfileFields(studentId)])
    : [[], null];
  const { formData, missing, errors } = checkRequestForm({
    templateKeys: [...templateKeys],
    inputTypes: Object.fromEntries(varDefs.map(v => [v.key, v.inputType])),
    profileHas: profileFieldFlags(profile),
    formData: rawFormData,
  });

  const invalid = Object.entries(errors);
  if (invalid.length > 0) {
    throw Object.assign(
      new Error(`Invalid fields: ${invalid.map(([key, reason]) => `${key} — ${reason}`).join('; ')}`),
      { statusCode: 400, code: 'INVALID_FIELDS' }
    );
  }
  if (missing.length > 0) {
    throw Object.assign(
      new Error(`Please fill in the required fields: ${missing.join(', ')}`),
      { statusCode: 400 }
    );
  }
  return formData;
};

// Loads a request and confirms it belongs to the calling student.
const findOwnRequest = async (requestId: number, userId?: number) => {
  const request = await requestRepository.findByIdWithStudent(requestId);
  if (!request) {
    throw Object.assign(new Error('Request not found'), { statusCode: 404 });
  }
  const student = userId !== undefined ? await studentRepository.findByUserId(userId) : null;
  if (!student || request.studentId !== student.id) {
    throw Object.assign(new Error('Access denied'), { statusCode: 403 });
  }
  return request;
};

// Statuses where the request is still moving through the workflow.
const OPEN_STATUSES: RequestStatus[] = [
  'PENDING', 'STAFF_APPROVED', 'FORWARDED_TO_ADVISOR', 'ADVISOR_APPROVED', 'FORWARDED_TO_DEAN',
];

const findActiveStaffUsers = () =>
  prisma.user.findMany({
    where: { isActive: true, userRoles: { some: { role: { code: 'STAFF' } } } },
    select: { id: true, email: true },
  });

export const createRequest = async (
  dto: {
    requestTypeId?: string | number;
    title: string;
    description?: string;
    formData?: unknown;
    studentId?: string | number;
  },
  userRole?: string,
  userId?: number
) => {
  if (!dto.title) {
    throw Object.assign(new Error('title is required'), { statusCode: 400 });
  }

  let studentId: number | undefined = dto.studentId !== undefined ? parseInt(String(dto.studentId)) : undefined;

  if (userRole === 'STUDENT' && userId !== undefined) {
    const student = await studentRepository.findByUserId(userId);
    if (!student) {
      throw Object.assign(new Error('Student profile not found'), { statusCode: 400 });
    }
    studentId = student.id;
  }

  if (!studentId) {
    throw Object.assign(new Error('studentId is required'), { statusCode: 400 });
  }

  const formData = dto.requestTypeId
    ? await validateFormData(parseInt(String(dto.requestTypeId)), studentId, dto.formData)
    : dto.formData;

  const created = await prisma.$transaction(async (tx) => {
    const request = await requestRepository.create({
      studentId: studentId!,
      requestTypeId: dto.requestTypeId ? parseInt(String(dto.requestTypeId)) : null,
      title: dto.title,
      description: dto.description,
      formData: dto.formData ? JSON.stringify(formData) : null,
    }, tx);
    await requestEventRepository.create({
      requestId: request.id,
      type: 'SUBMITTED',
      actorId: userId,
      actorRole: userRole ?? null,
      toStatus: request.status,
    }, tx);
    return request;
  });

  // Documents that need signing are ready as soon as the request exists. A
  // failure here doesn't undo the submission — the next approval retries it.
  if (userId !== undefined) {
    await generatedDocService.ensureSigningDocs(created.id, userId).catch(console.error);
  }
  return created;
};

const cancellationPendingError = () =>
  Object.assign(new Error('This request has a cancellation pending staff review'), { statusCode: 409 });

// Variables of the request type's documents that IR staff fill in at approval
// (inputType 'staff', e.g. the document number).
const staffFieldKeys = async (requestTypeId: number) => {
  const staffKeys = new Set(await generatedDocService.staffVariableKeys());
  if (staffKeys.size === 0) return [];
  const keys = new Set<string>();
  for (const t of await documentTemplateRepository.findByRequestTypeId(requestTypeId)) {
    if (t.isActive === false) continue;
    const vars: string[] = t.variables ? JSON.parse(t.variables) : [];
    for (const token of vars) {
      const key = token.replace(/[{}]/g, '');
      if (staffKeys.has(key)) keys.add(key);
    }
  }
  return [...keys];
};

// Staff approval must come with every staff-filled value; returns the JSON to
// store, or undefined when the request's documents have no such variable.
const resolveStaffData = async (
  existing: { requestTypeId: number | null; staffData: string | null },
  submitted: Record<string, string> | undefined
) => {
  if (!existing.requestTypeId) return undefined;
  const keys = await staffFieldKeys(existing.requestTypeId);
  if (keys.length === 0) return undefined;
  const previous: Record<string, string> = existing.staffData ? JSON.parse(existing.staffData) : {};
  const values: Record<string, string> = {};
  for (const key of keys) {
    const value = String(submitted?.[key] ?? previous[key] ?? '').trim();
    if (value) values[key] = value;
  }
  const missing = keys.filter(k => !values[k]);
  if (missing.length > 0) {
    throw Object.assign(
      new Error(`Fill in before approving: ${missing.join(', ')}`),
      { statusCode: 400, code: 'STAFF_FIELDS_REQUIRED' }
    );
  }
  return JSON.stringify({ ...previous, ...values });
};

// The signature box each approval stands for
const APPROVAL_SIGNING_ROLE: Record<string, string> = {
  STAFF_APPROVED:   'ir_staff',
  ADVISOR_APPROVED: 'advisor',
  DEAN_APPROVED:    'dean',
};

export const updateRequestStatus = async (
  requestId: number,
  dto: { status: string; comment?: string; staffData?: Record<string, string> },
  userRole?: string,
  userId?: number,
  files?: Express.Multer.File[]
) => {
  if (userId === undefined || !userRole) {
    throw Object.assign(new Error('Unauthorized'), { statusCode: 401 });
  }

  const existing = await requestRepository.findByIdWithStudent(requestId);
  if (!existing) {
    throw Object.assign(new Error('Request not found'), { statusCode: 404 });
  }

  // Who may act, then whether the request is at the step they act on — all
  // before any document, signature, upload or notification is touched.
  if (!canSetStatus(userRole, dto.status)) {
    throw Object.assign(new Error('Your role cannot set this status'), { statusCode: 403 });
  }
  await assertCanViewStudentRequests(existing.studentId, userRole, userId);
  if (dto.status === 'DEAN_APPROVED' || dto.status === 'DEAN_REJECTED') {
    await deanDelegationService.assertCanActAsDean(userId, userRole);
  }
  if (existing.status === 'CANCEL_REQUESTED') throw cancellationPendingError();
  if (!canTransition(existing.status, dto.status, userRole)) {
    throw Object.assign(
      new Error(`This request can't move from ${existing.status} to ${dto.status}. Refresh the page and try again.`),
      { statusCode: 409 }
    );
  }

  if (dto.status === 'FORWARDED_TO_ADVISOR') {
    const advisor = existing.student.advisor;
    if (!advisor) {
      throw Object.assign(
        new Error('This student has no advisor yet. Assign an advisor before sending the request.'),
        { statusCode: 400, code: 'NO_ADVISOR' }
      );
    }
    if (!advisor.isActive || !advisor.user.isActive) {
      throw Object.assign(
        new Error("This student's advisor account is suspended. Assign an active advisor before sending the request."),
        { statusCode: 400, code: 'ADVISOR_INACTIVE' }
      );
    }
  }

  const staffData = dto.status === 'STAFF_APPROVED' ? await resolveStaffData(existing, dto.staffData) : undefined;

  const signingRole = APPROVAL_SIGNING_ROLE[dto.status];
  if (signingRole && userId !== undefined) {
    await generatedDocService.assertSignedBeforeApproval(requestId, signingRole, userId);
  }

  let attachedFileIds: number[] = [];
  if (files && files.length > 0) {
    if (userId === undefined) throw Object.assign(new Error('Unauthorized'), { statusCode: 401 });
    attachedFileIds = await Promise.all(
      files.map((f) =>
        fileService.store(f.buffer, {
          originalName: f.originalname, purpose: 'REQUEST_ATTACHMENT', uploadedById: userId, ownerStudentId: existing.studentId,
        }).then((r) => r.file.id)
      )
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const request = await requestRepository.updateStatus(requestId, {
      status: dto.status as RequestStatus,
      staffData,
    }, tx);
    const event = await requestEventRepository.create({
      requestId,
      type: 'STATUS_CHANGED',
      actorId: userId,
      actorRole: userRole ?? null,
      fromStatus: existing.status,
      toStatus: request.status,
      comment: dto.comment,
    }, tx);
    // Added alongside whatever earlier approvers attached — nothing is replaced
    if (attachedFileIds.length) {
      await requestRepository.addAttachments(requestId, event.id, attachedFileIds, userId!, tx);
      return tx.request.findUniqueOrThrow({ where: { id: requestId }, include: { attachmentFiles: requestRepository.ATTACHMENT_FILES } });
    }
    return request;
  });

  // The documents were rendered with a blank document number — print it in
  if (staffData !== undefined && userId !== undefined) {
    await generatedDocService.rerenderRequestDocs(requestId, userId).catch(console.error);
  }

  // Templates using the "approval" signing method get the approver's name
  // printed into their signature box as soon as they approve.
  if (signingRole && userId !== undefined) {
    await generatedDocService
      .recordApprovalSignature(requestId, signingRole, userId)
      .catch(console.error);
  }

  const statusLabels: Record<string, string> = {
    ADVISOR_APPROVED:     'approved by your advisor',
    ADVISOR_REJECTED:     'rejected by your advisor',
    STAFF_APPROVED:       'approved by staff',
    STAFF_REJECTED:       'rejected by staff',
    FORWARDED_TO_ADVISOR: 'forwarded to your advisor',
    FORWARDED_TO_DEAN:    'forwarded to the dean',
    DEAN_APPROVED:        'approved by the dean',
    DEAN_REJECTED:        'rejected by the dean',
    CANCELLED:            'cancelled',
  };
  const label = statusLabels[dto.status];

  if (label) {
    createNotification({
      userId: existing.student.userId,
      type: 'REQUEST_UPDATE',
      title: 'Request Status Updated',
      message: `Your request "${existing.title}" has been ${label}.`,
      link: `/student/request/${requestId}`,
    }).catch(console.error);

    if (existing.student.email) {
      const studentName =
        [existing.student.firstNameEn, existing.student.lastNameEn].filter(Boolean).join(' ') || 'Student';
      sendEmail(
        existing.student.email,
        `Request Status Updated — ${existing.title}`,
        `<p>Dear ${escapeHtml(studentName)},</p>
         <p>Your request <strong>"${escapeHtml(existing.title)}"</strong> has been <strong>${label}</strong>.</p>
         ${dto.comment ? `<p>Comment: ${escapeHtml(dto.comment)}</p>` : ''}
         <p>Please log in to the IST system to view the details.</p>`
      ).catch(console.error);
    }
  }

  // The next approver hears about it too. A failure here is only logged — the
  // status change has already been saved.
  if (dto.status === 'FORWARDED_TO_ADVISOR' || dto.status === 'FORWARDED_TO_DEAN') {
    notifyNextApprover(existing, dto.status, dto.comment).catch(console.error);
  }

  return presentAttachments(updated);
};

type RequestWithStudent = NonNullable<Awaited<ReturnType<typeof requestRepository.findByIdWithStudent>>>;

const notifyNextApprover = async (
  request: RequestWithStudent,
  status: 'FORWARDED_TO_ADVISOR' | 'FORWARDED_TO_DEAN',
  comment?: string
) => {
  let recipient: { userId: number; email: string | null };
  let roleLabel: string;
  let path: string;

  if (status === 'FORWARDED_TO_ADVISOR') {
    const advisor = request.student.advisor;
    if (!advisor) return; // checked before the status changed
    recipient = { userId: advisor.userId, email: advisor.user.email };
    roleLabel = 'Advisor';
    path = `/advisor/request/${request.id}`;
  } else {
    const signatory = await deanDelegationService.getActiveSignatory().catch((err: unknown) => {
      console.warn(`[Request ${request.id}] Forwarded to dean, but no dean or acting delegate was found:`,
        err instanceof Error ? err.message : err);
      return null;
    });
    if (!signatory) return;
    const user = await prisma.user.findUnique({ where: { id: signatory.id }, select: { email: true } });
    recipient = { userId: signatory.id, email: user?.email ?? null };
    roleLabel = signatory.isDelegated ? `${signatory.position ?? 'Vice Dean'} (acting for the Dean)` : 'Dean';
    path = `/dean/request/${request.id}`;
  }

  const studentName = [request.student.firstNameEn, request.student.lastNameEn].filter(Boolean).join(' ') || 'A student';
  const message = `The request "${request.title}" from ${studentName} is waiting for your review.`;

  await createNotification({
    userId: recipient.userId,
    type: 'REQUEST_UPDATE',
    title: 'Request Awaiting Your Review',
    message,
    link: path,
  }).catch(console.error);

  if (!recipient.email) {
    console.warn(`[Request ${request.id}] ${roleLabel} has no email address — notified in the system only`);
    return;
  }
  const url = frontendLink(path);
  await sendEmail(
    recipient.email,
    `[IST] Request Awaiting Your Review — ${request.title}`,
    `<p>Dear ${escapeHtml(roleLabel)},</p>
     <p>${escapeHtml(message)}</p>
     ${comment ? `<p>Comment from staff: ${escapeHtml(comment)}</p>` : ''}
     ${url
       ? `<p><a href="${url}">Open the request</a></p>`
       : '<p>Please log in to the IST system to review it.</p>'}`
  );
};

// ── follow-up reminder ──────────────────────────────────────────────

export const followUp = async (requestId: number) => {
  const request = await prisma.request.findUnique({
    where: { id: requestId },
    include: {
      student: {
        select: {
          firstNameEn: true,
          lastNameEn: true,
          advisor: { select: { userId: true, user: { select: { email: true } } } },
        },
      },
    },
  });
  if (!request) {
    throw Object.assign(new Error('Request not found'), { statusCode: 404 });
  }

  const studentName = [request.student.firstNameEn, request.student.lastNameEn].filter(Boolean).join(' ') || 'A student';
  const message = `Reminder: the request "${request.title}" for ${studentName} has been pending in the same status for a while and needs your attention.`;

  let recipients: { userId: number; email: string | null }[] = [];
  let roleLabel = 'Staff';
  let linkBase = '/staff/request';

  // A pending cancellation freezes the workflow until staff decide on it,
  // so staff are the ones holding things up regardless of the status.
  const cancellationPending = request.status === 'CANCEL_REQUESTED';

  if (!cancellationPending && request.status === 'FORWARDED_TO_ADVISOR' && request.student.advisor?.userId) {
    recipients = [{ userId: request.student.advisor.userId, email: request.student.advisor.user?.email ?? null }];
    roleLabel = 'Advisor';
    linkBase = '/advisor/request';
  } else if (!cancellationPending && request.status === 'FORWARDED_TO_DEAN') {
    const signatory = await deanDelegationService.getActiveSignatory();
    const deanUser = await prisma.user.findUnique({ where: { id: signatory.id }, select: { email: true } });
    recipients = [{ userId: signatory.id, email: deanUser?.email ?? null }];
    roleLabel = signatory.isDelegated ? `${signatory.position ?? 'Vice Dean'} (acting for the Dean)` : 'Dean';
    linkBase = '/dean/request';
  } else {
    // PENDING, STAFF_APPROVED, ADVISOR_APPROVED (awaiting staff to forward it) → whole staff pool
    const staffUsers = await findActiveStaffUsers();
    recipients = staffUsers.map(u => ({ userId: u.id, email: u.email }));
    roleLabel = 'Staff';
    linkBase = '/staff/request';
  }

  if (recipients.length === 0) {
    throw Object.assign(
      new Error("No responsible person found for this request's current status"),
      { statusCode: 404 }
    );
  }

  const link = `${linkBase}/${requestId}`;

  await createNotifications(recipients.map(r => r.userId), {
    type: 'REQUEST_UPDATE',
    title: 'Follow-up: Request Needs Attention',
    message,
    link,
  });

  const url = frontendLink(link);
  const results = await Promise.all(
    recipients
      .filter((r): r is { userId: number; email: string } => !!r.email)
      .map(r => sendEmail(
        r.email,
        `[IST] Follow-up Reminder — ${request.title}`,
        `<p>Dear ${escapeHtml(roleLabel)},</p>
         <p>${escapeHtml(message)}</p>
         ${url
           ? `<p><a href="${url}">Open the request</a></p>`
           : '<p>Please log in to the IST system to take action.</p>'}`
      ))
  );
  // Any email that should have gone out but didn't — the in-system notification still did
  const emailFailed = results.some(r => !r.ok);

  return { roleLabel, notifiedCount: recipients.length, emailFailed };
};

// ── student edit ────────────────────────────────────────────────────

export const updateRequest = async (
  requestId: number,
  dto: { description?: string; formData?: unknown },
  userId?: number
) => {
  const existing = await findOwnRequest(requestId, userId);

  if (existing.status !== 'PENDING') {
    throw Object.assign(
      new Error('This request is already being processed and can no longer be edited'),
      { statusCode: 409 }
    );
  }
  // Checked before anything is written, so a rejected edit keeps the stored
  // form data and the generated PDF
  const formData = existing.requestTypeId
    ? await validateFormData(existing.requestTypeId, existing.studentId, dto.formData)
    : dto.formData;

  const updated = await prisma.$transaction(async (tx) => {
    const request = await requestRepository.updateContent(requestId, {
      description: dto.description,
      formData: dto.formData ? JSON.stringify(formData) : null,
    }, tx);
    await requestEventRepository.create({
      requestId, type: 'EDITED', actorId: userId, actorRole: 'STUDENT',
    }, tx);
    return request;
  });

  // Any generated PDF (and the signatures on it) was built from the old form
  // data — drop it and build the new version, for the student to re-sign.
  await generatedDocRepository.deleteByRequestId(requestId);
  if (userId !== undefined) {
    await generatedDocService.ensureSigningDocs(requestId, userId).catch(console.error);
  }

  return updated;
};

// ── cancellation ────────────────────────────────────────────────────

export const requestCancel = async (requestId: number, reason: string, userId?: number) => {
  if (!reason || !reason.trim()) {
    throw Object.assign(new Error('reason is required'), { statusCode: 400 });
  }

  const existing = await findOwnRequest(requestId, userId);

  if (existing.status === 'CANCEL_REQUESTED') {
    throw Object.assign(
      new Error('A cancellation request is already pending for this request'),
      { statusCode: 409 }
    );
  }
  if (!OPEN_STATUSES.includes(existing.status)) {
    throw Object.assign(new Error('This request is already closed'), { statusCode: 409 });
  }

  // The event's fromStatus remembers where to resume if staff reject it
  await prisma.$transaction(async (tx) => {
    await requestRepository.updateStatus(requestId, { status: 'CANCEL_REQUESTED' }, tx);
    await requestEventRepository.create({
      requestId,
      type: 'STATUS_CHANGED',
      actorId: userId,
      actorRole: 'STUDENT',
      fromStatus: existing.status,
      toStatus: 'CANCEL_REQUESTED',
      comment: reason,
    }, tx);
  });

  const studentName =
    [existing.student.firstNameEn, existing.student.lastNameEn].filter(Boolean).join(' ') || 'A student';
  const message = `${studentName} asked to cancel the request "${existing.title}". Reason: ${reason.trim()}`;
  const link = `/staff/request/${requestId}`;

  findActiveStaffUsers()
    .then(async (staff) => {
      await createNotifications(staff.map(u => u.id), {
        type: 'REQUEST_UPDATE',
        title: 'Cancellation Requested',
        message,
        link,
      });
      await Promise.all(
        staff
          .filter((u): u is { id: number; email: string } => !!u.email)
          .map(u => sendEmail(
            u.email,
            `[IST] Cancellation Requested — ${existing.title}`,
            `<p>Dear Staff,</p>
             <p>${escapeHtml(message)}</p>
             <p>Please log in to the IST system to approve or reject the cancellation.</p>`
          ))
      );
    })
    .catch(console.error);

  const after = await requestRepository.findById(requestId);
  return after && presentAttachments(after);
};

export const reviewCancel = async (
  requestId: number,
  dto: { approve: boolean; note?: string },
  staffUserId?: number
) => {
  if (staffUserId === undefined) {
    throw Object.assign(new Error('Unauthorized'), { statusCode: 401 });
  }

  const existing = await requestRepository.findByIdWithStudent(requestId);
  if (!existing) {
    throw Object.assign(new Error('Request not found'), { statusCode: 404 });
  }
  if (existing.status !== 'CANCEL_REQUESTED') {
    throw Object.assign(new Error('No pending cancellation for this request'), { statusCode: 404 });
  }

  await prisma.$transaction(async (tx) => {
    // Rejected → resume from the status the request had before the student asked
    const cancelEvent = await requestEventRepository.findLatestCancelRequest(requestId, tx);
    const nextStatus: RequestStatus = dto.approve ? 'CANCELLED' : (cancelEvent?.fromStatus ?? 'PENDING');
    await requestRepository.updateStatus(requestId, { status: nextStatus }, tx);
    await requestEventRepository.create({
      requestId,
      type: 'STATUS_CHANGED',
      actorId: staffUserId,
      actorRole: 'STAFF',
      fromStatus: 'CANCEL_REQUESTED',
      toStatus: nextStatus,
      comment: dto.note,
    }, tx);
  });

  const label = dto.approve ? 'approved' : 'rejected';
  createNotification({
    userId: existing.student.userId,
    type: 'REQUEST_UPDATE',
    title: `Cancellation ${dto.approve ? 'Approved' : 'Rejected'}`,
    message: `Your cancellation request for "${existing.title}" has been ${label}.`,
    link: `/student/request/${requestId}`,
  }).catch(console.error);

  if (existing.student.email) {
    const studentName =
      [existing.student.firstNameEn, existing.student.lastNameEn].filter(Boolean).join(' ') || 'Student';
    sendEmail(
      existing.student.email,
      `Cancellation ${dto.approve ? 'Approved' : 'Rejected'} — ${existing.title}`,
      `<p>Dear ${escapeHtml(studentName)},</p>
       <p>Your cancellation request for <strong>"${escapeHtml(existing.title)}"</strong> has been <strong>${label}</strong>.</p>
       ${dto.note ? `<p>Comment: ${escapeHtml(dto.note)}</p>` : ''}
       ${dto.approve ? '' : '<p>Your request will continue through the normal approval process.</p>'}
       <p>Please log in to the IST system to view the details.</p>`
    ).catch(console.error);
  }

  const after = await requestRepository.findById(requestId);
  return after && presentAttachments(after);
};
