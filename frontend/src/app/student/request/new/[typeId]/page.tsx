'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { clsx } from 'clsx';
import {
  RiArrowLeftLine, RiCheckLine, RiFileTextLine, RiPrinterLine,
  RiAlertLine, RiCheckboxCircleLine, RiSparklingLine,
  RiUser3Line, RiBookOpenLine, RiPlaneLine, RiSendPlaneLine,
  RiEyeLine, RiEditLine, RiInformationLine, RiCloseLine,
} from 'react-icons/ri';
import {
  type DocTemplate,
  type StudentProfile,
} from '@/lib/mockRequestData';
import { requestTypeApi, requestApi, studentMeApi, userApi, deanApi, templateVariableApi, generatedDocApi, hasOptions, STAFF_FIELD_PLACEHOLDER, type ApiTemplateVariable, type SelectOption, type ApiGeneratedDoc } from '@/lib/api';
import toast from 'react-hot-toast';
import DateSelect from '@/components/ui/DateSelect';
import CustomSelect from '@/components/ui/CustomSelect';
import SignatureModal from '@/components/SignatureModal';
import { advisorFullName } from '@/lib/names';
import {
  thaiDate, isBlank, isIsoDate, isoToThaiDate, thaiDateToIso,
  durationDays, dateOrderError, digitsOnly, validateRequestField,
} from '@/lib/requestFields';

/* ─── Variable labels ────────────────────────────────────────── */
const VARIABLE_LABELS: Record<string, string> = {
  student_name:     'Student Full Name',
  student_id:       'Student ID',
  student_title:    'Title (Mr./Mrs./Miss)',
  thai_tel:         'Thai Tel. No.',
  email:            'Email Address',
  education_level:  'Education Level',
  funding_type:     'Funding Type',
  scholarship_name: 'Scholarship Name',
  program:          'Program',
  destination:      'Destination (City & Country)',
  purpose:          'Purpose of Travel',
  duration_days:    'Duration (days/months)',
  leave_start:      'Leave Start Date',
  leave_end:        'Leave Return Date',
  visa_expiry:      'Visa Expiry Date',
  advisor_name:     'Advisor Name',
  date:             'Document Date',
};

function varLabel(tokenOrKey: string): string {
  const key = tokenOrKey.replace(/^\{\{|\}\}$/g, '');
  return VARIABLE_LABELS[key] ?? key.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function extractVarTokens(body: string): string[] {
  if (body.includes('data-var=')) {
    return Array.from(new Set(
      Array.from(body.matchAll(/data-var="(\{\{[^"]+\}\})"/g)).map(m => m[1])
    ));
  }
  if (body.includes('{{')) {
    return Array.from(new Set(
      Array.from(body.matchAll(/\{\{(\w+)\}\}/g)).map(m => `{{${m[1]}}}`)
    ));
  }
  // Old chip format: <span ...>Label</span> without data-var
  const tokens: string[] = [];
  const spanTexts = Array.from(body.matchAll(/<span[^>]*>([^<]+)<\/span>/g)).map(m => m[1].trim());
  for (const text of spanTexts) {
    const key = CHIP_LABEL_TO_KEY[text];
    if (key) tokens.push(`{{${key}}}`);
  }
  return Array.from(new Set(tokens));
}

function buildBaseVarMap(profile: StudentProfile): Record<string, string> {
  const levelMap: Record<string, string> = { PHD: 'Doctoral', MASTER: "Master's", BACHELOR: "Bachelor's" };
  return {
    student_name: `${profile.titleEn} ${profile.firstNameEn} ${profile.lastNameEn}`,
    student_id: profile.studentId,
    student_title: profile.titleEn,
    thai_tel: profile.phone,
    email: profile.email,
    education_level: levelMap[profile.level] ?? profile.level,
    funding_type: profile.fundingType,
    scholarship_name: profile.scholarship,
    program: profile.program,
    advisor_name: profile.advisorName,
    visa_expiry: profile.visaExpiry,
    passport_number: profile.passportNumber,
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }),
    // Thai official letters: Buddhist-era date, e.g. 1 กรกฎาคม 2568
    date_th: thaiDate(new Date()),
    academic_year_be: profile.enrollmentDate ? thaiAcademicYear(new Date(profile.enrollmentDate)) : '',
    study_start_th: profile.enrollmentDate ? thaiDate(new Date(profile.enrollmentDate)) : '',
    study_end_th: profile.expectedGraduation ? thaiDate(new Date(profile.expectedGraduation)) : '',
  };
}

// The Thai academic year (B.E.) starts in June, so January–May belong to the
// academic year that began the previous June.
const thaiAcademicYear = (d: Date) => String(d.getFullYear() - (d.getMonth() < 5 ? 1 : 0) + 543);

// Choice variables answered from the student's record. Each gives the text to
// match against the variable's options; the matched option's docText goes into
// the document. When nothing matches (e.g. nationality "Other"), the student
// picks the option as usual.
const PROFILE_OPTION_SOURCES: Record<string, (p: StudentProfile) => string> = {
  nationality_th: p => p.nationality ?? '',
  degree_level_th: p => ({ BACHELOR: "Bachelor's degree", MASTER: "Master's degree", PHD: 'Doctoral degree' }[p.level] ?? ''),
  program_th: p => p.program,
  semester_th: p => ({ FIRST: 'First semester', SECOND: 'Second semester', SUMMER: 'Summer session' } as Record<string, string>)[p.startingSemester ?? ''] ?? '',
  // Any scholarship on record other than Self-support means a scholarship student
  funding_type: p => (!p.scholarship ? '' : p.scholarship === 'Self-support' ? 'Self-funded' : 'Scholarship'),
  bank_funding: p => ({ 'ASEAN & GMS': 'ASEAN & GMS Scholarship', 'Self-support': 'Self-funded' } as Record<string, string>)[p.scholarship] ?? '',
  study_duration: p => {
    if (!p.enrollmentDate || !p.expectedGraduation) return '';
    const start = new Date(p.enrollmentDate), end = new Date(p.expectedGraduation);
    const years = Math.round(((end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth()) / 12);
    return years > 0 ? `${years} year${years > 1 ? 's' : ''}` : '';
  },
};

/** The option a profile value stands for: same label, or a label the value contains ("M.Sc. Geo-Informatics" → "Geo-Informatics"). */
function matchProfileOption(value: string, options: SelectOption[]): SelectOption | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/\(international program\)/g, '').replace(/\s+/g, ' ').trim();
  const v = norm(value);
  if (!v) return undefined;
  const choices = options.filter(o => typeof o !== 'string' && !o.allowInput);
  return choices.find(o => norm(o.label) === v) ?? choices.find(o => norm(o.label) && v.includes(norm(o.label)));
}

const CHIP_LABEL_TO_KEY: Record<string, string> = {
  'Student Name': 'student_name', 'Student Full Name': 'student_name',
  'Student ID': 'student_id', 'Title (Mr./Mrs./Miss)': 'student_title',
  'Thai Tel. No.': 'thai_tel', 'Email': 'email', 'Email Address': 'email',
  'Education Level': 'education_level', 'Funding Type': 'funding_type',
  'Scholarship Name': 'scholarship_name', 'Program': 'program',
  'Destination City & Country': 'destination', 'Destination (City & Country)': 'destination',
  'Purpose of Leave': 'purpose', 'Purpose of Travel': 'purpose',
  'Duration (days/months)': 'duration_days', 'Leave Start Date': 'leave_start',
  'Leave End Date': 'leave_end', 'Leave Return Date': 'leave_end',
  'Visa Expiry': 'visa_expiry', 'Visa Expiry Date': 'visa_expiry',
  'Advisor Name': 'advisor_name', 'Current Date': 'date',
};

