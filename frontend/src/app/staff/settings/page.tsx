'use client';

import { useState, useEffect, useCallback } from 'react';
import type { IconType } from 'react-icons';
import { templateApi, requestTypeApi, emailTemplateApi, templateVariableApi, type ApiRequestType, type ApiTemplateVariable, type SelectOption } from '@/lib/api';
import toast from 'react-hot-toast';
import { clsx } from 'clsx';
import DocTemplateModal, { DocTemplate } from '@/components/DocTemplateModal';
import EmailTemplateModal, { EmailTemplate } from '@/components/EmailTemplateModal';
import TemplateVariableModal from '@/components/TemplateVariableModal';
import {
  RiEditLine, RiDeleteBinLine, RiFileTextLine, RiMailLine, RiAddLine, RiClipboardLine,
  RiCheckLine, RiCloseLine, RiGridLine,
  RiPlaneLine, RiPassportLine, RiHospitalLine, RiGraduationCapLine, RiBuilding2Line,
  RiFileList2Line, RiFileTextLine as RiFileTextLine2, RiFileCopyLine, RiFileUserLine,
  RiUserLine, RiUserSettingsLine, RiGroupLine, RiContactsLine,
  RiHome3Line, RiMapPin2Line, RiGlobalLine, RiBriefcaseLine,
  RiBankLine, RiShieldLine, RiLockLine, RiSettings3Line,
  RiAlertLine, RiInformationLine, RiQuestionLine, RiSendPlaneLine,
  RiHeartPulseLine, RiBookOpenLine, RiCalendarLine, RiExchangeLine,
} from 'react-icons/ri';

type Tab = 'Document Templates' | 'Email Templates' | 'Request Types' | 'Variables';
const TABS: Tab[] = ['Document Templates', 'Email Templates', 'Request Types', 'Variables'];

// Keep this in sync with buildStudentVariables() in
// backend/src/services/domain/studentEmail.service.ts — anything listed
// here must actually be filled in when the email is sent, or it's a trap.
const EMAIL_VARIABLES = [
  '{{student_name}}', '{{student_id}}', '{{email}}', '{{program}}', '{{faculty}}',
  '{{visa_type}}', '{{visa_expiry_date}}', '{{visa_days_remaining}}',
  '{{passport_number}}', '{{passport_expiry_date}}', '{{passport_days_remaining}}',
  '{{health_insurance_provider}}', '{{health_insurance_policy_number}}',
  '{{health_insurance_type}}', '{{health_insurance_expiry_date}}', '{{health_insurance_days_remaining}}',
];

/* ─── Icon Picker (react-icons) ───────────────────────────── */
const ICON_MAP: Record<string, IconType> = {
  RiPlaneLine,
  RiPassportLine,
  RiHospitalLine,
  RiGraduationCapLine,
  RiBuilding2Line,
  RiFileList2Line,
  RiFileTextLine2,
  RiFileCopyLine,
  RiFileUserLine,
  RiUserLine,
  RiUserSettingsLine,
  RiGroupLine,
  RiContactsLine,
  RiHome3Line,
  RiMapPin2Line,
  RiGlobalLine,
  RiBriefcaseLine,
  RiBankLine,
  RiShieldLine,
  RiLockLine,
  RiSettings3Line,
  RiAlertLine,
  RiInformationLine,
  RiQuestionLine,
  RiSendPlaneLine,
  RiHeartPulseLine,
  RiBookOpenLine,
  RiCalendarLine,
  RiExchangeLine,
  RiClipboardLine,
};

function IconComponent({ iconKey, size = 18, className }: { iconKey: string; size?: number; className?: string }) {
  const Icon = ICON_MAP[iconKey];
  return Icon ? <Icon size={size} className={className} /> : <RiClipboardLine size={size} className={className} />;
}

