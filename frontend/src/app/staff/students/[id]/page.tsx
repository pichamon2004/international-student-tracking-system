'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { studentApi, visaApi, healthInsuranceApi, dependentApi, academicDocumentApi, type ApiStudentDetail, type ApiVisa, type ApiHealthInsurance, type ApiDependent, type ApiAcademicDocument } from '@/lib/api';
import { RiArrowLeftLine, RiMailLine, RiPhoneLine, RiMapPinLine, RiCheckboxCircleLine, RiCloseLine, RiEditLine } from 'react-icons/ri';
import toast from 'react-hot-toast';
import { clsx } from 'clsx';
import { BsPeopleFill } from 'react-icons/bs';
import Button from '@/components/ui/Button';
import { RenewalDetailModal, type RenewalModalData } from '@/components/RenewalDetailModal';
import CustomSelect from '@/components/ui/CustomSelect';
import FollowUpModal from '@/components/FollowUpModal';
import DateSelect from '@/components/ui/DateSelect';
import { STARTING_SEMESTER_OPTIONS, semesterLabel } from '@/lib/semester';

type VisaStatus = 'Active' | 'Expired' | 'Expiring Soon';
type Tab = 'Student Information' | 'Passport & Visa' | 'Health Insurance' | 'Academic Record' | 'Dependents' | 'Recent Activity' | 'Renewal History';

/* ─── Types ───────────────────────────────────────────────── */

interface PassportRecord {
  passportNumber: string;
  issuingCountry: string;
  issueDate: string;
  expiryDate: string;
  isCurrent: boolean;
  imageUrl?: string;
  mrzLine1?: string;
  mrzLine2?: string;
}

interface VisaRecord {
  passportNo: string;
  visaType: string;
  placeOfIssue: string;
  validFrom: string;
  validUntil: string;
  entries: string;
  isCurrent: boolean;
  imageUrls?: string[];
}

interface InsuranceRecord {
  provider: string;
  policyNumber: string;
  coverageType: string;
  startDate: string;
  expiryDate: string;
  isCurrent: boolean;
  imageUrl?: string;
}

interface AcademicHistoryItem {
  institution: string; country: string; degree: string; field: string;
  startYear: string; endYear: string; gpa?: string;
}

interface StudentDetail {
  studentId: string; name: string; email: string; phone: string; address: string;
  nationality: string; faculty: string; degree: string;
  visaStatus: VisaStatus;
  infoStatus: 'not_added' | 'complete'; missingCount: number;
  ecName: string; ecEmail: string; ecPhone: string; ecRelationship: string;
  academicHistory?: AcademicHistoryItem[];
  registrationStatus?: string; registrationStep?: number;
  // Flat current-record display
  personal: { label: string; value: string }[];
  passport: { label: string; value: string }[];
  visa: { label: string; value: string }[];
  insurance: { label: string; value: string }[];
  passportImageUrl: string;
  visaImageUrls: string[];
  insuranceImageUrl: string;
  academicRecordImageUrl: string;
  // History arrays
  passports: PassportRecord[];
  visas: VisaRecord[];
  insurances: InsuranceRecord[];
  activity: { date: string; type: string; detail: string; status: string }[];
}

/* ─── Helpers ─────────────────────────────────────────────── */

function fmt(date: string | null | undefined): string {
  if (!date) return '—';
  const d = new Date(date);
  return isNaN(d.getTime()) ? date : d.toLocaleDateString('en-GB');
}

function getVisaStatus(visas: ApiVisa[]): VisaStatus {
  const current = visas.find(v => v.isCurrent) ?? visas[0];
  if (!current) return 'Active';
  const days = Math.ceil((new Date(current.expiryDate).getTime() - Date.now()) / 86_400_000);
  if (days < 0) return 'Expired';
  if (days <= 45) return 'Expiring Soon';
  return 'Active';
}

/* ─── DEAD CODE (kept for reference) ──────────────────────── */