function mergeTemplateToHtml(body: string, vars: Record<string, string>): string {
  if (body.includes('data-var=')) {
    // New format: chips have data-var attribute
    return body.replace(
      /<span[^>]*data-var="(\{\{[^"]+\}\})"[^>]*>[^<]*<\/span>/g,
      (_, varToken) => {
        if (varToken.startsWith('{{sig_')) return '';
        const key = varToken.slice(2, -2);
        const value = vars[key];
        if (!value || value === '—') return `<mark style="background:#FFF3CD;border-radius:3px;padding:2px 6px;color:#b45309;">${varToken}</mark>`;
        return value;
      }
    );
  }
  if (body.startsWith('<')) {
    // Old format: chips saved as <span>Label</span> without data-var (Chrome strips data-var)
    return body.replace(/<span[^>]*>([^<]+)<\/span>/g, (match, text) => {
      const trimmed = text.trim();
      const key = CHIP_LABEL_TO_KEY[trimmed];
      if (!key) return trimmed;
      const value = vars[key];
      if (!value || value === '—') return `<mark style="background:#FFF3CD;border-radius:3px;padding:2px 6px;color:#b45309;">${trimmed}</mark>`;
      return value;
    });
  }
  // Plain text with {{key}} tokens
  const escaped = body
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\{\{(\w+)\}\}/g, (_, key) => {
      const value = vars[key];
      if (!value || value === '—') return `<mark style="background:#FFF3CD;border-radius:3px;padding:2px 6px;color:#b45309;">{{${key}}}</mark>`;
      return value;
    })
    .replace(/\n/g, '<br>');
  return `<div style="white-space:pre-wrap;font-family:'Times New Roman',serif;line-height:2;">${escaped}</div>`;
}

function getMissingVars(body: string, vars: Record<string, string>): string[] {
  return extractVarTokens(body).filter(token => {
    if (token.startsWith('{{sig_')) return false;
    const key = token.slice(2, -2);
    return !vars[key] || vars[key] === '—';
  });
}

const inputCls = 'w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm text-gray-700 placeholder-gray-300 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition bg-white';
const labelCls = 'text-xs font-semibold text-gray-600 mb-1.5 block';

function Field({ label, children, required, error }: { label: string; children: React.ReactNode; required?: boolean; error?: string | null }) {
  return (
    <div className="flex flex-col">
      <label className={labelCls}>{label}{required && <span className="text-red-400 ml-0.5">*</span>}</label>
      {children}
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  );
}