function IconPicker({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  const [open, setOpen] = useState(false);
  const SelectedIcon = value ? ICON_MAP[value] : null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:border-primary text-sm transition min-w-[110px]"
      >
        {SelectedIcon
          ? <SelectedIcon size={18} className="text-primary" />
          : <RiGridLine size={18} className="text-gray-400" />}
        <span className="text-gray-500 text-xs">{value ? 'Change icon' : 'Select icon'}</span>
      </button>

      {open && (
        <div className="absolute z-50 top-full mt-1.5 left-0 bg-white border border-gray-200 rounded-2xl shadow-xl p-3 w-80">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-gray-500">Choose an icon</p>
            <button type="button" onClick={() => { onChange(''); setOpen(false); }}
              className="text-xs text-gray-400 hover:text-red-500 transition flex items-center gap-1">
              <RiCloseLine size={13} /> No icon
            </button>
          </div>
          <div className="grid grid-cols-8 gap-1">
            {Object.entries(ICON_MAP).map(([key, Icon]) => (
              <button
                key={key}
                type="button"
                title={key.replace(/^Ri/, '').replace(/Line$|Fill$/, '')}
                onClick={() => { onChange(key); setOpen(false); }}
                className={clsx(
                  'w-9 h-9 flex items-center justify-center rounded-lg hover:bg-primary/10 hover:text-primary transition',
                  value === key ? 'bg-primary/10 text-primary ring-2 ring-primary' : 'text-gray-500'
                )}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


/* ─── Mock data ─────────────────────────────────────────────── */
const initialDocTemplates: DocTemplate[] = [
  {
    id: 1, name: 'Leave Request Form', description: 'แบบฟอร์มขอออกนอกประเทศ (CP KKU)',
    isActive: true,
    variables: ['{{student_name}}', '{{student_id}}', '{{student_title}}', '{{thai_tel}}', '{{email}}',
      '{{education_level}}', '{{funding_type}}', '{{scholarship_name}}', '{{program}}',
      '{{destination}}', '{{purpose}}', '{{duration_days}}', '{{leave_start}}', '{{leave_end}}',
      '{{visa_expiry}}', '{{advisor_name}}', '{{date}}'],
    body: `Dear Dean of the College of Computing,

I am ({{student_title}}) {{student_name}} Student ID no. {{student_id}}
Thai Tel. no. {{thai_tel}} E-mail {{email}}
Education Level: {{education_level}}
I am a {{funding_type}} ({{scholarship_name}}) student in {{program}} program at the College of Computing, Khon Kaen University.

I would like to temporarily leave Thailand to visit {{destination}} for:
{{purpose}}

Duration of leave is {{duration_days}} starting from {{leave_start}} to {{leave_end}}
My visa expires in {{visa_expiry}}, and I already applied for a re-entry permit.

Student Signature: {{student_name}}
Date: {{date}}`,
  },
  {
    id: 2, name: 'Enrollment Certificate', description: 'หนังสือรับรองการเป็นนักศึกษา',
    isActive: true,
    variables: ['{{student_name}}', '{{student_id}}', '{{program}}', '{{date}}'],
    body: `This is to certify that {{student_name}} (Student ID: {{student_id}}) is currently enrolled in the {{program}} program at the College of Computing, Khon Kaen University.\n\nIssued on: {{date}}`,
  },
  {
    id: 3, name: 'Travel Letter', description: 'หนังสือรับรองการเดินทาง',
    isActive: false,
    variables: ['{{student_name}}', '{{destination}}', '{{date}}'],
    body: `This letter is to confirm that {{student_name}} has been granted permission to travel to {{destination}}.\n\nIssued on: {{date}}`,
  },
];

const initialEmailTemplates: EmailTemplate[] = [
  {
    id: 1, name: 'Visa Expiry Warning',
    subject: 'แจ้งเตือน: วีซ่าของคุณใกล้หมดอายุ',
    isActive: true,
    variables: ['{{student_name}}', '{{visa_expiry_date}}', '{{days_remaining}}'],
    body: 'เรียน {{student_name}},\n\nวีซ่าของท่านจะหมดอายุในอีก {{days_remaining}} วัน ({{visa_expiry_date}}) กรุณาต่อวีซ่าโดยด่วน...',
  },
  {
    id: 2, name: 'Registration Approved',
    subject: 'ยืนยัน: การลงทะเบียนของคุณได้รับการอนุมัติ',
    isActive: true,
    variables: ['{{student_name}}', '{{student_id}}'],
    body: 'เรียน {{student_name}},\n\nการลงทะเบียนรหัส {{student_id}} ได้รับการอนุมัติแล้ว...',
  },
  {
    id: 3, name: 'Request Update',
    subject: 'อัปเดต: สถานะคำร้องของคุณ',
    isActive: true,
    variables: ['{{student_name}}', '{{request_type}}', '{{status}}'],
    body: 'เรียน {{student_name}},\n\nคำร้อง {{request_type}} ของท่านมีการอัปเดตสถานะเป็น {{status}}...',
  },
];

/* ─── Status badge ───────────────────────────────────────────── */
function StatusBadge({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle}
      className={clsx(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-all',
        active ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
      )}>
      <span className={clsx('w-1.5 h-1.5 rounded-full', active ? 'bg-green-500' : 'bg-gray-400')} />
      {active ? 'Active' : 'Inactive'}
    </button>
  );
}

/* ─── Delete confirm dialog ──────────────────────────────────── */
function DeleteDialog({ title = 'Delete', name, onConfirm, onCancel }: { title?: string; name: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onCancel}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm mx-4 p-6 flex flex-col gap-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
            <RiDeleteBinLine size={18} className="text-red-500" />
          </div>
          <div>
            <p className="font-semibold text-gray-900">{title}</p>
            <p className="text-sm text-gray-500 mt-0.5">Are you sure you want to delete <strong>&ldquo;{name}&rdquo;</strong>? This cannot be undone.</p>
          </div>
        </div>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="px-4 py-2 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 transition-all">Cancel</button>
          <button onClick={onConfirm} className="px-4 py-2 rounded-xl bg-red-500 text-white text-sm font-medium hover:bg-red-600 transition-all">Delete</button>
        </div>
      </div>
    </div>
  );
}



/* ─── Email Templates Tab ────────────────────────────────────── */
function EmailTemplatesTab() {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<null | 'create' | EmailTemplate>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmailTemplate | null>(null);

  useEffect(() => {
    emailTemplateApi.getAll()
      .then(res => setTemplates(res.data.data.map(t => ({
        id: t.id,
        name: t.name,
        subject: t.subject,
        body: t.body,
        isActive: t.isActive,
        variables: t.variables ? JSON.parse(t.variables) : [],
      }))))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (data: Partial<EmailTemplate> & { id?: number }) => {
    try {
      if (modal === 'create' || !data.id) {
        const res = await emailTemplateApi.create({
          name: data.name ?? '',
          subject: data.subject ?? '',
          body: data.body ?? '',
          variables: data.variables ?? [],
          isActive: data.isActive ?? true,
        });
        const t = res.data.data;
        setTemplates(prev => [...prev, { id: t.id, name: t.name, subject: t.subject, body: t.body, isActive: t.isActive, variables: t.variables ? JSON.parse(t.variables) : [] }]);
      } else {
        await emailTemplateApi.update(data.id, {
          name: data.name,
          subject: data.subject,
          body: data.body,
          variables: data.variables,
          isActive: data.isActive,
        });
        setTemplates(prev => prev.map(t => t.id === data.id ? { ...t, ...data } as EmailTemplate : t));
      }
    } catch (e) {
      console.error('Failed to save email template:', e);
    }
    setModal(null);
  };

  async function handleToggle(t: EmailTemplate) {
    try {
      await emailTemplateApi.update(t.id, { isActive: !t.isActive });
      setTemplates(prev => prev.map(x => x.id === t.id ? { ...x, isActive: !x.isActive } : x));
    } catch (e) {
      console.error('Failed to toggle:', e);
    }
  }

  async function handleTest(id: number, to: string, variables: Record<string, string>) {
    await emailTemplateApi.test(id, to, variables);
  }

  async function handleDelete(target: EmailTemplate) {
    try {
      await emailTemplateApi.delete(target.id);
      setTemplates(prev => prev.filter(t => t.id !== target.id));
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'Failed to delete template');
    }
    setDeleteTarget(null);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-400 font-medium">{templates.length} template{templates.length !== 1 ? 's' : ''}</p>
        <button onClick={() => setModal('create')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 active:scale-95 transition-all shadow-sm">
          <RiAddLine size={16} /> New Template
        </button>
      </div>

      {/* Cards */}
      {loading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map(i => <div key={i} className="h-16 bg-gray-100 rounded-2xl animate-pulse" />)}
        </div>
      ) : templates.length === 0 ? (
        <div className="py-16 text-center text-gray-400 text-sm border-2 border-dashed border-gray-200 rounded-2xl">
          No templates yet. Click <strong>+ New Template</strong> to create one.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {templates.map(t => (
            <div key={t.id}
              className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4 rounded-2xl border border-gray-100 bg-white hover:border-primary/20 hover:shadow-sm transition-all group">
              <div className={clsx('hidden sm:flex w-10 h-10 rounded-xl items-center justify-center shrink-0',
                t.isActive ? 'bg-[#DEEBFF] text-primary' : 'bg-gray-100 text-gray-400')}>
                <RiMailLine size={18} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-primary truncate">{t.name}</p>
                <p className="text-xs text-gray-400 truncate mt-0.5">{t.subject}</p>
              </div>
              <StatusBadge active={t.isActive} onToggle={() => handleToggle(t)} />
              <div className="flex items-center gap-1.5 shrink-0">
                <button onClick={() => setModal(t)} title="Edit"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-primary/10 hover:text-primary transition">
                  <RiEditLine size={15} />
                </button>
                <button onClick={() => setDeleteTarget(t)} title="Delete"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-red-50 hover:text-red-500 transition">
                  <RiDeleteBinLine size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modal !== null && (
        <EmailTemplateModal template={modal === 'create' ? null : modal} isCreate={modal === 'create'}
          allVariables={EMAIL_VARIABLES} onSave={handleSave} onTest={handleTest} onClose={() => setModal(null)} />
      )}
      {deleteTarget && (
        <DeleteDialog name={deleteTarget.name}
          onConfirm={() => handleDelete(deleteTarget!)}
          onCancel={() => setDeleteTarget(null)} />
      )}
    </div>
  );
}

/* ─── Request Types ──────────────────────────────────────────── */
type RequestType = {
  id: number;
  name: string;
  icon: string;
  description: string;
  isActive: boolean;
  requiredDocumentIds: number[];
};

const initialRequestTypes: RequestType[] = [
  { id: 1, name: 'Visa Extension',  icon: 'RiPassportLine',   description: 'ยื่นคำร้องขอต่ออายุวีซ่านักศึกษา', isActive: true,  requiredDocumentIds: [2] },
  { id: 2, name: 'Leave Request',   icon: 'RiPlaneLine',      description: 'ขออนุญาตออกนอกประเทศชั่วคราว',    isActive: true,  requiredDocumentIds: [1, 3] },
  { id: 3, name: 'Name Change',     icon: 'RiFileUserLine',   description: 'ขอเปลี่ยนชื่อ-นามสกุลในระบบ',     isActive: true,  requiredDocumentIds: [] },
  { id: 4, name: 'Address Update',  icon: 'RiHome3Line',      description: 'แจ้งเปลี่ยนที่อยู่ปัจจุบัน',       isActive: false, requiredDocumentIds: [] },
];

type RequestTypeModalProps = {
  item: RequestType | null;
  docTemplates: DocTemplate[];
  onSave: (data: Omit<RequestType, 'id'> & { id?: number }) => void;
  onClose: () => void;
};

function RequestTypeModal({ item, docTemplates, onSave, onClose }: RequestTypeModalProps) {
  const [name, setName] = useState(item?.name ?? '');
  const [icon, setIcon] = useState(item?.icon ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [requiredDocumentIds, setRequiredDocumentIds] = useState<number[]>(item?.requiredDocumentIds ?? []);

  const toggleDoc = (id: number) =>
    setRequiredDocumentIds(prev =>
      prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]
    );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({ id: item?.id, name: name.trim(), icon, description: description.trim(), isActive, requiredDocumentIds });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg mx-4 p-6 flex flex-col gap-5 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#DEEBFF] flex items-center justify-center shrink-0">
            {icon
              ? <IconComponent iconKey={icon} size={18} className="text-primary" />
              : <RiClipboardLine size={18} className="text-primary" />}
          </div>
          <h2 className="text-base font-bold text-primary">{item ? 'Edit Request Type' : 'New Request Type'}</h2>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {/* Icon */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-gray-600">Icon <span className="text-gray-400 font-normal">(optional)</span></label>
            <IconPicker value={icon} onChange={setIcon} />
          </div>

          {/* Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-gray-600">Name <span className="text-red-400">*</span></label>
            <input
              value={name} onChange={e => setName(e.target.value)}
              placeholder="e.g. Leave Request"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition"
            />
          </div>

          {/* Description */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-gray-600">Description</label>
            <textarea
              value={description} onChange={e => setDescription(e.target.value)}
              rows={2}
              placeholder="Brief description shown to students..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition resize-none"
            />
          </div>

          {/* Required Documents */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-gray-600">Required Documents <span className="text-gray-400 font-normal">(student must attach)</span></label>
            {docTemplates.filter(t => t.isActive).length === 0 ? (
              <p className="text-xs text-gray-400 italic">No active document templates available.</p>
            ) : (
              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-1">
                {docTemplates.filter(t => t.isActive).map(doc => {
                  const checked = requiredDocumentIds.includes(doc.id);
                  return (
                    <label key={doc.id} className="flex items-center gap-3 p-2.5 rounded-xl border border-gray-100 hover:border-primary/20 hover:bg-primary/5 cursor-pointer transition">
                      <div
                        onClick={() => toggleDoc(doc.id)}
                        className={clsx(
                          'w-4 h-4 rounded flex items-center justify-center shrink-0 border transition',
                          checked ? 'bg-primary border-primary' : 'border-gray-300 bg-white'
                        )}
                      >
                        {checked && <RiCheckLine size={11} className="text-white" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-700 truncate">{doc.name}</p>
                        {doc.description && <p className="text-xs text-gray-400 truncate">{doc.description}</p>}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Toggles */}
          <div className="flex flex-col gap-3 pt-1 border-t border-gray-100">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <div
                onClick={() => setIsActive(v => !v)}
                className={clsx(
                  'relative w-9 h-5 rounded-full transition-colors shrink-0',
                  isActive ? 'bg-primary' : 'bg-gray-200'
                )}>
                <span className={clsx(
                  'absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform',
                  isActive ? 'translate-x-4' : 'translate-x-0'
                )} />
              </div>
              <span className="text-sm text-gray-700">Active (visible to students)</span>
            </label>
          </div>

          {/* Actions */}
          <div className="flex gap-3 justify-end">
            <button type="button" onClick={onClose}
              className="px-4 py-2 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 transition-all">
              Cancel
            </button>
            <button type="submit"
              className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 active:scale-95 transition-all shadow-sm">
              {item ? 'Save Changes' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RequestTypesTab({
  docTemplates,
  types,
  onRefresh,
}: {
  docTemplates: DocTemplate[];
  types: RequestType[];
  onRefresh: () => void;
}) {
  const [modal, setModal] = useState<null | 'create' | RequestType>(null);
  const [deleteTarget, setDeleteTarget] = useState<RequestType | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async (data: Omit<RequestType, 'id'> & { id?: number }) => {
    setSaving(true);
    try {
      const payload = {
        name: data.name,
        description: data.description,
        icon: data.icon,
        isActive: data.isActive,
        documentTemplateIds: data.requiredDocumentIds,
      };
      if (!data.id) {
        await requestTypeApi.create(payload);
      } else {
        await requestTypeApi.update(data.id, payload);
      }
      onRefresh();
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
      setModal(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await requestTypeApi.delete(deleteTarget.id);
      onRefresh();
    } catch (e) { console.error(e); }
    setDeleteTarget(null);
  };

  const handleToggle = async (t: RequestType) => {
    try {
      await requestTypeApi.update(t.id, { isActive: !t.isActive });
      onRefresh();
    } catch (e) { console.error(e); }
  };

  // Map doc id → name for chips
  const docMap = Object.fromEntries(docTemplates.map(d => [d.id, d.name]));

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-400 font-medium">{types.length} type{types.length !== 1 ? 's' : ''}</p>
        <button onClick={() => setModal('create')} disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 active:scale-95 transition-all shadow-sm">
          <RiAddLine size={16} /> New Request Type
        </button>
      </div>

      {/* Cards */}
      {types.length === 0 ? (
        <div className="py-16 text-center text-gray-400 text-sm border-2 border-dashed border-gray-200 rounded-2xl">
          No request types yet. Click <strong>+ New Request Type</strong> to create one.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {types.map(t => (
            <div key={t.id}
              className="flex items-start gap-3 sm:gap-4 p-3 sm:p-4 rounded-2xl border border-gray-100 bg-white hover:border-primary/20 hover:shadow-sm transition-all group">
              {/* Icon */}
              <div className={clsx(
                'hidden sm:flex w-10 h-10 rounded-xl items-center justify-center shrink-0',
                t.isActive ? 'bg-[#DEEBFF] text-primary' : 'bg-gray-100 text-gray-400'
              )}>
                <IconComponent iconKey={t.icon} size={18} />
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-primary truncate">{t.name}</p>
                </div>
                <p className="text-xs text-gray-400 truncate mt-0.5">{t.description || '—'}</p>
                {/* Document chips */}
                {t.requiredDocumentIds.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap mt-2">
                    <RiFileTextLine size={12} className="text-gray-400 shrink-0" />
                    {t.requiredDocumentIds.map(docId => (
                      <span key={docId} className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 text-xs font-medium">
                        {docMap[docId] ?? `Doc #${docId}`}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Right side */}
              <div className="flex items-center gap-1 sm:gap-2 shrink-0 self-start mt-0.5">
                <StatusBadge active={t.isActive} onToggle={() => handleToggle(t)} />
                <button onClick={() => setModal(t)} title="Edit"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-primary/10 hover:text-primary transition">
                  <RiEditLine size={15} />
                </button>
                <button onClick={() => setDeleteTarget(t)} title="Delete"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-red-50 hover:text-red-500 transition">
                  <RiDeleteBinLine size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modal !== null && (
        <RequestTypeModal
          item={modal === 'create' ? null : modal}
          docTemplates={docTemplates}
          onSave={handleSave}
          onClose={() => setModal(null)}
        />
      )}
      {deleteTarget && (
        <DeleteDialog
          title="Delete Request Type"
          name={deleteTarget.name}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

/* ─── Helpers: map API → frontend types ─────────────────────── */
function apiToDocTemplate(t: {
  id: number; name: string; description: string | null;
  body: string; variables: string | null; isActive: boolean; signingMethod?: 'manual' | 'digital' | 'approval';
}): DocTemplate {
  return {
    id: t.id,
    name: t.name,
    description: t.description ?? '',
    body: t.body,
    isActive: t.isActive,
    variables: t.variables ? (JSON.parse(t.variables) as string[]) : [],
    signingMethod: t.signingMethod ?? 'digital',
  };
}

function apiToRequestType(t: ApiRequestType): RequestType {
  return {
    id: t.id,
    name: t.name,
    description: t.description ?? '',
    icon: t.icon ?? '',
    isActive: t.isActive,
    requiredDocumentIds: t.documentTemplates.map(d => d.id),
  };
}

/* ─── Main Page ──────────────────────────────────────────────── */
export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('Document Templates');
  const [docTemplates, setDocTemplates] = useState<DocTemplate[]>([]);
  const [requestTypes, setRequestTypes] = useState<RequestType[]>([]);
  const [allVars, setAllVars] = useState<ApiTemplateVariable[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<null | 'create' | DocTemplate>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocTemplate | null>(null);

  // Load all data from API
  const loadData = useCallback(async () => {
    try {
      const [tmplRes, rtRes, varRes] = await Promise.all([
        templateApi.getAll(),
        requestTypeApi.getAll(),
        templateVariableApi.getAll(),
      ]);
      setDocTemplates(tmplRes.data.data.map(apiToDocTemplate));
      setRequestTypes(rtRes.data.data.map(apiToRequestType));
      setAllVars(varRes.data.data);
    } catch (e) {
      console.error('Failed to load settings data:', e);
      // Fallback to initial mock data if API unavailable
      setDocTemplates(initialDocTemplates);
      setRequestTypes(initialRequestTypes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Create or update template
  const handleDocSave = async (data: Partial<DocTemplate> & { id?: number }) => {
    try {
      if (!data.id) {
        await templateApi.create({
          name: data.name ?? '',
          description: data.description,
          body: data.body ?? '',
          variables: data.variables ?? [],
          isActive: data.isActive ?? true,
          signingMethod: data.signingMethod,
        });
      } else {
        await templateApi.update(data.id, {
          name: data.name,
          description: data.description,
          body: data.body,
          variables: data.variables,
          isActive: data.isActive,
          signingMethod: data.signingMethod,
        });
      }
      await loadData();
    } catch (e) { console.error(e); }
    setModal(null);
  };

  const handleDocToggle = async (id: number) => {
    const t = docTemplates.find(d => d.id === id);
    if (!t) return;
    try {
      await templateApi.update(id, { isActive: !t.isActive });
      await loadData();
    } catch (e) { console.error(e); }
  };

  const handleDocDelete = async () => {
    if (!deleteTarget) return;
    try {
      await templateApi.delete(deleteTarget.id);
      await loadData();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'Failed to delete template');
    }
    setDeleteTarget(null);
  };

  return (
    <div className="bg-white w-full flex-1 rounded-2xl p-4 sm:p-6 flex flex-col gap-5 sm:gap-6 min-w-0">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-primary">Settings</h1>
        <p className="text-sm text-gray-400 mt-0.5">Manage templates and request types used across the system.</p>
      </div>

      {/* Tabs — phones: a 2×2 grid so every tab is visible at once */}
      <div className="sm:hidden grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#F0F6FF]">
        {TABS.map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={clsx(
              'px-2 py-2.5 text-sm font-semibold leading-tight rounded-xl transition-all duration-200',
              activeTab === tab
                ? 'bg-primary text-white shadow-sm'
                : 'text-gray-500 hover:text-primary hover:bg-white'
            )}>
            {tab}
          </button>
        ))}
      </div>
      <div className="hidden sm:flex items-end gap-1 border-b border-[#DEEBFF]">
        {TABS.map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={clsx(
              'px-5 py-2.5 text-sm font-semibold rounded-t-xl transition-all duration-200 whitespace-nowrap',
              activeTab === tab
                ? 'bg-primary text-white shadow-sm'
                : 'text-gray-400 hover:text-primary'
            )}>
            {tab}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1">
        {loading ? (
          <div className="py-20 text-center text-gray-400 text-sm animate-pulse">Loading…</div>
        ) : (
          <>
            {activeTab === 'Document Templates' && (
              <DocTemplatesTabControlled
                templates={docTemplates}
                allVariables={allVars}
                onVariableCreated={v => setAllVars(prev => [...prev, v])}
                modal={modal}
                deleteTarget={deleteTarget}
                onOpenCreate={() => setModal('create')}
                onOpenEdit={t => setModal(t)}
                onToggle={handleDocToggle}
                onSave={handleDocSave}
                onCloseModal={() => setModal(null)}
                onDeleteTarget={setDeleteTarget}
                onDeleteConfirm={handleDocDelete}
                onDeleteCancel={() => setDeleteTarget(null)}
              />
            )}
            {activeTab === 'Email Templates'  && <EmailTemplatesTab />}
            {activeTab === 'Request Types'    && (
              <RequestTypesTab
                docTemplates={docTemplates}
                types={requestTypes}
                onRefresh={loadData}
              />
            )}
            {activeTab === 'Variables' && (
              <VariablesTab vars={allVars} onRefresh={loadData} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ─── Variables Tab ─────────────────────────────────────────── */
function VariablesTab({ vars, onRefresh }: { vars: ApiTemplateVariable[]; onRefresh: () => void }) {
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<null | 'create' | ApiTemplateVariable>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiTemplateVariable | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = vars.filter(v =>
    v.key.toLowerCase().includes(search.toLowerCase()) ||
    v.label.toLowerCase().includes(search.toLowerCase())
  );

  const handleSave = async (data: { id?: number; key: string; label: string; description?: string; inputType?: string; options?: SelectOption[] }) => {
    setSaving(true);
    try {
      if (!data.id) {
        await templateVariableApi.create({ key: data.key, label: data.label, description: data.description, inputType: data.inputType, options: data.options });
      } else {
        await templateVariableApi.update(data.id, { label: data.label, description: data.description, inputType: data.inputType, options: data.options });
      }
      await onRefresh();
    } catch (e) { console.error(e); }
    setSaving(false);
    setModal(null);
  };

  const handleDelete = async (v: ApiTemplateVariable) => {
    try {
      await templateVariableApi.delete(v.id);
      await onRefresh();
    } catch (e) { console.error(e); }
    setDeleteTarget(null);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Guide */}
      <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-5 flex flex-col gap-3">
        <p className="text-sm font-semibold text-primary">ตัวแปร (Variables) คืออะไร?</p>
        <p className="text-xs text-gray-600 leading-relaxed">
          ตัวแปรคือ placeholder ใน template เอกสาร เช่น <code className="bg-white border border-gray-200 rounded px-1 text-primary font-mono">{'{{student_name}}'}</code> จะถูกแทนด้วยชื่อนักศึกษาโดยอัตโนมัติ
          หรือ <code className="bg-white border border-gray-200 rounded px-1 text-amber-600 font-mono">{'{{scholarship_amount}}'}</code> ที่สร้างเอง จะให้ผู้ยื่นคำร้องกรอกค่าตอน submit
        </p>
        <div className="text-xs text-gray-500 flex flex-col gap-1">
          <p className="font-semibold text-gray-600">วิธีสร้างตัวแปร:</p>
          <ol className="list-decimal list-inside space-y-0.5 ml-1">
            <li>คลิก <strong>+ New Variable</strong></li>
            <li>กำหนด Key (lowercase เช่น <span className="font-mono">scholarship_amount</span>)</li>
            <li>กำหนด Label (ชื่อแสดงผล เช่น Scholarship Amount)</li>
            <li>นำ <span className="font-mono">{'{{'}<span className="italic">key</span>{'}}'}</span> ไปแทรกใน Template editor</li>
          </ol>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0 flex items-center gap-2 border border-gray-200 rounded-xl px-3 py-2 bg-gray-50 focus-within:border-primary transition-colors">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-gray-400 shrink-0"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="text" placeholder="Search key or label…" value={search} onChange={e => setSearch(e.target.value)}
            className="bg-transparent text-sm text-primary placeholder-gray-400 outline-none w-full" />
        </div>
        <button onClick={() => setModal('create')} disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 active:scale-95 transition-all shadow-sm whitespace-nowrap">
          <RiAddLine size={16} /> New Variable
        </button>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="py-16 text-center text-gray-400 text-sm border-2 border-dashed border-gray-200 rounded-2xl">
          {search ? 'No variables match your search.' : 'No variables yet. Click + New Variable to create one.'}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map(v => (
            <div key={v.id} className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4 rounded-2xl border border-gray-100 bg-white hover:border-primary/20 hover:shadow-sm transition-all group">
              <code className="hidden sm:inline shrink-0 px-2.5 py-1 rounded-lg bg-[#DEEBFF] text-primary text-xs font-mono font-semibold">
                {`{{${v.key}}}`}
              </code>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-gray-800 truncate">{v.label}</p>
                  <span className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                    v.inputType === 'auto'     ? 'bg-green-100 text-green-700' :
                    v.inputType === 'number'   ? 'bg-teal-100 text-teal-700' :
                    v.inputType === 'date'     ? 'bg-blue-100 text-blue-700' :
                    v.inputType === 'textarea' ? 'bg-amber-100 text-amber-700' :
                    v.inputType === 'select'   ? 'bg-purple-100 text-purple-700' :
                    v.inputType === 'radio'    ? 'bg-indigo-100 text-indigo-700' :
                    v.inputType === 'staff'    ? 'bg-rose-100 text-rose-700' :
                                                 'bg-gray-100 text-gray-600'
                  }`}>
                    {v.inputType === 'auto'     ? 'Auto' :
                     v.inputType === 'textarea' ? 'Long Text' :
                     v.inputType === 'number'   ? 'Number' :
                     v.inputType === 'date'     ? 'Date' :
                     v.inputType === 'select'   ? `Dropdown (${(() => { try { return JSON.parse(v.options ?? '[]').length; } catch { return 0; } })()})` :
                     v.inputType === 'radio'    ? `Choice (${(() => { try { return JSON.parse(v.options ?? '[]').length; } catch { return 0; } })()})` :
                     v.inputType === 'staff'    ? 'Staff' :
                     'Text'}
                  </span>
                </div>
                <code className="sm:hidden inline-block max-w-full truncate mt-1 px-2 py-0.5 rounded-md bg-[#DEEBFF] text-primary text-[11px] font-mono font-semibold">
                  {`{{${v.key}}}`}
                </code>
                {v.description && <p className="text-xs text-gray-400 truncate mt-0.5">{v.description}</p>}
              </div>
              <div className="flex items-center gap-1.5 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                <button onClick={() => setModal(v)} title="Edit"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-primary/10 hover:text-primary transition">
                  <RiEditLine size={15} />
                </button>
                <button onClick={() => setDeleteTarget(v)} title="Delete"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-red-50 hover:text-red-500 transition">
                  <RiDeleteBinLine size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modal !== null && (
        <TemplateVariableModal
          variable={modal === 'create' ? null : modal}
          onSave={handleSave}
          onClose={() => setModal(null)}
        />
      )}
      {deleteTarget && (
        <DeleteDialog
          title="Delete Variable"
          name={`{{${deleteTarget.key}}}`}
          onConfirm={() => handleDelete(deleteTarget!)}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

/* ─── Controlled Doc Templates Tab (lifted state) ───────────── */
type DocTemplatesTabControlledProps = {
  templates: DocTemplate[];
  allVariables: ApiTemplateVariable[];
  onVariableCreated: (v: ApiTemplateVariable) => void;
  modal: null | 'create' | DocTemplate;
  deleteTarget: DocTemplate | null;
  onOpenCreate: () => void;
  onOpenEdit: (t: DocTemplate) => void;
  onToggle: (id: number) => void;
  onSave: (data: Partial<DocTemplate> & { id?: number }) => void;
  onCloseModal: () => void;
  onDeleteTarget: (t: DocTemplate) => void;
  onDeleteConfirm: () => void;
  onDeleteCancel: () => void;
};

function DocTemplatesTabControlled({ templates, allVariables, onVariableCreated, modal, deleteTarget, onOpenCreate, onOpenEdit, onToggle, onSave, onCloseModal, onDeleteTarget, onDeleteConfirm, onDeleteCancel }: DocTemplatesTabControlledProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-400 font-medium">{templates.length} template{templates.length !== 1 ? 's' : ''}</p>
        <button onClick={onOpenCreate}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 active:scale-95 transition-all shadow-sm">
          <RiAddLine size={16} /> New Template
        </button>
      </div>
      {templates.length === 0 ? (
        <div className="py-16 text-center text-gray-400 text-sm border-2 border-dashed border-gray-200 rounded-2xl">
          No templates yet. Click <strong>+ New Template</strong> to create one.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {templates.map(t => (
            <div key={t.id}
              className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4 rounded-2xl border border-gray-100 bg-white hover:border-primary/20 hover:shadow-sm transition-all group">
              <div className={clsx('hidden sm:flex w-10 h-10 rounded-xl items-center justify-center shrink-0',
                t.isActive ? 'bg-[#DEEBFF] text-primary' : 'bg-gray-100 text-gray-400')}>
                <RiFileTextLine size={18} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-primary truncate">{t.name}</p>
                <p className="text-xs text-gray-400 truncate mt-0.5">{t.description || '—'}</p>
              </div>
              <StatusBadge active={t.isActive} onToggle={() => onToggle(t.id)} />
              <div className="flex items-center gap-1.5 shrink-0">
                <button onClick={() => onOpenEdit(t)} title="Edit"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-primary/10 hover:text-primary transition">
                  <RiEditLine size={15} />
                </button>
                <button onClick={() => onDeleteTarget(t)} title="Delete"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-red-50 hover:text-red-500 transition">
                  <RiDeleteBinLine size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {modal !== null && (
        <DocTemplateModal template={modal === 'create' ? null : modal} isCreate={modal === 'create'}
          allVariables={allVariables} onVariableCreated={onVariableCreated} onSave={onSave} onClose={onCloseModal}
        />
      )}
      {deleteTarget && (
        <DeleteDialog title="Delete Template" name={deleteTarget.name}
          onConfirm={onDeleteConfirm} onCancel={onDeleteCancel} />
      )}
    </div>
  );
}