const mockStudents: Record<string, StudentDetail> = {
  '1': {
    studentId: '663380599-8', name: 'Thitikorn Suwanbutwipha', email: 'thitikorn.su@kkumail.com',
    phone: '+66 81 987 6543', address: '456 KKU Dormitory, Khon Kaen',
    nationality: 'Vietnamese', faculty: 'College of Computing', degree: 'Ph.D.',
    visaStatus: 'Active',
    infoStatus: 'not_added', missingCount: 2,
    ecName: 'Nguyen Van A', ecEmail: 'nguyen.a@gmail.com', ecPhone: '+84 90 123 4567', ecRelationship: 'Parent',

    personal: [
      { label: 'Prefix (EN)',        value: 'Mr.' },
      { label: 'First Name (EN)',    value: 'Thitikorn' },
      { label: 'Middle Name (EN)',   value: '—' },
      { label: 'Last Name (EN)',     value: 'Suwanbutwipha' },
      { label: 'Date of Birth',      value: '01/01/1998' },
      { label: 'Gender',             value: 'Male' },
      { label: 'Religion',           value: 'Buddhism' },
      { label: 'Nationality',        value: 'Vietnamese' },
      { label: 'Home Country',       value: 'Vietnam' },
      { label: 'Address in Thailand', value: '456 KKU Dormitory, Mueang Khon Kaen 40002' },
      { label: 'Home Address',       value: '12 Nguyen Trai, Hanoi, Vietnam' },
      { label: 'Phone',              value: '+66 81 987 6543' },
    ],

    passport: [
      { label: 'Prefix',         value: 'Mr.' },
      { label: 'Surname',        value: 'Suwanbutwipha' },
      { label: 'Middle Name',    value: '—' },
      { label: 'Given Name',     value: 'Thitikorn' },
      { label: 'Birth Date',     value: '01/01/1998' },
      { label: 'Nationality',    value: 'Vietnamese' },
      { label: 'Nationality ID', value: '001234567890' },
      { label: 'Place of Birth', value: 'Hanoi, Vietnam' },
      { label: 'Date of Issue',  value: '01/03/2024' },
      { label: 'Expiry Date',    value: '01/03/2034' },
    ],

    visa: [
      { label: 'Passport',          value: 'B98765432' },
      { label: 'Place of Issue',    value: 'Bangkok' },
      { label: 'Valid From',        value: '15/04/2025' },
      { label: 'Valid Until',       value: '14/04/2026' },
      { label: 'Type of Visa',      value: 'ED' },
      { label: 'Number of Entries', value: 'Multiple' },
    ],

    insurance: [
      { label: 'Provider',      value: 'AXA Insurance' },
      { label: 'Policy No.',    value: 'AXA-2025-88001' },
      { label: 'Coverage Type', value: 'Comprehensive' },
      { label: 'Valid From',    value: '01/08/2025' },
      { label: 'Valid Until',   value: '31/07/2026' },
    ],

    passportImageUrl: 'https://wacinfotech.com/images/OS550/passport-thai-mrp.jpg',
    visaImageUrls: [
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQoiea5WJFKQ_q-vVykcmQbLSlEKWMXs-3vIg&s',
      'https://loyaltylobby.com/wp-content/uploads/2022/08/Thai-Entry-Stamps.jpeg',
    ],
    insuranceImageUrl: 'https://www.tdi.texas.gov/artwork/compliance/bcbstx.png',
    academicRecordImageUrl: 'https://online.fliphtml5.com/fkehc/cwmu/files/shot.jpg',

    passports: [
      { passportNumber: 'B98765432', issuingCountry: 'Vietnam', issueDate: '01/03/2024', expiryDate: '01/03/2034', isCurrent: true,
        imageUrl: 'https://wacinfotech.com/images/OS550/passport-thai-mrp.jpg',
        mrzLine1: 'P<VNMSUWANBUTWIPHA<<THITIKORN<<<<<<<<<<<<<<',
        mrzLine2: 'B987654321VNM9801015M3403014<<<<<<<<<<<<<<8' },
      { passportNumber: 'A12345678', issuingCountry: 'Vietnam', issueDate: '01/03/2014', expiryDate: '01/03/2024', isCurrent: false,
        imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b0/Chinese_Biometric_Passport.jpg/320px-Chinese_Biometric_Passport.jpg',
        mrzLine1: 'P<VNMSUWANBUTWIPHA<<THITIKORN<<<<<<<<<<<<<<',
        mrzLine2: 'A123456781VNM9801015M2403014<<<<<<<<<<<<<<4' },
    ],
    visas: [
      { passportNo: 'B98765432', visaType: 'ED', placeOfIssue: 'Bangkok', validFrom: '15/04/2025', validUntil: '14/04/2026', entries: 'Multiple', isCurrent: true,
        imageUrls: ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQoiea5WJFKQ_q-vVykcmQbLSlEKWMXs-3vIg&s', 'https://loyaltylobby.com/wp-content/uploads/2022/08/Thai-Entry-Stamps.jpeg'] },
      { passportNo: 'A12345678', visaType: 'ED', placeOfIssue: 'Hanoi',   validFrom: '15/04/2024', validUntil: '14/04/2025', entries: 'Single',   isCurrent: false,
        imageUrls: ['https://loyaltylobby.com/wp-content/uploads/2022/08/Thai-Entry-Stamps.jpeg'] },
      { passportNo: 'A12345678', visaType: 'ED', placeOfIssue: 'Hanoi',   validFrom: '15/04/2023', validUntil: '14/04/2024', entries: 'Single',   isCurrent: false,
        imageUrls: ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQoiea5WJFKQ_q-vVykcmQbLSlEKWMXs-3vIg&s'] },
    ],
    insurances: [
      { provider: 'AXA Insurance',       policyNumber: 'AXA-2025-88001', coverageType: 'Comprehensive', startDate: '01/08/2025', expiryDate: '31/07/2026', isCurrent: true,
        imageUrl: 'https://www.tdi.texas.gov/artwork/compliance/bcbstx.png' },
      { provider: 'Thai Life Insurance', policyNumber: 'TLI-2024-44320', coverageType: 'Inpatient',     startDate: '01/08/2024', expiryDate: '31/07/2025', isCurrent: false,
        imageUrl: 'https://www.tdi.texas.gov/artwork/compliance/bcbstx.png' },
      { provider: 'Thai Life Insurance', policyNumber: 'TLI-2023-32100', coverageType: 'Inpatient',     startDate: '01/08/2023', expiryDate: '31/07/2024', isCurrent: false,
        imageUrl: 'https://www.tdi.texas.gov/artwork/compliance/bcbstx.png' },
    ],

    activity: [
      { date: '01/03/2025', type: 'Passport',        detail: 'Updated passport (B98765432)',    status: 'Updated' },
      { date: '15/04/2025', type: 'Visa',             detail: 'Renewed ED visa',                status: 'Updated' },
      { date: '01/08/2025', type: 'Health Insurance', detail: 'Renewed AXA Comprehensive plan', status: 'Updated' },
      { date: '01/01/2025', type: 'Leave Request',    detail: 'Staff of College Approved',      status: 'Approved' },
    ],
    registrationStatus: 'ACTIVE', registrationStep: 2,
  },
  /* Pending Review — student submitted all documents, staff needs to fill academic info */
  '3': {
    studentId: '673040003-4', name: 'Maria Santos', email: 'maria.santos@kkumail.com',
    phone: '+63-917-000-1234', address: '12/3 Moo 4, Nai Mueang, Mueang Khon Kaen 40000',
    nationality: 'Filipino', faculty: '—', degree: '—',
    visaStatus: 'Active',
    infoStatus: 'complete', missingCount: 0,
    ecName: 'Rosa Santos', ecEmail: 'rosa.santos@gmail.com', ecPhone: '+63-917-111-2222', ecRelationship: 'Mother',
    personal: [
      { label: 'Prefix (EN)',         value: 'Ms.' },
      { label: 'First Name (EN)',      value: 'Maria' },
      { label: 'Middle Name (EN)',     value: '—' },
      { label: 'Last Name (EN)',       value: 'Santos' },
      { label: 'Date of Birth',        value: '12/05/2003' },
      { label: 'Gender',               value: 'Female' },
      { label: 'Religion',             value: 'Roman Catholic' },
      { label: 'Nationality',          value: 'Filipino' },
      { label: 'Home Country',         value: 'Philippines' },
      { label: 'Address in Thailand',  value: '12/3 Moo 4, Nai Mueang, Mueang Khon Kaen 40000' },
      { label: 'Home Address',         value: '45 Rizal Street, Manila, Philippines' },
      { label: 'Phone',                value: '+63-917-000-1234' },
    ],
    passport: [
      { label: 'Passport No.',    value: 'P1234567A' },
      { label: 'Issuing Country', value: 'Philippines' },
      { label: 'Given Name',      value: 'MARIA' },
      { label: 'Surname',         value: 'SANTOS' },
      { label: 'Date of Birth',   value: '12/05/2003' },
      { label: 'Date of Issue',   value: '01/06/2022' },
      { label: 'Expiry Date',     value: '01/06/2027' },
    ],
    visa: [
      { label: 'Visa Type',         value: 'ED (Education)' },
      { label: 'Passport No.',      value: 'P1234567A' },
      { label: 'Place of Issue',    value: 'Royal Thai Embassy, Manila' },
      { label: 'Valid From',        value: '01/08/2025' },
      { label: 'Valid Until',       value: '31/07/2026' },
      { label: 'Number of Entries', value: 'Multiple' },
    ],
    insurance: [
      { label: 'Provider',      value: 'AXA Insurance Thailand' },
      { label: 'Policy No.',    value: 'AXA-2025-55002' },
      { label: 'Coverage Type', value: 'Inpatient + Outpatient' },
      { label: 'Valid From',    value: '01/08/2025' },
      { label: 'Valid Until',   value: '31/07/2026' },
    ],
    passportImageUrl: 'https://wacinfotech.com/images/OS550/passport-thai-mrp.jpg',
    visaImageUrls: ['https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQoiea5WJFKQ_q-vVykcmQbLSlEKWMXs-3vIg&s'],
    insuranceImageUrl: 'https://www.tdi.texas.gov/artwork/compliance/bcbstx.png',
    academicRecordImageUrl: 'https://online.fliphtml5.com/fkehc/cwmu/files/shot.jpg',
    academicHistory: [
      { institution: 'University of Santo Tomas', country: 'Philippines', degree: "Bachelor's Degree", field: 'Computer Science', startYear: '2021', endYear: '2025', gpa: '3.72' },
    ],
    passports: [
      { passportNumber: 'P1234567A', issuingCountry: 'Philippines', issueDate: '01/06/2022', expiryDate: '01/06/2027', isCurrent: true },
    ],
    visas: [
      { passportNo: 'P1234567A', visaType: 'ED', placeOfIssue: 'Manila', validFrom: '01/08/2025', validUntil: '31/07/2026', entries: 'Multiple', isCurrent: true },
    ],
    insurances: [
      { provider: 'AXA Insurance Thailand', policyNumber: 'AXA-2025-55002', coverageType: 'Inpatient + Outpatient', startDate: '01/08/2025', expiryDate: '31/07/2026', isCurrent: true },
    ],
    activity: [
      { date: '01/03/2025', type: 'Registration', detail: 'Documents submitted — pending staff review', status: 'Pending Review' },
    ],
    registrationStatus: 'PENDING_APPROVAL', registrationStep: 2,
  },
};

/* ─── Registration Approve Modal ─────────────────────────── */

const SCHOLARSHIP_OPTIONS = [
  'ทุนลุ่มแม่น้ำโขง',
  'ASEAN & GMS',
  'Self-support',
  'อื่นๆ',
] as const;
const OTHER_SCHOLARSHIP = 'อื่นๆ';

function RegistrationApproveModal({ studentDbId, onClose, onConfirm }: { studentDbId: number; onClose: () => void; onConfirm: () => void }) {
  const modalInputCls = 'w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm text-gray-700 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition bg-white disabled:bg-gray-50 disabled:text-gray-400';
  const modalLabelCls = 'text-xs font-semibold text-gray-600 mb-1 block';

  const [form, setForm] = useState({
    faculty: 'College of Computing',
    enrollmentDate: '',
    expectedGraduation: '',
    startingSemester: '',
    scholarship: '',
    scholarshipOther: '',   // the scholarship name when 'อื่นๆ' is chosen
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.faculty)            e.faculty            = 'Required';
    if (!form.enrollmentDate)     e.enrollmentDate     = 'Required';
    if (!form.expectedGraduation) e.expectedGraduation = 'Required';
    if (!form.startingSemester)   e.startingSemester   = 'Required';
    if (!form.scholarship)        e.scholarship        = 'Required';
    else if (form.scholarship === OTHER_SCHOLARSHIP && !form.scholarshipOther.trim()) e.scholarship = 'Enter the scholarship name';
    if (form.enrollmentDate && form.expectedGraduation && form.expectedGraduation <= form.enrollmentDate) {
      e.expectedGraduation = 'Expected graduation must be after the enrollment date';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleConfirm = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await studentApi.update(studentDbId, {
        faculty: form.faculty,
        enrollmentDate: new Date(form.enrollmentDate).toISOString(),
        expectedGraduation: new Date(form.expectedGraduation).toISOString(),
        startingSemester: form.startingSemester,
        scholarship: form.scholarship === OTHER_SCHOLARSHIP ? form.scholarshipOther.trim() : form.scholarship,
        registrationStatus: 'ACTIVE',
        registrationStep: 2,
      });
      onConfirm();
    } catch {
      setErrors({ general: 'Failed to save. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 rounded-t-2xl">
          <p className="font-semibold text-primary">Complete Registration</p>
          <button onClick={onClose}
            className="flex items-center justify-center w-8 h-8 rounded-xl bg-gray-100 text-gray-500 hover:bg-primary hover:text-white transition-all">
            <RiCloseLine size={16} />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4">
          <p className="text-sm text-gray-500">
            Fill in the student&apos;s academic details to complete their registration.
          </p>

          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Faculty / College <span className="text-red-400">*</span></label>
            <input value={form.faculty} onChange={e => setForm(p => ({ ...p, faculty: e.target.value }))}
              placeholder="e.g. College of Computing"
              className={clsx(modalInputCls, errors.faculty && 'border-red-400')} />
            {errors.faculty && <p className="text-xs text-red-500">{errors.faculty}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className={modalLabelCls}>Enrollment Date <span className="text-red-400">*</span></label>
              <DateSelect value={form.enrollmentDate} onChange={(v) => setForm(p => ({ ...p, enrollmentDate: v }))} />
              {errors.enrollmentDate && <p className="text-xs text-red-500">{errors.enrollmentDate}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <label className={modalLabelCls}>Expected Graduation <span className="text-red-400">*</span></label>
              <DateSelect value={form.expectedGraduation} onChange={(v) => setForm(p => ({ ...p, expectedGraduation: v }))} />
              {errors.expectedGraduation && <p className="text-xs text-red-500">{errors.expectedGraduation}</p>}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Starting Semester <span className="text-red-400">*</span></label>
            <CustomSelect value={form.startingSemester} onChange={(v) => setForm(p => ({ ...p, startingSemester: v }))}
              options={STARTING_SEMESTER_OPTIONS} placeholder="Select semester" />
            {errors.startingSemester && <p className="text-xs text-red-500">{errors.startingSemester}</p>}
          </div>

          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Scholarship <span className="text-red-400">*</span></label>
            <CustomSelect value={form.scholarship} onChange={(v) => setForm(p => ({ ...p, scholarship: v }))}
              options={[...SCHOLARSHIP_OPTIONS]} placeholder="Select scholarship (Self-support if none)" />
            {form.scholarship === OTHER_SCHOLARSHIP && (
              <input value={form.scholarshipOther} onChange={e => setForm(p => ({ ...p, scholarshipOther: e.target.value }))}
                placeholder="Scholarship name"
                className={clsx(modalInputCls, 'mt-2', errors.scholarship && 'border-red-400')} />
            )}
            {errors.scholarship && <p className="text-xs text-red-500">{errors.scholarship}</p>}
          </div>

          {errors.general && <p className="text-sm text-red-500">{errors.general}</p>}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-gray-500 hover:bg-gray-100 transition-all">
            Cancel
          </button>
          <button onClick={handleConfirm} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-primary text-white hover:bg-primary/90 transition-all disabled:opacity-50">
            {saving ? 'Saving…' : 'Approve & Activate'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Registration Reject Modal ──────────────────────────── */

function RegistrationRejectModal({ onClose, onConfirm }: { onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const modalInputCls = 'w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm text-gray-700 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition bg-white';
  const modalLabelCls = 'text-xs font-semibold text-gray-600 mb-1 block';

  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleConfirm = async () => {
    if (!reason.trim()) { setError('Please explain the reason for rejection'); return; }
    setSaving(true);
    try {
      await onConfirm(reason.trim());
    } catch {
      setError('Failed to reject. Please try again.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <p className="font-semibold text-primary">Reject Registration</p>
          <button onClick={onClose}
            className="flex items-center justify-center w-8 h-8 rounded-xl bg-gray-100 text-gray-500 hover:bg-primary hover:text-white transition-all">
            <RiCloseLine size={16} />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4">
          <p className="text-sm text-gray-500">
            The student will see this reason and can fix their information and resubmit.
          </p>

          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Reason for rejection <span className="text-red-400">*</span></label>
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g. Passport image is unclear, please re-upload"
              rows={4}
              className={clsx(modalInputCls, 'resize-none', error && 'border-red-400')}
            />
            {error && <p className="text-xs text-red-500">{error}</p>}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-gray-500 hover:bg-gray-100 transition-all">
            Cancel
          </button>
          <button onClick={handleConfirm} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-red-500 text-white hover:bg-red-600 transition-all disabled:opacity-50">
            {saving ? 'Rejecting…' : 'Reject'}
          </button>
        </div>
      </div>
    </div>
  );
}

const TABS: Tab[] = ['Student Information', 'Passport & Visa', 'Health Insurance', 'Academic Record', 'Dependents', 'Recent Activity', 'Renewal History'];

const visaStatusConfig: Record<VisaStatus, string> = {
  'Active':        'bg-green-100 text-green-700',
  'Expiring Soon': 'bg-yellow-100 text-yellow-700',
  'Expired':       'bg-red-100 text-red-600',
};

/* ─── Helpers ─────────────────────────────────────────────── */

function InfoGrid({ items }: { items: { label: string; value: string }[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {items.map(({ label, value }) => (
        <div key={label} className="flex flex-col gap-1">
          <span className="text-xs font-medium text-primary/50">{label}</span>
          <span className="text-sm font-semibold text-primary">{value || '—'}</span>
        </div>
      ))}
    </div>
  );
}

function CurrentBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
      <RiCheckboxCircleLine size={12} /> Current
    </span>
  );
}

function PastBadge() {
  return (
    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">
      Past
    </span>
  );
}

function HistoryTableHeader({ label }: { label: string }) {
  return (
    <p className="text-xs font-semibold text-primary/50 uppercase tracking-wide mt-6 mb-2">
      {label}
    </p>
  );
}

/* ─── Registration Completion Form ───────────────────────── */

const LEVEL_OPTIONS = ['MASTER', 'PHD'] as const;
const LEVEL_LABELS: Record<string, string> = { MASTER: "Master's (M.Sc.)", PHD: 'Ph.D.' };

const PROGRAMS_BY_LEVEL: Record<string, string[]> = {
  MASTER: [
    'M.Sc. Computer Science and Information Technology',
    'M.Sc. Data Science and Artificial Intelligence (International Program)',
    'M.Sc. Geo-Informatics',
  ],
  PHD: [
    'Ph.D. Computer Science and Information Technology (International Program)',
    'Ph.D. Geo-Informatics',
  ],
};

function AcademicEditModal({
  student,
  studentDbId,
  onClose,
  onSaved,
}: {
  student: ApiStudentDetail;
  studentDbId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const modalInputCls = 'w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm text-gray-700 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition bg-white disabled:bg-gray-50 disabled:text-gray-400';
  const modalLabelCls = 'text-xs font-semibold text-gray-600 mb-1 block';

  const rawScholarship = student.scholarship ?? '';
  const isOtherScholarship = !!rawScholarship && !(SCHOLARSHIP_OPTIONS as readonly string[]).includes(rawScholarship);

  const initialLevel = student.level ?? '';

  const [form, setForm] = useState({
    faculty: student.faculty ?? '',
    level: initialLevel,
    program: student.program ?? '',
    enrollmentDate: student.enrollmentDate ? student.enrollmentDate.slice(0, 10) : '',
    expectedGraduation: student.expectedGraduation ? student.expectedGraduation.slice(0, 10) : '',
    startingSemester: student.startingSemester ?? '',
    scholarship: isOtherScholarship ? OTHER_SCHOLARSHIP : rawScholarship,
    scholarshipOther: isOtherScholarship ? rawScholarship : '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const levelOptions: { label: string; value: string }[] = LEVEL_OPTIONS.map(l => ({ label: LEVEL_LABELS[l], value: l }));
  if (form.level && !(LEVEL_OPTIONS as readonly string[]).includes(form.level)) {
    levelOptions.unshift({ label: form.level, value: form.level });
  }

  const basePrograms = PROGRAMS_BY_LEVEL[form.level] ?? [];
  const programOptions: string[] = [...basePrograms];
  if (form.program && !basePrograms.includes(form.program) && form.level === initialLevel) {
    programOptions.unshift(form.program);
  }

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.faculty.trim())         e.faculty            = 'Required';
    if (!form.level)                  e.level              = 'Required';
    if (!form.program)                e.program            = 'Required';
    if (!form.enrollmentDate)         e.enrollmentDate     = 'Required';
    if (!form.expectedGraduation)     e.expectedGraduation = 'Required';
    if (!form.startingSemester)       e.startingSemester   = 'Required';
    if (!form.scholarship)            e.scholarship        = 'Required';
    else if (form.scholarship === OTHER_SCHOLARSHIP && !form.scholarshipOther.trim())
      e.scholarship = 'Enter the scholarship name';
    if (form.enrollmentDate && form.expectedGraduation && form.expectedGraduation <= form.enrollmentDate) {
      e.expectedGraduation = 'Expected graduation must be after the enrollment date';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await studentApi.update(studentDbId, {
        faculty: form.faculty.trim(),
        level: form.level,
        program: form.program,
        enrollmentDate: new Date(form.enrollmentDate).toISOString(),
        expectedGraduation: new Date(form.expectedGraduation).toISOString(),
        startingSemester: form.startingSemester,
        scholarship: form.scholarship === OTHER_SCHOLARSHIP ? form.scholarshipOther.trim() : form.scholarship,
      });
      toast.success('Academic information updated.');
      onSaved();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrors({ general: msg ?? 'Failed to save. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/40">
      <div className="flex min-h-full items-center justify-center px-4 py-8">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 rounded-t-2xl">
          <p className="font-semibold text-primary">Edit Academic Information</p>
          <button onClick={onClose}
            className="flex items-center justify-center w-8 h-8 rounded-xl bg-gray-100 text-gray-500 hover:bg-primary hover:text-white transition-all">
            <RiCloseLine size={16} />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Faculty / College <span className="text-red-400">*</span></label>
            <input value={form.faculty} onChange={e => setForm(p => ({ ...p, faculty: e.target.value }))}
              placeholder="e.g. College of Computing"
              className={clsx(modalInputCls, errors.faculty && 'border-red-400')} />
            {errors.faculty && <p className="text-xs text-red-500">{errors.faculty}</p>}
          </div>

          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Degree Level <span className="text-red-400">*</span></label>
            <CustomSelect
              value={form.level}
              onChange={v => setForm(p => ({ ...p, level: v, program: '' }))}
              options={levelOptions}
              placeholder="Select level"
              wrapOptions
            />
            {errors.level && <p className="text-xs text-red-500">{errors.level}</p>}
          </div>

          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Program <span className="text-red-400">*</span></label>
            <CustomSelect
              value={form.program}
              onChange={v => setForm(p => ({ ...p, program: v }))}
              options={programOptions}
              placeholder={form.level ? 'Select program' : 'Select level first'}
              disabled={!form.level}
              wrapOptions
              searchable={programOptions.length > 5}
            />
            {errors.program && <p className="text-xs text-red-500">{errors.program}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className={modalLabelCls}>Enrollment Date <span className="text-red-400">*</span></label>
              <DateSelect value={form.enrollmentDate} onChange={v => setForm(p => ({ ...p, enrollmentDate: v }))} />
              {errors.enrollmentDate && <p className="text-xs text-red-500">{errors.enrollmentDate}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <label className={modalLabelCls}>Expected Graduation <span className="text-red-400">*</span></label>
              <DateSelect value={form.expectedGraduation} onChange={v => setForm(p => ({ ...p, expectedGraduation: v }))} />
              {errors.expectedGraduation && <p className="text-xs text-red-500">{errors.expectedGraduation}</p>}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Starting Semester <span className="text-red-400">*</span></label>
            <CustomSelect
              value={form.startingSemester}
              onChange={v => setForm(p => ({ ...p, startingSemester: v }))}
              options={STARTING_SEMESTER_OPTIONS}
              placeholder="Select semester"
            />
            {errors.startingSemester && <p className="text-xs text-red-500">{errors.startingSemester}</p>}
          </div>

          <div className="flex flex-col gap-1">
            <label className={modalLabelCls}>Scholarship <span className="text-red-400">*</span></label>
            <CustomSelect
              value={form.scholarship}
              onChange={v => setForm(p => ({ ...p, scholarship: v }))}
              options={[...SCHOLARSHIP_OPTIONS]}
              placeholder="Select scholarship (Self-support if none)"
            />
            {form.scholarship === OTHER_SCHOLARSHIP && (
              <input value={form.scholarshipOther} onChange={e => setForm(p => ({ ...p, scholarshipOther: e.target.value }))}
                placeholder="Scholarship name"
                className={clsx(modalInputCls, 'mt-2', errors.scholarship && 'border-red-400')} />
            )}
            {errors.scholarship && <p className="text-xs text-red-500">{errors.scholarship}</p>}
          </div>

          {errors.general && <p className="text-sm text-red-500">{errors.general}</p>}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-gray-500 hover:bg-gray-100 transition-all">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-primary text-white hover:bg-primary/90 transition-all disabled:opacity-50">
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}

/* ─── Page ────────────────────────────────────────────────── */

type ApprovalState = 'idle' | 'approved' | 'rejected' | 'approving' | 'rejecting';

export default function StaffStudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>('Student Information');
  const [renewalModal, setRenewalModal] = useState<RenewalModalData | null>(null);
  const [approval, setApproval] = useState<ApprovalState>('idle');
  const [student, setStudent] = useState<ApiStudentDetail | null>(null);
  const [allVisas, setAllVisas] = useState<ApiVisa[]>([]);
  const [allInsurances, setAllInsurances] = useState<ApiHealthInsurance[]>([]);
  const [dependents, setDependents] = useState<ApiDependent[]>([]);
  const [academicDocs, setAcademicDocs] = useState<ApiAcademicDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [showFollowUp, setShowFollowUp] = useState(false);
  const [showAcademicEdit, setShowAcademicEdit] = useState(false);

  useEffect(() => {
    if (!id) return;
    const numId = Number(id);
    Promise.all([
      studentApi.getById(numId),
      visaApi.getAll(numId),
      healthInsuranceApi.getAll(numId),
      dependentApi.getAll(numId),
      academicDocumentApi.getAll(numId),
    ])
      .then(([sRes, vRes, iRes, dRes, aRes]) => {
        setStudent(sRes.data.data);
        setAllVisas(vRes.data.data);
        setAllInsurances(iRes.data.data);
        setDependents(dRes.data.data);
        setAcademicDocs(aRes.data.data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="bg-white w-full flex-1 rounded-2xl p-6 animate-pulse flex flex-col gap-6">
        <div className="h-8 bg-gray-100 rounded w-1/3" />
        <div className="flex gap-6 flex-1">
          <div className="w-64 bg-gray-100 rounded-2xl h-80" />
          <div className="flex-1 bg-gray-100 rounded-2xl h-80" />
        </div>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="bg-white w-full flex-1 rounded-2xl p-8 flex flex-col items-center justify-center gap-4">
        <p className="text-gray-400">Student not found</p>
        <button onClick={() => router.back()} className="text-primary text-sm hover:underline">Back</button>
      </div>
    );
  }

  const numId = Number(id);
  const regStep   = student.registrationStep   ?? 2;
  const regStatus = student.registrationStatus ?? 'ACTIVE';
  const isPending = regStatus === 'PENDING_APPROVAL' && approval === 'idle';
  const needsApproval = isPending && (regStep === 1 || regStep === 2);

  const rawName = [student.titleEn, student.firstNameEn, student.lastNameEn].filter(Boolean).join(' ');
  const initials = rawName
    ? rawName.split(' ').filter(w => /^[A-Z]/i.test(w)).map(w => w[0]).join('').toUpperCase()
    : (student.email ?? '??').slice(0, 2).toUpperCase();

  const visaStatus = getVisaStatus(allVisas);
  const currentPassport = student.passports?.find(p => p.isCurrent) ?? null; // the student may have set none current
  const currentVisa = allVisas.find(v => v.isCurrent) ?? allVisas[0] ?? null;
  const currentInsurance = allInsurances.find(i => i.isCurrent) ?? allInsurances[0] ?? null;

  const hasPersonal = !!(student.firstNameEn || student.lastNameEn);
  const missingCount = [student.firstNameEn, student.nationality, student.email].filter(v => !v).length;

  const personalItems = [
    { label: 'Prefix (EN)',         value: student.titleEn ?? '—' },
    { label: 'First Name (EN)',      value: student.firstNameEn ?? '—' },
    { label: 'Middle Name (EN)',     value: student.middleNameEn ?? '—' },
    { label: 'Last Name (EN)',       value: student.lastNameEn ?? '—' },
    { label: 'Date of Birth',        value: fmt(student.dateOfBirth) },
    { label: 'Gender',               value: student.gender ?? '—' },
    { label: 'Religion',             value: student.religion ?? '—' },
    { label: 'Nationality',          value: student.nationality ?? '—' },
    { label: 'Home Country',         value: student.homeCountry ?? '—' },
    { label: 'Address in Thailand',  value: student.addressInThailand ?? '—' },
    { label: 'Home Address',         value: student.homeAddress ?? '—' },
    { label: 'Phone',                value: student.phone ?? '—' },
  ];

  const passportItems = currentPassport ? [
    { label: 'Passport No.',    value: currentPassport.passportNumber },
    { label: 'Issuing Country', value: currentPassport.issuingCountry },
    { label: 'Place of Issue',  value: currentPassport.placeOfIssue ?? '—' },
    { label: 'Date of Issue',   value: fmt(currentPassport.issueDate) },
    { label: 'Expiry Date',     value: fmt(currentPassport.expiryDate) },
  ] : [];

  const visaItems = currentVisa ? [
    { label: 'Visa Type',       value: currentVisa.visaType },
    { label: 'Issuing Country', value: currentVisa.issuingCountry },
    { label: 'Place of Issue',  value: currentVisa.issuingPlace ?? '—' },
    { label: 'Valid From',      value: fmt(currentVisa.issueDate) },
    { label: 'Valid Until',     value: fmt(currentVisa.expiryDate) },
    { label: 'Entries',         value: currentVisa.entries ?? '—' },
  ] : [];

  const insuranceItems = currentInsurance ? [
    { label: 'Provider',      value: currentInsurance.provider },
    { label: 'Policy No.',    value: currentInsurance.policyNumber ?? '—' },
    { label: 'Coverage Type', value: currentInsurance.coverageType ?? '—' },
    { label: 'Valid From',    value: fmt(currentInsurance.startDate) },
    { label: 'Valid Until',   value: fmt(currentInsurance.expiryDate) },
  ] : [];

  const reloadStudent = () => {
    studentApi.getById(numId)
      .then(res => setStudent(res.data.data))
      .catch(() => {});
  };

  async function handleApprove() {
    try {
      await studentApi.approve(numId);
      setApproval('approved');
      toast.success('Registration approved — student has been notified.');
      reloadStudent();
    } catch {
      toast.error('Failed to approve. Please try again.');
    }
  }

  async function handleReject(reason: string) {
    await studentApi.reject(numId, reason);
    setApproval('rejected');
    toast.error('Registration rejected. The student has been notified.');
  }

  return (
    <div className="bg-white w-full flex-1 rounded-2xl p-6 flex flex-col gap-6">

      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => router.back()}
          className="flex items-center justify-center w-9 h-9 rounded-xl bg-gray-100 text-gray-500 hover:bg-primary hover:text-white transition-all duration-200 shrink-0"
        >
          <RiArrowLeftLine size={18} />
        </button>
        <h1 className="text-2xl font-semibold text-primary flex-1">Student Profile</h1>

        {/* Approve / Reject — shown in header when pending review */}
        {needsApproval && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setApproval('rejecting')}
              className="px-4 py-2 rounded-xl text-sm font-medium border border-primary/30 text-primary hover:bg-primary/5 transition-all"
            >
              Reject
            </button>
            <button
              onClick={() => regStep === 2 ? setApproval('approving') : handleApprove()}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-primary text-white hover:bg-primary/90 transition-all"
            >
              Approve
            </button>
          </div>
        )}
      </div>



      {/* Content */}
      <div className="flex flex-col lg:flex-row gap-6">

        {/* ── Left: Profile Card ── */}
        <div className="lg:w-64 shrink-0 flex flex-col gap-4">

          {/* Avatar */}
          <div className="bg-secondary rounded-2xl p-6 flex flex-col items-center gap-3">
            <div className={clsx('w-20 h-20 rounded-full flex items-center justify-center text-white text-2xl font-bold', rawName ? 'bg-primary' : 'bg-gray-400')}>
              {initials}
            </div>
            <div className="text-center">
              {rawName ? (
                <p className="font-semibold text-primary">{rawName}</p>
              ) : (
                <p className="text-sm text-gray-400 italic">Name not yet provided</p>
              )}
              <p className="text-xs text-gray-400 font-mono mt-0.5">{student.studentId ?? '—'}</p>
              <p className="text-xs text-gray-500 mt-1">{student.nationality ?? ''}</p>
              {isPending && (
                <span className="mt-1 inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
                  Pending Review
                </span>
              )}
            </div>
            {!isPending && (
              <span className={clsx('px-3 py-1 rounded-full text-xs font-medium', visaStatusConfig[visaStatus])}>
                Visa: {visaStatus}
              </span>
            )}
          </div>

          {/* Info Status */}
          {missingCount > 0 ? (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center justify-between gap-3">
              <p className="text-sm text-red-600 font-medium">
                Missing {missingCount} item{missingCount !== 1 ? 's' : ''}
              </p>
              <Button variant="warning" label="Follow Up" onClick={() => setShowFollowUp(true)} />
            </div>
          ) : (
            <div className="bg-green-50 border border-green-200 rounded-2xl p-4">
              <p className="text-sm text-green-700 font-medium">All information completed</p>
            </div>
          )}

          {/* Contact */}
          <div className="bg-secondary rounded-2xl p-5 flex flex-col gap-3">
            <p className="text-xs font-semibold text-primary/60 uppercase tracking-wide">Contact</p>
            <div className="flex items-start gap-2.5 text-sm text-primary">
              <RiMailLine size={15} className="shrink-0 mt-0.5 text-primary/50" />
              <span className="break-all">{student.email ?? '—'}</span>
            </div>
            <div className="flex items-center gap-2.5 text-sm text-primary">
              <RiPhoneLine size={15} className="shrink-0 text-primary/50" />
              <span>{student.phone ?? '—'}</span>
            </div>
            <div className="flex items-start gap-2.5 text-sm text-primary">
              <RiMapPinLine size={15} className="shrink-0 mt-0.5 text-primary/50" />
              <span>{student.addressInThailand ?? student.homeAddress ?? '—'}</span>
            </div>
          </div>

          {/* Emergency Contact */}
          <div className="bg-secondary rounded-2xl p-5 flex flex-col gap-3">
            <p className="text-xs font-semibold text-primary/60 uppercase tracking-wide">Emergency Contact</p>
            <span className="text-sm font-semibold text-primary mt-1">{student.emergencyContact ?? '—'}</span>
            <div className="flex items-start gap-2.5 text-sm text-primary">
              <RiMailLine size={15} className="shrink-0 mt-0.5 text-primary/50" />
              <span className="break-all">{student.emergencyEmail ?? '—'}</span>
            </div>
            <div className="flex items-center gap-2.5 text-sm text-primary">
              <RiPhoneLine size={15} className="shrink-0 text-primary/50" />
              <span>{student.emergencyPhone ?? '—'}</span>
            </div>
            <div className="flex items-center gap-2.5 text-sm text-primary">
              <BsPeopleFill size={15} className="shrink-0 text-primary/50" />
              <span>{student.emergencyRelation ?? '—'}</span>
            </div>
          </div>
        </div>

        {/* ── Right: Tabs ── */}
        <div className="flex-1 flex flex-col gap-4 min-w-0">

          {/* Tab Bar */}
          <div className="flex flex-wrap gap-1 border-b border-gray-100 pb-1">
            {TABS.map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={clsx(
                  'px-3 py-2 rounded-t-xl text-xs sm:text-sm font-medium transition-all duration-200 whitespace-nowrap',
                  activeTab === tab
                    ? 'bg-primary text-white'
                    : 'text-gray-500 hover:bg-gray-100 hover:text-primary'
                )}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* ── Student Information ── */}
          {activeTab === 'Student Information' && (
            <div className="flex flex-col gap-3">
              {hasPersonal ? (
                <div className="bg-secondary rounded-2xl p-6">
                  <InfoGrid items={personalItems} />
                </div>
              ) : (
                <div className="py-12 text-center text-gray-400 text-sm">
                  No information yet.
                </div>
              )}
            </div>
          )}

          {/* ── Passport & Visa ── */}
          {activeTab === 'Passport & Visa' && (
            <div className="flex flex-col gap-3">
              {passportItems.length > 0 ? (
                <div className="flex flex-col lg:flex-row gap-4">
                  {/* Passport column */}
                  <div className="flex-1 flex flex-col gap-3">
                    <div className="bg-secondary rounded-2xl p-6 flex flex-col gap-4">
                      <p className="text-sm font-semibold text-primary">Passport Information</p>
                      <InfoGrid items={passportItems} />
                    </div>
                    {currentPassport?.imageUrl && (
                      <img src={currentPassport.imageUrl} alt="Passport"
                        className="w-full md:w-3/5 object-cover rounded-xl bg-gray-200"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                    )}
                  </div>
                  {/* Visa column */}
                  <div className="flex-1 flex flex-col gap-3">
                    <div className="bg-secondary rounded-2xl p-6 flex flex-col gap-4">
                      <p className="text-sm font-semibold text-primary">Visa Information</p>
                      <InfoGrid items={visaItems} />
                    </div>
                    {currentVisa?.imageUrl && (
                      <img src={currentVisa.imageUrl} alt="Visa stamp"
                        className="h-36 w-full object-contain rounded-xl bg-gray-200"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-gray-400 text-sm">
                  No passport or visa data — student has not submitted documents yet.
                </div>
              )}
            </div>
          )}

          {/* ── Health Insurance ── */}
          {activeTab === 'Health Insurance' && (
            <div className="flex flex-col gap-3">
              {insuranceItems.length > 0 ? (
                <div className="flex flex-col lg:flex-row gap-4">
                  <div className="flex-1 bg-secondary rounded-2xl p-6 flex flex-col gap-4">
                    <InfoGrid items={insuranceItems} />
                  </div>
                  {currentInsurance?.fileUrl && (
                    <img src={currentInsurance.fileUrl} alt="Insurance"
                      className="w-full lg:w-1/2 object-cover rounded-xl bg-gray-200"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                  )}
                </div>
              ) : (
                <div className="py-12 text-center text-gray-400 text-sm">
                  No insurance data — student has not submitted documents yet.
                </div>
              )}
            </div>
          )}


          {/* ── Academic Record ── */}
          {activeTab === 'Academic Record' && (
            <div className="flex flex-col gap-4">
              <div className="bg-secondary rounded-2xl p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-primary">Academic Information</p>
                  {regStatus === 'ACTIVE' && regStep === 2 && (
                    <button
                      onClick={() => setShowAcademicEdit(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-primary bg-white border border-primary/20 hover:bg-primary hover:text-white transition-all"
                    >
                      <RiEditLine size={13} /> Edit
                    </button>
                  )}
                </div>
                <InfoGrid items={[
                  { label: 'Faculty',              value: student.faculty ?? '—' },
                  { label: 'Program',              value: student.program ?? '—' },
                  { label: 'Level',                value: student.level ?? '—' },
                  { label: 'Enrollment Date',      value: fmt(student.enrollmentDate) },
                  { label: 'Expected Graduation',  value: fmt(student.expectedGraduation) },
                  { label: 'Starting Semester',    value: semesterLabel(student.startingSemester) },
                  { label: 'Scholarship',          value: student.scholarship ?? '—' },
                ]} />
              </div>
              {academicDocs.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold text-primary/50 uppercase tracking-wide">Academic Documents</p>
                  <div className="border border-gray-100 rounded-2xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Type</th>
                          <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Institution</th>
                          <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Issue Date</th>
                          <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Document</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {academicDocs.map(doc => (
                          <tr key={doc.id}>
                            <td className="py-3 px-4 text-primary font-medium">{doc.docType}</td>
                            <td className="py-3 px-4 text-primary">{doc.institution}</td>
                            <td className="py-3 px-4 text-primary">{fmt(doc.issueDate)}</td>
                            <td className="py-3 px-4">
                              {doc.fileUrl ? (
                                <button type="button" onClick={() => setPreviewImage(doc.fileUrl)}>
                                  <img src={doc.fileUrl} alt={doc.docType}
                                    className="h-12 w-16 object-cover rounded-lg bg-gray-100 border border-gray-200 hover:opacity-80 transition cursor-pointer"
                                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                                </button>
                              ) : (
                                <span className="text-gray-400 text-xs">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Dependents ── */}
          {activeTab === 'Dependents' && (
            <div className="bg-secondary rounded-2xl p-6">
              {dependents.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-6">No dependents recorded</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="text-left py-2 px-3 font-semibold text-primary/70 text-xs">Name</th>
                      <th className="text-left py-2 px-3 font-semibold text-primary/70 text-xs">Relation</th>
                      <th className="text-left py-2 px-3 font-semibold text-primary/70 text-xs">Nationality</th>
                      <th className="text-left py-2 px-3 font-semibold text-primary/70 text-xs">Passport No.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dependents.map((d) => (
                      <tr key={d.id} className="border-b border-gray-100 last:border-none">
                        <td className="py-2.5 px-3 text-primary font-medium">{[d.firstName, d.lastName].filter(Boolean).join(' ')}</td>
                        <td className="py-2.5 px-3 text-gray-500">{d.relationship}</td>
                        <td className="py-2.5 px-3 text-gray-500">{d.nationality}</td>
                        <td className="py-2.5 px-3 font-mono text-gray-500 text-xs">{d.passportNumber ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* ── Recent Activity ── */}
          {activeTab === 'Recent Activity' && (
            <div className="py-12 text-center text-gray-400 text-sm">
              No recent activity recorded
            </div>
          )}

          {/* ── Renewal History ── */}
          {activeTab === 'Renewal History' && (
            <div className="flex flex-col gap-5">

              {/* PASSPORT */}
              <div>
                <p className="text-xs font-semibold text-primary/50 uppercase tracking-wide mb-2">Passport History</p>
                <div className="border border-gray-100 rounded-2xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Passport No.</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Issuing Country</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Issue Date</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Expiry Date</th>
                        <th className="text-center py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {student.passports?.length ? student.passports.map((p) => (
                        <tr key={p.id}
                          onClick={() => setRenewalModal({ kind: 'passport', data: {
                            passportNumber: p.passportNumber,
                            issuingCountry: p.issuingCountry,
                            issueDate: fmt(p.issueDate),
                            expiryDate: fmt(p.expiryDate),
                            isCurrent: p.isCurrent,
                            imageUrl: p.imageUrl ?? undefined,
                            mrzLine1: p.mrzLine1 ?? undefined,
                            mrzLine2: p.mrzLine2 ?? undefined,
                            extraItems: passportItems,
                          }})}
                          className={clsx('cursor-pointer hover:bg-secondary/40 transition', p.isCurrent && 'bg-green-50/40')}>
                          <td className="py-3 px-4 font-mono text-primary font-medium">{p.passportNumber}</td>
                          <td className="py-3 px-4 text-primary">{p.issuingCountry}</td>
                          <td className="py-3 px-4 text-primary">{fmt(p.issueDate)}</td>
                          <td className="py-3 px-4 text-primary">{fmt(p.expiryDate)}</td>
                          <td className="py-3 px-4 text-center">{p.isCurrent ? <CurrentBadge /> : <PastBadge />}</td>
                        </tr>
                      )) : (
                        <tr><td colSpan={5} className="py-6 text-center text-gray-400 text-sm">No passport records</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* VISA */}
              <div>
                <p className="text-xs font-semibold text-primary/50 uppercase tracking-wide mb-2">Visa History</p>
                <div className="border border-gray-100 rounded-2xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Passport No.</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Visa Type</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Valid From</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Valid Until</th>
                        <th className="text-center py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {allVisas.length ? allVisas.map((v) => (
                        <tr key={v.id}
                          onClick={() => setRenewalModal({ kind: 'visa', data: {
                            passportNo: '—',
                            visaType: v.visaType,
                            placeOfIssue: v.issuingPlace ?? '—',
                            validFrom: fmt(v.issueDate),
                            validUntil: fmt(v.expiryDate),
                            entries: v.entries ?? '—',
                            isCurrent: v.isCurrent,
                            imageUrls: v.imageUrl ? [v.imageUrl] : undefined,
                          }})}
                          className={clsx('cursor-pointer hover:bg-secondary/40 transition', v.isCurrent && 'bg-green-50/40')}>
                          <td className="py-3 px-4 font-mono text-primary">{v.visaNumber ?? '—'}</td>
                          <td className="py-3 px-4 text-primary font-medium">{v.visaType}</td>
                          <td className="py-3 px-4 text-primary">{fmt(v.issueDate)}</td>
                          <td className="py-3 px-4 text-primary">{fmt(v.expiryDate)}</td>
                          <td className="py-3 px-4 text-center">{v.isCurrent ? <CurrentBadge /> : <PastBadge />}</td>
                        </tr>
                      )) : (
                        <tr><td colSpan={5} className="py-6 text-center text-gray-400 text-sm">No visa records</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* HEALTH INSURANCE */}
              <div>
                <p className="text-xs font-semibold text-primary/50 uppercase tracking-wide mb-2">Health Insurance History</p>
                <div className="border border-gray-100 rounded-2xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Provider</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Policy No.</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Start Date</th>
                        <th className="text-left py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Expiry Date</th>
                        <th className="text-center py-3 px-4 font-semibold text-primary/60 text-xs uppercase tracking-wide">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {allInsurances.length ? allInsurances.map((ins) => (
                        <tr key={ins.id}
                          onClick={() => setRenewalModal({ kind: 'insurance', data: {
                            provider: ins.provider,
                            policyNumber: ins.policyNumber ?? '—',
                            coverageType: ins.coverageType ?? '—',
                            startDate: fmt(ins.startDate),
                            expiryDate: fmt(ins.expiryDate),
                            isCurrent: ins.isCurrent,
                            imageUrl: ins.fileUrl ?? undefined,
                          }})}
                          className={clsx('cursor-pointer hover:bg-secondary/40 transition', ins.isCurrent && 'bg-green-50/40')}>
                          <td className="py-3 px-4 text-primary font-medium">{ins.provider}</td>
                          <td className="py-3 px-4 font-mono text-primary">{ins.policyNumber ?? '—'}</td>
                          <td className="py-3 px-4 text-primary">{fmt(ins.startDate)}</td>
                          <td className="py-3 px-4 text-primary">{fmt(ins.expiryDate)}</td>
                          <td className="py-3 px-4 text-center">{ins.isCurrent ? <CurrentBadge /> : <PastBadge />}</td>
                        </tr>
                      )) : (
                        <tr><td colSpan={5} className="py-6 text-center text-gray-400 text-sm">No insurance records</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

        </div>
      </div>

      {renewalModal && (
        <RenewalDetailModal
          record={renewalModal}
          onClose={() => setRenewalModal(null)}
        />
      )}

      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            onClick={() => setPreviewImage(null)}
            className="absolute top-5 right-5 w-9 h-9 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition"
          >
            <RiCloseLine size={20} />
          </button>
          <img
            src={previewImage}
            alt="Document preview"
            className="max-w-full max-h-[85vh] object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {approval === 'approving' && (
        <RegistrationApproveModal
          studentDbId={numId}
          onClose={() => setApproval('idle')}
          onConfirm={() => {
            setApproval('approved');
            toast.success('Registration approved — academic information saved.');
            reloadStudent();
          }}
        />
      )}

      {showAcademicEdit && (
        <AcademicEditModal
          student={student}
          studentDbId={numId}
          onClose={() => setShowAcademicEdit(false)}
          onSaved={reloadStudent}
        />
      )}

      {approval === 'rejecting' && (
        <RegistrationRejectModal
          onClose={() => setApproval('idle')}
          onConfirm={handleReject}
        />
      )}

      {showFollowUp && (
        <FollowUpModal
          studentDbId={numId}
          studentName={rawName || student.studentId || 'Student'}
          alertType={missingCount > 0 ? `Missing ${missingCount} item${missingCount !== 1 ? 's' : ''}` : 'Profile follow-up'}
          onClose={() => setShowFollowUp(false)}
        />
      )}

    </div>
  );
}