function RadioOption({ name, value, checked, onChange, label }: {
  name: string; value: string; checked: boolean; onChange: () => void; label: string;
}) {
  return (
    <label className="flex items-center gap-2 cursor-pointer group">
      <div className={clsx('w-4 h-4 rounded-full border-2 flex items-center justify-center transition shrink-0',
        checked ? 'border-primary bg-primary' : 'border-gray-300 group-hover:border-primary/50')}>
        {checked && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
      </div>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="sr-only" />
      <span className={clsx('text-sm transition', checked ? 'text-primary font-medium' : 'text-gray-600')}>{label}</span>
    </label>
  );
}

function CheckOption({ checked, onChange, label }: {
  checked: boolean; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; label: React.ReactNode;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer group">
      <div className={clsx('mt-0.5 w-5 h-5 rounded border-2 flex items-center justify-center transition shrink-0',
        checked ? 'bg-primary border-primary' : 'border-gray-300 group-hover:border-primary/50')}>
        {checked && <RiCheckLine size={12} className="text-white" />}
      </div>
      <input type="checkbox" checked={checked} onChange={onChange} className="sr-only" />
      <span className="text-sm text-gray-600 leading-relaxed">{label}</span>
    </label>
  );
}

function SectionCard({ icon, title, subtitle, color = 'blue', children }: {
  icon: React.ReactNode; title: string; subtitle?: string; color?: 'blue' | 'green' | 'amber'; children: React.ReactNode;
}) {
  const gradients: Record<string, string> = { blue: 'from-blue-50 to-white', green: 'from-green-50 to-white', amber: 'from-amber-50 to-white' };
  const iconBgs: Record<string, string> = { blue: 'bg-primary/10 text-primary', green: 'bg-green-500/10 text-green-600', amber: 'bg-amber-400/10 text-amber-600' };
  return (
    // No overflow-hidden here — it would clip the dropdown / date-picker popups
    // of the fields inside; the header rounds its own top corners instead.
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
      <div className={clsx('flex items-center gap-2.5 px-5 py-4 border-b border-gray-100 bg-gradient-to-r rounded-t-2xl', gradients[color])}>
        <div className={clsx('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', iconBgs[color])}>{icon}</div>
        <div>
          <h3 className="text-sm font-bold text-gray-700">{title}</h3>
          {subtitle && <p className="text-[11px] text-gray-400">{subtitle}</p>}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   DOCUMENT PREVIEW MODAL — A4 style, full realistic look
═══════════════════════════════════════════════════════════════ */
// Same base styles the backend PDF renderer applies (DOC_BASE_CSS in
// backend/src/utils/htmlPdf.ts) — so the preview, the browser print, and the
// generated PDF all lay out the template identically.
const DOC_BASE_CSS = `
  *, ::before, ::after { box-sizing: border-box; }
  p, h1, h2, h3, h4, h5, h6, blockquote, figure { margin: 0; }
  h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit; }
  ul { list-style-type: disc; padding-left: 1.6em; margin: 0.25em 0; }
  ol { list-style-type: decimal; padding-left: 1.6em; margin: 0.25em 0; }
  li { margin: 0.1em 0; }
  table { border-collapse: collapse; }
`;

function DocumentPreviewModal({
  docs,
  varMap,
  onClose,
  onConfirm,
  deanName,
  irStaffName,
  confirmLabel = 'Confirm & Submit',
  confirmDisabled = false,
}: {
  docs: DocTemplate[];
  varMap: Record<string, string>;
  onClose: () => void;
  onConfirm: () => void;
  deanName?: string;
  irStaffName?: string;
  confirmLabel?: string;
  confirmDisabled?: boolean;
}) {
  const [activeDoc, setActiveDoc] = useState(0);
  const currentDoc = docs[activeDoc];
  const missingVars = getMissingVars(currentDoc?.body ?? '', varMap);
  const mergedHtml = mergeTemplateToHtml(currentDoc?.body ?? '', varMap);
  const allTokens = extractVarTokens(currentDoc?.body ?? '').filter(v => !v.startsWith('{{sig_'));
  const sigVars = (currentDoc?.variables ?? []).filter((v: string) => v.startsWith('{{sig_'));
  const SIG_NAMES: Record<string, string> = {
    '{{sig_student}}':  varMap['student_name'] || '',
    '{{sig_advisor}}':  varMap['advisor_name'] || '',
    '{{sig_ir_staff}}': irStaffName ?? '',
    '{{sig_dean}}':     deanName ?? '',
  };
  const SIG_ROLES: Record<string, string> = {
    '{{sig_student}}':  'Student',
    '{{sig_advisor}}':  'Advisor',
    '{{sig_ir_staff}}': 'IR Staff',
    '{{sig_dean}}':     'Dean',
  };
  const filledCount = allTokens.filter(v => { const k = v.slice(2, -2); return varMap[k] && varMap[k] !== '—'; }).length;
  const totalVars = allTokens.length;
  const fillPct = totalVars ? Math.round((filledCount / totalVars) * 100) : 100;

  function handlePrint() {
    const sigBlockHtml = sigVars.length > 0 ? `
      <div style="margin-top:20px;padding-top:12px;border-top:1px solid #e5e7eb;">
        <div style="font-size:0;text-align:right;">
          ${sigVars.map((sv: string) => `
            <div style="display:inline-block;vertical-align:top;width:25%;box-sizing:border-box;padding:0 12px;text-align:center;font-size:14px;">
              <div style="width:100%;height:70px;border-bottom:1px solid #1f2937;margin-top:10px;"></div>
              ${SIG_NAMES[sv] ? `<div style="font-size:11px;font-weight:600;margin-top:4px;">${SIG_NAMES[sv]}</div>` : ''}
              <div style="font-size:11px;color:#6b7280;margin-top:4px;">${SIG_ROLES[sv] ?? sv}</div>
              <div style="font-size:10px;color:#9ca3af;margin-top:4px;">Date ....../....../......</div>
            </div>
          `).join('')}
        </div>
      </div>` : '';

    const pw = window.open('', '_blank');
    if (!pw) return;
    const origin = window.location.origin;
    const printBody = mergedHtml.replace(/src="\/kkulogo2\.png"/g, `src="${origin}/kkulogo2.png"`);
    pw.document.write(`<!DOCTYPE html><html><head><title>Document</title>
      <style>
        body { margin: 0; padding: 15mm 20mm; font-family: 'Times New Roman', serif; font-size: 14px; color: #222; line-height: 1.8; }
        @media print { @page { margin: 0; } body { padding: 15mm 20mm; } }
        img { display: block; margin-left: auto; margin-right: auto; }
        ${DOC_BASE_CSS}
      </style>
    </head><body>
      ${printBody}
      ${sigBlockHtml}
    </body></html>`);
    pw.document.close();
    pw.focus();
    pw.print();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col overflow-hidden" style={{ maxHeight: '92vh' }}>

        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
              <RiFileTextLine size={18} className="text-primary" />
            </div>
            <div>
              <p className="text-sm font-bold text-gray-800">Document Preview</p>
              <p className="text-xs text-gray-400">Based on staff-configured template · Review before submitting</p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition">
            <RiCloseLine size={18} />
          </button>
        </div>

        {/* Fill progress + tabs */}
        <div className="px-6 pt-4 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <div className="flex gap-2">
              {docs.length > 1 && docs.map((doc, i) => (
                <button key={doc.id} onClick={() => setActiveDoc(i)}
                  className={clsx('px-3 py-1.5 rounded-lg text-xs font-semibold transition',
                    activeDoc === i ? 'bg-primary text-white shadow-sm' : 'bg-gray-100 text-gray-500 hover:bg-gray-200')}>
                  {doc.name}
                </button>
              ))}
            </div>
            <span className={clsx('text-xs font-semibold px-2.5 py-1 rounded-full', fillPct === 100 ? 'bg-green-100 text-green-600' : 'bg-amber-100 text-amber-600')}>
              {fillPct === 100 ? '✓ All fields filled' : `${filledCount}/${totalVars} fields filled`}
            </span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-1 mb-3">
            <div className={clsx('h-1 rounded-full transition-all duration-500', fillPct === 100 ? 'bg-green-500' : 'bg-primary')} style={{ width: `${fillPct}%` }} />
          </div>

          {missingVars.length > 0 && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 mb-3">
              <RiAlertLine size={14} className="text-amber-500 mt-0.5 shrink-0" />
              <p className="text-xs text-amber-700">
                <span className="font-semibold">Unfilled fields:</span>{' '}
                {missingVars.map(v => varLabel(v)).join(', ')} — highlighted in yellow below.
              </p>
            </div>
          )}
        </div>

        {/* A4 Document */}
        <div className="flex-1 overflow-y-auto bg-gray-100 px-6 pb-4">
          {/* A4 paper */}
          {/* True A4 width (not "fit the modal") so lines wrap exactly where the PDF's do */}
          {/* Tailwind's base styles already zero <p>/<h*> margins here (matching
              DOC_BASE_CSS); only the list styles it strips need restoring. */}
          <style>{`
            .doc-preview-page ul { list-style-type: disc; padding-left: 1.6em; margin: 0.25em 0; }
            .doc-preview-page ol { list-style-type: decimal; padding-left: 1.6em; margin: 0.25em 0; }
            .doc-preview-page li { margin: 0.1em 0; }
          `}</style>
          <div className="doc-preview-page bg-white shadow-xl mx-auto" style={{ width: '210mm', maxWidth: 'none', minHeight: '297mm', padding: '15mm 20mm', fontFamily: "'Times New Roman', serif" }}>
            {/* Document content */}
            <div
              style={{ fontSize: '14px', color: '#222', lineHeight: '1.8' }}
              dangerouslySetInnerHTML={{ __html: mergedHtml }}
            />
            {/* Signature block */}
            {sigVars.length > 0 && (
              <div style={{ marginTop: '20px', paddingTop: '12px', borderTop: '1px solid #e5e7eb' }}>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(sigVars.length, 4)}, calc((100% - 72px) / 4))`, justifyContent: 'end', gap: '24px' }}>
                  {sigVars.map((sv: string) => (
                    <div key={sv} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                      <div style={{ width: '100%', height: '70px', borderBottom: '1px solid #1f2937', marginTop: '10px' }} />
                      {SIG_NAMES[sv] && <span style={{ fontSize: '11px', fontWeight: 600, textAlign: 'center' }}>{SIG_NAMES[sv]}</span>}
                      <span style={{ fontSize: '11px', color: '#6b7280' }}>{SIG_ROLES[sv] ?? sv}</span>
                      <span style={{ fontSize: '10px', color: '#9ca3af' }}>Date ....../....../......</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 shrink-0 bg-white">
          <button onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 transition">
            <RiPrinterLine size={15} /> Print
          </button>
          <div className="flex items-center gap-3">
            {confirmDisabled && (
              <p className="text-xs text-red-500">Fill in or fix the highlighted fields before submitting.</p>
            )}
            <button onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 transition">
              Back to Edit
            </button>
            <button onClick={onConfirm} disabled={confirmDisabled}
              className={clsx('px-6 py-2.5 rounded-xl text-sm font-bold transition shadow-sm',
                confirmDisabled ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-green-500 text-white hover:bg-green-600 active:scale-95')}>
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   PREVIEW TOGGLE BUTTON BAR
═══════════════════════════════════════════════════════════════ */
function PreviewBar({
  docs,
  varMap,
  canSubmit,
  onOpenPreview,
  onSubmit,
  submitDisabled,
}: {
  docs: DocTemplate[];
  varMap: Record<string, string>;
  canSubmit: boolean;
  onOpenPreview: () => void;
  onSubmit: () => void;
  submitDisabled: boolean;
}) {
  const allTokens = docs.flatMap(d => extractVarTokens(d.body).filter(v => !v.startsWith('{{sig_')));
  const filledCount = allTokens.filter(v => { const k = v.slice(2, -2); return varMap[k] && varMap[k] !== '—'; }).length;
  const totalVars = allTokens.length;
  const fillPct = totalVars ? Math.round((filledCount / totalVars) * 100) : 100;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      {/* Progress indicator */}
      <div className="h-1 bg-gray-100">
        <div className={clsx('h-1 transition-all duration-500', fillPct === 100 ? 'bg-green-500' : 'bg-primary')} style={{ width: `${fillPct}%` }} />
      </div>

      <div className="flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-3">
          <span className={clsx('text-xs font-semibold px-2.5 py-1 rounded-full', fillPct === 100 ? 'bg-green-100 text-green-600' : 'bg-blue-100 text-primary')}>
            {fillPct === 100 ? '✓ Document ready' : `${filledCount}/${totalVars} fields filled`}
          </span>
          {docs.length > 0 && (
            <span className="text-xs text-gray-400 hidden sm:block">
              Template: {docs.map(d => d.name).join(', ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {docs.length > 0 && (
            <button
              type="button"
              onClick={onOpenPreview}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-primary text-primary text-sm font-semibold hover:bg-primary hover:text-white transition"
            >
              <RiEyeLine size={15} /> Preview Document
            </button>
          )}
          <button
            type="button"
            disabled={submitDisabled}
            onClick={onSubmit}
            className={clsx(
              'flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold transition shadow-sm',
              !submitDisabled ? 'bg-primary text-white hover:bg-primary/90 active:scale-[0.99]' : 'bg-gray-100 text-gray-400 cursor-not-allowed'
            )}
          >
            <RiSendPlaneLine size={15} /> Submit
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   LEAVE REQUEST FORM (typeId === '1')
═══════════════════════════════════════════════════════════════ */
interface LeaveForm {
  prefix: string; fullName: string; studentId: string; thaiTel: string; email: string;
  educationLevel: '' | 'Doctoral' | "Master's" | "Bachelor's" | 'Others';
  educationOther: string; fundingType: string; scholarshipName: string; program: string;
  destination: string; duration: string;
  purposeOfTravel: '' | 'Personal Purposes' | 'Research/Conference' | 'Others';
  purposeOther: string; startDate: string; endDate: string; visaExpiryDate: string;
  reEntry: boolean; acknowledge: boolean;
}

const levelLabel: Record<string, LeaveForm['educationLevel']> = {
  PHD: 'Doctoral', MASTER: "Master's", BACHELOR: "Bachelor's",
};

function buildLeaveVarMap(form: LeaveForm, profile: StudentProfile): Record<string, string> {
  const base = buildBaseVarMap(profile);
  return {
    ...base,
    student_name: form.fullName || base.student_name,
    student_id: form.studentId || base.student_id,
    student_title: form.prefix || base.student_title,
    thai_tel: form.thaiTel || base.thai_tel,
    email: form.email || base.email,
    education_level: form.educationLevel ? (form.educationLevel === 'Others' ? form.educationOther : form.educationLevel) : base.education_level,
    funding_type: form.fundingType || base.funding_type,
    scholarship_name: form.scholarshipName || base.scholarship_name,
    program: form.program || base.program,
    destination: form.destination || '—',
    purpose: form.purposeOfTravel === 'Research/Conference'
      ? 'Data Collection, Conference, or Research/Thesis-related Purposes'
      : form.purposeOfTravel === 'Others' ? form.purposeOther : form.purposeOfTravel || '—',
    duration_days: form.duration || '—',
    leave_start: form.startDate || '—',
    leave_end: form.endDate || '—',
    visa_expiry: form.visaExpiryDate || base.visa_expiry,
  };
}

function LeaveRequestForm({ requiredDocs, onSubmit, profile }: { requiredDocs: DocTemplate[]; onSubmit: () => void; profile: StudentProfile }) {
  const p = profile;
  const [form, setForm] = useState<LeaveForm>({
    prefix: p.titleEn, fullName: `${p.firstNameEn} ${p.lastNameEn}`, studentId: p.studentId,
    thaiTel: p.phone, email: p.email, educationLevel: levelLabel[p.level] ?? '', educationOther: '',
    fundingType: p.fundingType, scholarshipName: p.scholarship, program: p.program,
    destination: '', duration: '', purposeOfTravel: '', purposeOther: '', startDate: '', endDate: '',
    visaExpiryDate: p.visaExpiry, reEntry: false, acknowledge: false,
  });
  const [showPreview, setShowPreview] = useState(false);

  const setText = (key: keyof LeaveForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }));

  const varMap = buildLeaveVarMap(form, p);
  const canSubmit = !!(form.fullName && form.studentId && form.acknowledge);

  return (
    <>
      <div className="flex flex-col gap-5">

        <SectionCard icon={<RiUser3Line size={14} />} title="Personal Information">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Prefix" required><input value={form.prefix} onChange={setText('prefix')} placeholder="Mr. / Ms. / Dr." className={inputCls} /></Field>
            <Field label="Full Name" required><input value={form.fullName} onChange={setText('fullName')} placeholder="Full name as in passport" className={inputCls} /></Field>
            <Field label="Student ID" required><input value={form.studentId} onChange={setText('studentId')} placeholder="e.g. 65XXXXXXXX" className={inputCls} /></Field>
            <Field label="Thai Tel. No"><input value={form.thaiTel} onChange={setText('thaiTel')} placeholder="0XX-XXX-XXXX" className={inputCls} /></Field>
            <Field label="E-mail"><input value={form.email} onChange={setText('email')} type="email" placeholder="student@kku.ac.th" className={inputCls} /></Field>
          </div>
        </SectionCard>

        <SectionCard icon={<RiBookOpenLine size={14} />} title="Education Information">
          <div className="flex flex-col gap-4">
            <div>
              <label className={labelCls}>Education Level</label>
              <div className="flex flex-wrap gap-4">
                {(['Doctoral', "Master's", "Bachelor's", 'Others'] as const).map(lvl => (
                  <RadioOption key={lvl} name="educationLevel" value={lvl} checked={form.educationLevel === lvl}
                    onChange={() => setForm(prev => ({ ...prev, educationLevel: lvl }))} label={lvl} />
                ))}
              </div>
              {form.educationLevel === 'Others' && (
                <input value={form.educationOther} onChange={setText('educationOther')} placeholder="Please specify" className={`${inputCls} mt-2 max-w-xs`} />
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Funding Type"><input value={form.fundingType} onChange={setText('fundingType')} placeholder="e.g. Scholarship" className={inputCls} /></Field>
              <Field label="Scholarship Name"><input value={form.scholarshipName} onChange={setText('scholarshipName')} placeholder="Scholarship name" className={inputCls} /></Field>
              <Field label="Program"><input value={form.program} onChange={setText('program')} placeholder="e.g. Computer Engineering" className={inputCls} /></Field>
            </div>
          </div>
        </SectionCard>

        <SectionCard icon={<RiPlaneLine size={14} />} title="Travel Information">
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Destination (City and Country)" required><input value={form.destination} onChange={setText('destination')} placeholder="e.g. Tokyo, Japan" className={inputCls} /></Field>
              <Field label="Duration (days/months)" required><input value={form.duration} onChange={setText('duration')} placeholder="e.g. 14 days" className={inputCls} /></Field>
            </div>
            <div>
              <label className={labelCls}>Purpose of Travel <span className="text-red-400">*</span></label>
              <div className="flex flex-col gap-2.5">
                <RadioOption name="purposeOfTravel" value="Personal Purposes" checked={form.purposeOfTravel === 'Personal Purposes'}
                  onChange={() => setForm(prev => ({ ...prev, purposeOfTravel: 'Personal Purposes' }))} label="Personal Purposes" />
                <RadioOption name="purposeOfTravel" value="Research/Conference" checked={form.purposeOfTravel === 'Research/Conference'}
                  onChange={() => setForm(prev => ({ ...prev, purposeOfTravel: 'Research/Conference' }))}
                  label="Data Collection, Conference, or Research/Thesis-related Purposes" />
                <RadioOption name="purposeOfTravel" value="Others" checked={form.purposeOfTravel === 'Others'}
                  onChange={() => setForm(prev => ({ ...prev, purposeOfTravel: 'Others' }))} label="Others" />
              </div>
              {form.purposeOfTravel === 'Others' && (
                <input value={form.purposeOther} onChange={setText('purposeOther')} placeholder="Please specify" className={`${inputCls} max-w-sm mt-2`} />
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Start Date" required><DateSelect value={form.startDate} onChange={(v) => setForm(p => ({ ...p, startDate: v }))} /></Field>
              <Field label="End Date" required><DateSelect value={form.endDate} onChange={(v) => setForm(p => ({ ...p, endDate: v }))} /></Field>
              <Field label="Visa Expiry Date"><DateSelect value={form.visaExpiryDate} onChange={(v) => setForm(p => ({ ...p, visaExpiryDate: v }))} /></Field>
            </div>
          </div>
        </SectionCard>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-col gap-3">
          <CheckOption checked={form.reEntry} onChange={e => setForm(prev => ({ ...prev, reEntry: e.target.checked }))}
            label="I have already applied for a re-entry permit" />
          <CheckOption checked={form.acknowledge} onChange={e => setForm(prev => ({ ...prev, acknowledge: e.target.checked }))}
            label={<>I understand that by taking this leave of absence, I am responsible for complying with all university policies related to leaves and maintaining my student status. I also acknowledge that I must inform the university of any changes to my leave plans.<span className="text-red-400 ml-0.5">*</span></>} />
        </div>

        {/* Action bar */}
        <PreviewBar
          docs={requiredDocs}
          varMap={varMap}
          canSubmit={canSubmit}
          onOpenPreview={() => setShowPreview(true)}
          onSubmit={onSubmit}
          submitDisabled={!canSubmit}
        />
      </div>

      {showPreview && requiredDocs.length > 0 && (
        <DocumentPreviewModal
          docs={requiredDocs}
          varMap={varMap}
          onClose={() => setShowPreview(false)}
          onConfirm={() => { setShowPreview(false); onSubmit(); }}
        />
      )}
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════
   SIDE PANEL ACTIONS (sticky right column)
═══════════════════════════════════════════════════════════════ */
function SidePanelActions({
  docs,
  varMap,
  onOpenPreview,
  onSubmit,
  submitDisabled,
  submitLabel = 'Submit Request',
}: {
  docs: DocTemplate[];
  varMap: Record<string, string>;
  onOpenPreview: () => void;
  onSubmit: () => void;
  submitDisabled: boolean;
  submitLabel?: string;
}) {
  const allTokens = docs.flatMap(d => extractVarTokens(d.body).filter(v => !v.startsWith('{{sig_')));
  const filledCount = allTokens.filter(v => { const k = v.slice(2, -2); return varMap[k] && varMap[k] !== '—'; }).length;
  const totalVars = allTokens.length;
  const fillPct = totalVars ? Math.round((filledCount / totalVars) * 100) : 100;
  const isReady = fillPct === 100;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="h-1.5 bg-gray-100">
        <div className={clsx('h-1.5 transition-all duration-500', isReady ? 'bg-green-500' : 'bg-primary')} style={{ width: `${fillPct}%` }} />
      </div>
      <div className="p-5 flex flex-col gap-4">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-gray-500">Form Progress</span>
            <span className={clsx('text-xs font-bold', isReady ? 'text-green-600' : 'text-primary')}>{fillPct}%</span>
          </div>
          <span className={clsx('inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full', isReady ? 'bg-green-100 text-green-600' : 'bg-blue-100 text-primary')}>
            {isReady ? <><RiCheckLine size={11} /> All fields filled</> : `${filledCount}/${totalVars} fields filled`}
          </span>
        </div>

        {docs.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-500 mb-2">Documents to Generate</p>
            <div className="flex flex-col gap-1.5">
              {docs.map(d => (
                <div key={d.id} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50/60 border border-blue-100">
                  <RiFileTextLine size={13} className="text-primary shrink-0" />
                  <span className="text-xs text-gray-700 font-medium">{d.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-1 border-t border-gray-100">
          {docs.length > 0 && (
            <button
              type="button"
              onClick={onOpenPreview}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-primary text-primary text-sm font-semibold hover:bg-primary hover:text-white transition"
            >
              <RiEyeLine size={15} /> Preview Document
            </button>
          )}
          <button
            type="button"
            disabled={submitDisabled}
            onClick={onSubmit}
            className={clsx(
              'w-full flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold transition shadow-sm',
              !submitDisabled ? 'bg-primary text-white hover:bg-primary/90 active:scale-[0.99]' : 'bg-gray-100 text-gray-400 cursor-not-allowed'
            )}
          >
            <RiSendPlaneLine size={15} /> {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   DYNAMIC REQUEST FORM
═══════════════════════════════════════════════════════════════ */
const PROFILE_AUTO_FILL_KEYS = new Set([
  'student_name', 'student_id', 'student_title', 'thai_tel', 'email',
  'education_level', 'funding_type', 'scholarship_name', 'program',
  'advisor_name', 'visa_expiry', 'passport_number', 'date', 'date_th',
  'academic_year_be', 'study_start_th', 'study_end_th',
]);

// Fallback for built-in profile variables that may be empty
// study_*_th are picked as dates and turned into Thai date text for the document.
const PROFILE_INPUT_FALLBACKS: Record<string, { label: string; type: 'text' | 'number' | 'date'; placeholder?: string; maxLength?: number }> = {
  student_title:    { label: 'Title (Mr./Mrs./Miss)',  type: 'text', placeholder: 'e.g. Mr.' },
  thai_tel:         { label: 'Thai Tel. No.',          type: 'text', placeholder: '0XX-XXX-XXXX' },
  education_level:  { label: 'Education Level',        type: 'text', placeholder: 'e.g. Master\'s' },
  funding_type:     { label: 'Funding Type',           type: 'text', placeholder: 'e.g. Scholarship' },
  scholarship_name: { label: 'Scholarship Name',       type: 'text', placeholder: 'Scholarship name' },
  advisor_name:     { label: 'Advisor Name',           type: 'text', placeholder: 'Advisor full name' },
  visa_expiry:      { label: 'Visa Expiry Date',       type: 'date' },
  passport_number:  { label: 'Passport Number',        type: 'text', placeholder: 'Passport number' },
  academic_year_be: { label: 'Academic Year (B.E.)',   type: 'number', placeholder: 'e.g. 2568', maxLength: 4 },
  study_start_th:   { label: 'Study Start Date',       type: 'date' },
  study_end_th:     { label: 'Study End Date',         type: 'date' },
};
const THAI_DATE_FALLBACK_KEYS = new Set(['study_start_th', 'study_end_th']);

function DynamicRequestForm({ typeName, requiredDocs, onSubmit, profile, deanName, irStaffName, varDefs, initialFormData, initialNote, isEdit }: { typeName: string; requiredDocs: DocTemplate[]; onSubmit: (formData: Record<string, string>, description: string) => void; profile: StudentProfile; deanName?: string; irStaffName?: string; varDefs: ApiTemplateVariable[]; initialFormData?: Record<string, string>; initialNote?: string; isEdit?: boolean }) {
  const p = profile;
  const baseVarMap = useMemo(() => buildBaseVarMap(p), [p]);

  const allVarTokens = useMemo(() => Array.from(new Set(
    requiredDocs.flatMap(d => extractVarTokens(d.body).filter(v => !v.startsWith('{{sig_')))
  )), [requiredDocs]);

  // Build a lookup map from DB variable definitions
  const varDefMap = useMemo(() =>
    Object.fromEntries(varDefs.map(v => [v.key, v])),
  [varDefs]);

  // All profile fields with their values
  const ALL_PROFILE_FIELDS: Record<string, { label: string; value: string }> = {
    student_name:     { label: 'Full Name',       value: [p.titleEn, p.firstNameEn, p.lastNameEn].filter(Boolean).join(' ') },
    student_id:       { label: 'Student ID',      value: p.studentId },
    email:            { label: 'Email',            value: p.email },
    program:          { label: 'Program',          value: p.program },
    student_title:    { label: 'Title',            value: p.titleEn },
    thai_tel:         { label: 'Thai Tel. No.',    value: p.phone },
    education_level:  { label: 'Education Level', value: baseVarMap['education_level'] ?? '' },
    funding_type:     { label: 'Funding Type',     value: p.fundingType },
    scholarship_name: { label: 'Scholarship',      value: p.scholarship },
    advisor_name:     { label: 'Advisor',          value: p.advisorName },
    visa_expiry:      { label: 'Visa Expiry',      value: p.visaExpiry },
    passport_number:  { label: 'Passport Number',  value: p.passportNumber },
    academic_year_be: { label: 'Academic Year (B.E.)', value: baseVarMap['academic_year_be'] ?? '' },
    study_start_th:   { label: 'Study Start Date', value: baseVarMap['study_start_th'] ?? '' },
    study_end_th:     { label: 'Study End Date',   value: baseVarMap['study_end_th'] ?? '' },
  };

  // Choice variables the student's record already answers: key → document text
  const profileOptionVars = useMemo(() => {
    const out: Record<string, { label: string; docText: string }> = {};
    for (const [key, source] of Object.entries(PROFILE_OPTION_SOURCES)) {
      const def = varDefMap[key];
      if (!def || !hasOptions(def.inputType)) continue;
      try {
        const opt = matchProfileOption(source(p), JSON.parse(def.options ?? '[]'));
        if (opt) out[key] = { label: opt.label, docText: opt.docText?.trim() || opt.label };
      } catch { /* ignore */ }
    }
    return out;
  }, [p, varDefMap]);

  // Classify template variables using DB inputType
  const { autoFilledFields, missingProfileKeys, userInputKeys } = useMemo(() => {
    const auto: { label: string; value: string; key: string }[] = [];
    const missingProfile: string[] = [];
    const userInput: string[] = [];

    allVarTokens.forEach(token => {
      const key = token.slice(2, -2);
      const dbDef = varDefMap[key];
      const dbInputType = dbDef?.inputType ?? 'auto';

      if (profileOptionVars[key]) {
        auto.push({ label: dbDef.label, value: profileOptionVars[key].label, key });
      } else if (PROFILE_AUTO_FILL_KEYS.has(key) && dbInputType === 'auto') {
        // Built-in profile variable — auto-fill if has value, else show input
        const profileField = ALL_PROFILE_FIELDS[key];
        if (profileField && profileField.value && profileField.value !== '—') {
          auto.push({ label: profileField.label, value: profileField.value, key });
        } else if (PROFILE_INPUT_FALLBACKS[key]) {
          missingProfile.push(key);
        }
      } else if (dbInputType === 'staff') {
        // IR staff fill it in when approving — never asked of the student
      } else if (dbInputType !== 'auto') {
        // DB says student must fill this in
        userInput.push(key);
      }
      // dbInputType === 'auto' and not in PROFILE_AUTO_FILL_KEYS → skip (no profile value)
    });
    return { autoFilledFields: auto, missingProfileKeys: missingProfile, userInputKeys: userInput };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allVarTokens, p, varDefMap, profileOptionVars]);

  const allInputKeys = useMemo(() => [...missingProfileKeys, ...userInputKeys], [missingProfileKeys, userInputKeys]);
  const isFallbackKey = useCallback((k: string) => missingProfileKeys.includes(k), [missingProfileKeys]);

  // The input each field renders as. Profile fallbacks use their own type —
  // the DB definition of a built-in variable says 'auto'.
  const fieldTypes = useMemo(() => Object.fromEntries(allInputKeys.map(k => [
    k,
    isFallbackKey(k) ? PROFILE_INPUT_FALLBACKS[k].type : (varDefMap[k]?.inputType ?? 'text'),
  ])) as Record<string, string>, [allInputKeys, isFallbackKey, varDefMap]);

  // With both leave dates on the form, the duration is counted from them
  const autoDuration = ['duration_days', 'leave_start', 'leave_end'].every(k => allInputKeys.includes(k))
    && fieldTypes['leave_start'] === 'date' && fieldTypes['leave_end'] === 'date';

  const [formData, setFormData] = useState<Record<string, string>>(() => {
    if (!initialFormData) {
      return Object.fromEntries(allInputKeys.map(k => [k, baseVarMap[k] || '']));
    }
    // Editing: the saved formData is the submitted varMap, where a select's
    // free-text "others" answer replaced the option label. Map it back onto the
    // option + `${key}__others` pair so the radio shows the right choice.
    const entries: [string, string][] = [];
    for (const k of allInputKeys) {
      const saved = initialFormData[k];
      const val = !isBlank(saved) ? saved : (baseVarMap[k] || '');
      // Saved as Thai date text — back to a date for the picker. Text that can't
      // be read stays as it is, so the field shows an error and asks for a new pick.
      if (THAI_DATE_FALLBACK_KEYS.has(k) && isFallbackKey(k) && val) {
        entries.push([k, thaiDateToIso(val) || val]);
        continue;
      }
      const dbDef = varDefMap[k];
      if (hasOptions(dbDef?.inputType) && val) {
        try {
          const opts: SelectOption[] = JSON.parse(dbDef.options ?? '[]');
          const savedOpt = opts.find(o => typeof o !== 'string' && !o.allowInput && (o.docText?.trim() || o.label) === val);
          if (savedOpt) {
            entries.push([k, savedOpt.label]);
            continue;
          }
          const labels = opts.map(o => (typeof o === 'string' ? o : o.label));
          const othersOpt = opts.find(o => typeof o !== 'string' && o.allowInput);
          if (!labels.includes(val) && othersOpt) {
            entries.push([k, othersOpt.label], [`${k}__others`, val]);
            continue;
          }
        } catch { /* ignore */ }
      }
      entries.push([k, val]);
    }
    return Object.fromEntries(entries);
  });
  const [note, setNote] = useState(initialNote ?? '');
  const [showPreview, setShowPreview] = useState(false);

  const effectiveFormData = useMemo(() => (
    autoDuration
      ? { ...formData, duration_days: durationDays(formData['leave_start'] ?? '', formData['leave_end'] ?? '') }
      : formData
  ), [autoDuration, formData]);

  const varMap: Record<string, string> = useMemo(() => {
    const entries = allInputKeys.map(k => {
      const dbDef = varDefMap[k];
      if (hasOptions(dbDef?.inputType)) {
        const val = effectiveFormData[k] || '';
        try {
          const opts: SelectOption[] = JSON.parse(dbDef.options ?? '[]');
          const selectedOpt = opts.find(o => o.label === val);
          if (selectedOpt?.allowInput) {
            const others = effectiveFormData[`${k}__others`];
            return [k, isBlank(others) ? '—' : others];
          }
          if (selectedOpt?.docText?.trim()) {
            return [k, selectedOpt.docText.trim()];
          }
        } catch { /* ignore */ }
      }
      const val = effectiveFormData[k];
      if (isBlank(val)) return [k, '—'];
      if (THAI_DATE_FALLBACK_KEYS.has(k) && isFallbackKey(k) && isIsoDate(val)) return [k, isoToThaiDate(val)];
      return [k, val];
    });
    const fromProfile = Object.fromEntries(Object.entries(profileOptionVars).map(([k, o]) => [k, o.docText]));
    // Staff-filled variables (document number) show as a dotted blank, like the PDF
    const staffBlanks = Object.fromEntries(
      Object.values(varDefMap).filter(d => d.inputType === 'staff').map(d => [d.key, STAFF_FIELD_PLACEHOLDER])
    );
    return { ...baseVarMap, ...staffBlanks, ...fromProfile, ...Object.fromEntries(entries) };
  }, [baseVarMap, profileOptionVars, allInputKeys, effectiveFormData, varDefMap, isFallbackKey]);

  const fieldErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    for (const k of allInputKeys) {
      if (k === 'duration_days' && autoDuration) continue;
      const err = validateRequestField(k, fieldTypes[k], effectiveFormData[k], isFallbackKey(k));
      if (err) errors[k] = err;
    }
    const checkOrder = (startKey: string, endKey: string) => {
      if (errors[endKey]) return;
      const err = dateOrderError(effectiveFormData[startKey] ?? '', effectiveFormData[endKey] ?? '');
      if (err) errors[endKey] = err;
    };
    if (allInputKeys.includes('leave_start') && allInputKeys.includes('leave_end')) checkOrder('leave_start', 'leave_end');
    if (isFallbackKey('study_start_th') && isFallbackKey('study_end_th')) checkOrder('study_start_th', 'study_end_th');
    return errors;
  }, [allInputKeys, autoDuration, fieldTypes, effectiveFormData, isFallbackKey]);

  const hasInputFields = allInputKeys.length > 0;
  const allInputsFilled = allInputKeys.every(k => {
    const val = effectiveFormData[k];
    if (isBlank(val)) return false;
    const dbDef = varDefMap[k];
    if (hasOptions(dbDef?.inputType)) {
      try {
        const opts: SelectOption[] = JSON.parse(dbDef.options ?? '[]');
        const selectedOpt = opts.find(o => o.label === val.trim());
        if (selectedOpt?.allowInput) {
          return !isBlank(effectiveFormData[`${k}__others`]);
        }
      } catch { /* ignore */ }
    }
    return true;
  });
  const submitDisabled = hasInputFields && (!allInputsFilled || Object.keys(fieldErrors).length > 0);
  const handleFormSubmit = () => {
    if (submitDisabled) return;
    onSubmit(varMap, note);
  };

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        {/* Left column: form sections */}
        <div className="flex flex-col gap-5">
          {autoFilledFields.length > 0 && (
            <SectionCard icon={<RiCheckboxCircleLine size={14} />} title="Auto-filled from Your Profile"
              subtitle="These fields are pre-filled — no action needed" color="green">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {autoFilledFields.map(({ label, value }) => (
                  <div key={label} className="flex flex-col gap-0.5 px-3.5 py-2.5 rounded-xl bg-green-50/60 border border-green-100">
                    <span className="text-[10px] font-semibold text-green-600 uppercase tracking-wide">{label}</span>
                    <span className="text-sm font-medium text-gray-700 truncate">{value}</span>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {hasInputFields && (
            <SectionCard icon={<RiEditLine size={14} />} title="Additional Information Required"
              subtitle="Please fill in the following fields" color="amber">
              <div className="flex flex-col gap-4">
                {allInputKeys.map(key => {
                  const dbDef = varDefMap[key];
                  const fallback = PROFILE_INPUT_FALLBACKS[key];
                  const isFallback = isFallbackKey(key);
                  const label = dbDef?.label ?? fallback?.label ?? key.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
                  const inputType = fieldTypes[key] as 'text' | 'number' | 'date' | 'textarea' | 'select' | 'radio';
                  const placeholder = dbDef?.description ?? (isFallback ? fallback?.placeholder : undefined);
                  const selectOptions: SelectOption[] = (() => {
                    try {
                      const parsed = JSON.parse(dbDef?.options ?? '[]');
                      if (!Array.isArray(parsed)) return [];
                      // support legacy string[] format
                      if (parsed.length > 0 && typeof parsed[0] === 'string') {
                        return (parsed as string[]).map(s => ({ label: s, allowInput: false }));
                      }
                      return parsed as SelectOption[];
                    } catch { return []; }
                  })();
                  const selectedVal = formData[key] ?? '';
                  const othersKey = `${key}__others`;

                  return (
                    <Field key={key} label={label} required error={fieldErrors[key]}>
                      {key === 'duration_days' && autoDuration ? (
                        <>
                          <div className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm bg-gray-50 text-gray-700">
                            {effectiveFormData['duration_days'] || <span className="text-gray-300">Pick the leave start and end dates</span>}
                          </div>
                          <p className="text-[11px] text-gray-400 mt-1">Calculated from the leave start and end dates</p>
                        </>
                      ) : hasOptions(inputType) ? (
                        selectOptions.length === 0 ? (
                          <input type="text" value={selectedVal}
                            onChange={e => setFormData(prev => ({ ...prev, [key]: e.target.value }))}
                            placeholder={placeholder ?? 'Please specify...'}
                            className={inputCls} />
                        ) : (
                        inputType === 'radio' ? (
                        <div className="flex flex-col gap-2">
                          {selectOptions.map(opt => (
                            <div key={opt.label}>
                              <RadioOption
                                name={key}
                                value={opt.label}
                                checked={selectedVal === opt.label}
                                onChange={() => setFormData(prev => ({ ...prev, [key]: opt.label, [othersKey]: '' }))}
                                label={opt.label}
                              />
                              {opt.allowInput && selectedVal === opt.label && (
                                <input
                                  type="text"
                                  value={formData[othersKey] ?? ''}
                                  onChange={e => setFormData(prev => ({ ...prev, [othersKey]: e.target.value }))}
                                  placeholder="Please specify..."
                                  className={`${inputCls} mt-2 ml-6`}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                        ) : (
                        <div className="flex flex-col gap-2">
                          <CustomSelect
                            searchable
                            value={selectedVal}
                            onChange={v => setFormData(prev => ({ ...prev, [key]: v, [othersKey]: '' }))}
                            options={selectOptions.map(o => o.label)}
                            placeholder={placeholder ?? '— Select —'}
                          />
                          {selectOptions.find(o => o.label === selectedVal)?.allowInput && (
                            <input
                              type="text"
                              value={formData[othersKey] ?? ''}
                              onChange={e => setFormData(prev => ({ ...prev, [othersKey]: e.target.value }))}
                              placeholder="Please specify..."
                              className={inputCls}
                            />
                          )}
                        </div>
                        ))
                      ) : inputType === 'textarea' ? (
                        <textarea value={selectedVal} onChange={e => setFormData(prev => ({ ...prev, [key]: e.target.value }))}
                          rows={3} placeholder={placeholder} className={`${inputCls} resize-none`} />
                      ) : inputType === 'date' ? (
                        <DateSelect value={selectedVal} onChange={v => setFormData(prev => ({ ...prev, [key]: v }))} />
                      ) : inputType === 'number' ? (
                        // Text input so typed or pasted non-digits can be stripped
                        <input type="text" inputMode="numeric" value={selectedVal}
                          maxLength={isFallback ? fallback?.maxLength : undefined}
                          onChange={e => setFormData(prev => ({ ...prev, [key]: digitsOnly(e.target.value) }))}
                          placeholder={placeholder} className={inputCls} />
                      ) : (
                        <input type="text" value={selectedVal}
                          onChange={e => {
                            const v = key === 'passport_number' && isFallback ? e.target.value.toUpperCase() : e.target.value;
                            setFormData(prev => ({ ...prev, [key]: v }));
                          }}
                          placeholder={placeholder} className={inputCls} />
                      )}
                    </Field>
                  );
                })}
              </div>
            </SectionCard>
          )}

          <SectionCard icon={<RiInformationLine size={14} />} title="Additional Notes" subtitle="Optional — any extra details for this request">
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3}
              placeholder={`Any additional details for your ${typeName} request...`} className={`${inputCls} resize-none`} />
          </SectionCard>
        </div>

        {/* Right column: sticky action panel */}
        <div className="sticky top-6">
          <SidePanelActions
            docs={requiredDocs}
            varMap={varMap}
            onOpenPreview={() => setShowPreview(true)}
            onSubmit={handleFormSubmit}
            submitDisabled={submitDisabled}
            submitLabel={isEdit ? 'Save Changes' : undefined}
          />
        </div>
      </div>

      {showPreview && requiredDocs.length > 0 && (
        <DocumentPreviewModal
          docs={requiredDocs}
          varMap={varMap}
          onClose={() => setShowPreview(false)}
          onConfirm={() => { setShowPreview(false); handleFormSubmit(); }}
          deanName={deanName}
          irStaffName={irStaffName}
          confirmLabel={isEdit ? 'Confirm & Save' : undefined}
          confirmDisabled={submitDisabled}
        />
      )}
    </>
  );
}

/* ─── Success Screen ─────────────────────────────────────────── */
function SuccessScreen({ onBack, isEdit }: { onBack: () => void; isEdit?: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-6 text-center">
      <div className="relative">
        <div className="w-24 h-24 rounded-full bg-green-500 flex items-center justify-center shadow-lg shadow-green-200">
          <RiCheckLine size={44} className="text-white" />
        </div>
        <div className="absolute -top-1 -right-1 w-8 h-8 rounded-full bg-primary flex items-center justify-center">
          <RiSparklingLine size={16} className="text-white" />
        </div>
      </div>
      <div>
        <h2 className="text-2xl font-bold text-primary">{isEdit ? 'Request Updated!' : 'Request Submitted!'}</h2>
        <p className="text-sm text-gray-500 mt-2 max-w-sm">
          {isEdit
            ? 'Your changes have been saved. Staff will review the updated request.'
            : 'Your request has been received and is being reviewed. You will be notified by email once it is processed.'}
        </p>
      </div>
      <div className="flex items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-green-600 font-medium"><RiCheckboxCircleLine size={15} /> Submitted</div>
        <div className="w-8 h-px bg-gray-200" />
        <div className="flex items-center gap-1.5 text-gray-400"><RiEyeLine size={15} /> Under Review</div>
        <div className="w-8 h-px bg-gray-200" />
        <div className="flex items-center gap-1.5 text-gray-400"><RiCheckLine size={15} /> Approved</div>
      </div>
      <button onClick={onBack} className="px-8 py-3 rounded-2xl bg-primary text-white text-sm font-bold hover:bg-primary/90 active:scale-[0.99] transition shadow-sm">
        {isEdit ? 'Back to Request' : 'Back to Requests'}
      </button>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   PAGE
═══════════════════════════════════════════════════════════════ */
const EMPTY_PROFILE: StudentProfile = {
  studentId: '', titleEn: '', firstNameEn: '', lastNameEn: '',
  email: '', phone: '', faculty: '', program: '',
  level: 'BACHELOR', scholarship: '', fundingType: '', advisorName: '', visaExpiry: '',
  passportNumber: '',
};

export default function NewRequestFormPage({ params, searchParams }: { params: { typeId: string }; searchParams: { edit?: string } }) {
  const { typeId } = params;
  const editId = searchParams.edit ? Number(searchParams.edit) : null;
  const isEdit = editId !== null && !Number.isNaN(editId);
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [genDocForSign, setGenDocForSign] = useState<ApiGeneratedDoc | null>(null);
  const [showSignModal, setShowSignModal] = useState(false);
  const [config, setConfig] = useState<{ id: number; name: string; description: string } | null>(null);
  const [requiredDocs, setRequiredDocs] = useState<DocTemplate[]>([]);
  const [profile, setProfile] = useState<StudentProfile>(EMPTY_PROFILE);
  const [studentDbId, setStudentDbId] = useState<number>(0);
  const [irStaffName, setIrStaffName] = useState<string>('');
  const [deanName, setDeanName] = useState<string>('');
  const [varDefs, setVarDefs] = useState<ApiTemplateVariable[]>([]);
  const [varDefsLoaded, setVarDefsLoaded] = useState(false);
  const [editInitial, setEditInitial] = useState<{ formData: Record<string, string>; note: string } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    userApi.getIRStaff()
      .then(res => { const s = res.data.data; if (s) setIrStaffName(s.name); })
      .catch(() => {});
    deanApi.getSignatory()
      .then(res => setDeanName(res.data.data.name))
      .catch(() => {});
    templateVariableApi.getAll()
      .then(res => {
        console.log('[varDefs]', res.data.data.map(v => ({ key: v.key, inputType: v.inputType, options: v.options })));
        setVarDefs(res.data.data);
      })
      .catch(err => console.error('[varDefs] failed:', err))
      .finally(() => setVarDefsLoaded(true));
  }, []);

  useEffect(() => {
    if (!isEdit || editId === null) return;
    requestApi.getById(editId)
      .then(res => {
        const r = res.data.data;
        const pendingCancel = r.status === 'CANCEL_REQUESTED';
        if (r.status !== 'PENDING' || pendingCancel) {
          setEditError('This request can no longer be edited.');
          return;
        }
        let fd: Record<string, string> = {};
        try { fd = JSON.parse(r.formData ?? '{}'); } catch { /* ignore */ }
        setEditInitial({ formData: fd, note: r.description ?? '' });
      })
      .catch(() => setEditError('Request not found.'));
  }, [isEdit, editId]);

  useEffect(() => {
    async function loadData() {
      try {
        const [typeRes, meRes] = await Promise.all([
          requestTypeApi.getAll(),
          studentMeApi.get(),
        ]);

        const rt = typeRes.data.data.find(r => r.id === Number(typeId));
        if (rt) {
          setConfig({ id: rt.id, name: rt.name, description: rt.description ?? '' });
          setRequiredDocs(
            rt.documentTemplates
              .filter(d => d.isActive)
              .map(d => ({
                id: d.id,
                name: d.name,
                description: d.description ?? '',
                isActive: d.isActive,
                variables: d.variables ? (JSON.parse(d.variables) as string[]) : [],
                body: d.body,
                signingMethod: d.signingMethod ?? 'digital',
              }))
          );
        }

        const s = meRes.data.data;
        setStudentDbId(s.id);
        const adv = s.advisor;
        const advisorName = adv
          ? advisorFullName(adv)
          : '';
        const visaExpiry = s.visas?.[0]?.expiryDate?.slice(0, 10) ?? '';
        const levelMap: Record<string, StudentProfile['level']> = {
          PHD: 'PHD', MASTER: 'MASTER', BACHELOR: 'BACHELOR',
        };
        setProfile({
          studentId:   s.studentId ?? '',
          titleEn:     s.titleEn ?? '',
          firstNameEn: s.firstNameEn ?? '',
          lastNameEn:  s.lastNameEn ?? '',
          email:       s.email ?? '',
          phone:       s.phone ?? '',
          faculty:     s.faculty ?? '',
          program:     s.program ?? '',
          level:       levelMap[s.level ?? ''] ?? 'BACHELOR',
          scholarship: s.scholarship ?? '',
          fundingType: '',
          advisorName,
          visaExpiry,
          passportNumber: s.passports?.find(p => p.isCurrent)?.passportNumber ?? '',
          nationality: s.nationality ?? '',
          enrollmentDate: s.enrollmentDate ?? '',
          expectedGraduation: s.expectedGraduation ?? '',
          startingSemester: s.startingSemester ?? '',
        });
      } catch (e) {
        console.error('Failed to load data:', e);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [typeId]);

  const handleSubmit = async (formData: Record<string, string>, description: string) => {
    setSubmitting(true);
    try {
      const res = isEdit && editId !== null
        ? await requestApi.update(editId, { description, formData })
        : await requestApi.create({
            studentId: studentDbId,
            requestTypeId: Number(typeId),
            title: config?.name ?? 'New Request',
            description,
            formData,
          });

      // If one of this request type's templates needs a student signature,
      // generate the PDF right away and prompt the student to sign it here —
      // same as the other roles already do on the request detail page —
      // instead of leaving it to "last" and making them come back later.
      const sigTemplate = requiredDocs.find(d => d.variables.includes('{{sig_student}}'));
      if (sigTemplate) {
        try {
          const genRes = await generatedDocApi.generate(res.data.data.id, sigTemplate.id, formData);
          // "approval" templates print the student's name on generation —
          // there's nothing for them to sign.
          if (sigTemplate.signingMethod !== 'approval') {
            setGenDocForSign(genRes.data.data);
            setShowSignModal(true);
          }
        } catch (e) {
          console.error('Failed to auto-generate document for signing:', e);
        }
      }

      setDone(true);
    } catch (e) {
      console.error('Failed to submit request:', e);
      const msg = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(msg ?? 'Failed to submit request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm w-full">
        <SuccessScreen
          isEdit={isEdit}
          onBack={() => router.push(isEdit ? `/student/request/${editId}` : '/student/request')}
        />
        {showSignModal && genDocForSign && (
          <SignatureModal
            docId={genDocForSign.id}
            myRole="student"
            signatures={[]}
            requiredRoles={(() => {
              const t = requiredDocs.find(d => d.id === genDocForSign.templateId);
              return (t?.variables ?? []).filter(v => v.startsWith('{{sig_')).map(v => v.slice(6, -2));
            })()}
            signingMethod={requiredDocs.find(d => d.id === genDocForSign.templateId)?.signingMethod ?? 'digital'}
            fileUrl={genDocForSign.signedFileUrl ?? genDocForSign.fileUrl}
            onSigned={() => setShowSignModal(false)}
            onClose={() => setShowSignModal(false)}
          />
        )}
      </div>
    );
  }

  if (editError) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm w-full py-20 flex flex-col items-center gap-4">
        <p className="text-gray-500 text-sm">{editError}</p>
        <button
          onClick={() => router.push(editId !== null ? `/student/request/${editId}` : '/student/request')}
          className="bg-primary text-white text-sm font-semibold px-6 py-2.5 rounded-xl hover:bg-primary/90 transition"
        >
          Back
        </button>
      </div>
    );
  }

  // In edit mode the form's initial state is computed once on mount, so wait
  // for the saved request and the variable definitions it is mapped against.
  if (loading || (isEdit && (!editInitial || !varDefsLoaded))) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm w-full py-20 text-center text-gray-400 text-sm animate-pulse">
        Loading request type…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 w-full ">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="bg-primary">
          <div className="flex items-center gap-3 px-4 py-3">
            <button onClick={() => router.back()}
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/20 text-white hover:bg-white/30 transition">
              <RiArrowLeftLine size={18} />
            </button>
            <div>
              <h1 className="text-lg font-bold text-white">{isEdit ? 'Edit: ' : ''}{config?.name ?? 'Request Form'}</h1>
              {config?.description && <p className="text-xs text-white/70 mt-0.5">{config.description}</p>}
            </div>
          </div>
        </div>
        {requiredDocs.length > 0 && (
          <div className="px-6 py-3 bg-blue-50/50 border-t border-blue-100 flex items-center gap-2">
            <RiInformationLine size={14} className="text-primary shrink-0" />
            <p className="text-xs text-primary">
              This request will generate <strong>{requiredDocs.length} document{requiredDocs.length > 1 ? 's' : ''}</strong> using staff-configured templates: {requiredDocs.map(d => d.name).join(', ')}
            </p>
          </div>
        )}
      </div>


      <DynamicRequestForm
        typeName={config?.name ?? 'Request'}
        requiredDocs={requiredDocs}
        onSubmit={handleSubmit}
        profile={profile}
        irStaffName={irStaffName}
        deanName={deanName}
        varDefs={varDefs}
        isEdit={isEdit}
        initialFormData={editInitial?.formData}
        initialNote={editInitial?.note}
      />

      {submitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl px-8 py-6 flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium text-gray-600">{isEdit ? 'Saving changes…' : 'Submitting request…'}</p>
          </div>
        </div>
      )}
    </div>
  );
}
