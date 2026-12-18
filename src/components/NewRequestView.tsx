import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FileCheck2,
  Send,
  FileText,
  Mail,
  Printer,
  UserCheck,
  MessageCircle,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createDocumentRequest,
  listDirectoryEmailCandidates,
  listEmployees,
  type EmailRecipientCandidate,
  type EmailSubmitDispatchResult,
} from '../lib/firestore-db';
import { samePrimaryDepartment } from '../lib/roles';
import { LINE_OA_ADD_URL, LINE_OA_ID } from '../lib/line-flex';
import {
  cacheEmployeeEnglishName,
  containsThaiChars,
  extractEnglishName,
  readCachedEmployeeEnglishName,
  splitEnglishNameParts,
} from '../lib/name-utils';
import {
  createInitialFormData,
  FORM_CATALOG,
  FORM_MAP,
  type DeliveryMethod,
  type EmployeeDirectoryRecord,
  type FormCode,
} from '../types/document';
import { OfficialFormRenderer } from './forms/OfficialFormRenderer';
import { SignaturePad } from './SignaturePad';
import {
  EmailRecipientSelector,
  collectUniqueRecipientsFromIds,
} from './EmailRecipientSelector';
import { buildFormalEmailOutput } from '../lib/email-templates';
import { EmailFlexCardPreview } from './EmailFlexCardPreview';

interface NewRequestViewProps {
  onSubmitted: (newId: string, emailResult?: EmailSubmitDispatchResult) => void;
  onCancel: () => void;
}

export const NewRequestView: React.FC<NewRequestViewProps> = ({
  onSubmitted,
  onCancel,
}) => {
  const { dbUser, rememberSignature } = useAuth();
  const [selectedForm, setSelectedForm] = useState<FormCode | null>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('pdf');
  const [signatureUrl, setSignatureUrl] = useState<string>(
    dbUser?.signatureUrl || ''
  );
  const [rememberSig, setRememberSig] = useState(true);
  const [savingSigProfile, setSavingSigProfile] = useState(false);
  const [employees, setEmployees] = useState<EmployeeDirectoryRecord[]>([]);
  const [emailCandidates, setEmailCandidates] = useState<EmailRecipientCandidate[]>([]);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);
  const [sendRequesterCopy, setSendRequesterCopy] = useState(true);
  const [requesterCopyEmail, setRequesterCopyEmail] = useState<string>(() => {
    const raw = String(dbUser?.email || '').trim();
    return raw && !raw.endsWith('@suminoaapico.local') ? raw : '';
  });
  const [notifyCustomNote, setNotifyCustomNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedOa, setCopiedOa] = useState(false);
  const [showEmailFlexPreview, setShowEmailFlexPreview] = useState(false);
  const autoPickedDeptFormRef = useRef<FormCode | null>(null);

  const handleCopyOa = async () => {
    try {
      await navigator.clipboard.writeText(LINE_OA_ID);
      setCopiedOa(true);
      window.setTimeout(() => setCopiedOa(false), 2000);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    listEmployees()
      .then((list) => setEmployees(list))
      .catch(() => {});
    listDirectoryEmailCandidates()
      .then((list) => setEmailCandidates(list))
      .catch(() => {});
  }, []);

  const prevSavedSigRef = useRef<string>(dbUser?.signatureUrl || '');
  useEffect(() => {
    const saved = dbUser?.signatureUrl || '';
    if (saved && saved !== prevSavedSigRef.current) {
      setSignatureUrl((prev) => prev || saved);
    }
    prevSavedSigRef.current = saved;
  }, [dbUser?.signatureUrl]);

  const computeDeptApproverIds = (dept: string, excludeEmpCode?: string) => {
    const cleanCode = String(excludeEmpCode || '').trim().toUpperCase();
    const sameDeptSups = emailCandidates.filter(
      (c) =>
        samePrimaryDepartment(c.department, dept) &&
        (c.role === 'dept_head' || c.role === 'manager') &&
        !(cleanCode && c.empNo === cleanCode)
    );
    const deptHeads = sameDeptSups.filter((c) => c.role === 'dept_head');
    const chosen = deptHeads.length > 0 ? deptHeads : sameDeptSups;
    return chosen.map((c) => c.empNo || c.uid);
  };

  useEffect(() => {
    if (
      selectedForm &&
      emailCandidates.length > 0 &&
      autoPickedDeptFormRef.current !== selectedForm
    ) {
      autoPickedDeptFormRef.current = selectedForm;
      setSelectedRecipientIds((prev) =>
        prev.length > 0
          ? prev
          : computeDeptApproverIds(
              String(formData.department || dbUser?.department || ''),
              String(formData.employeeCode || dbUser?.employeeCode || '')
            )
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedForm, emailCandidates]);

  const handleSelectForm = (code: FormCode) => {
    setSelectedForm(code);
    const initial = createInitialFormData(code, dbUser);
    setFormData(initial);
    setSignatureUrl(dbUser?.signatureUrl || '');
    const defaultMail = String(initial.email || dbUser?.email || '').trim();
    setRequesterCopyEmail(
      defaultMail && !defaultMail.endsWith('@suminoaapico.local') ? defaultMail : ''
    );
    setSendRequesterCopy(true);
    autoPickedDeptFormRef.current =
      emailCandidates.length > 0 ? code : null;
    setSelectedRecipientIds(
      computeDeptApproverIds(
        String(initial.department || dbUser?.department || ''),
        String(initial.employeeCode || dbUser?.employeeCode || '')
      )
    );
    setNotifyCustomNote('');
    setError(null);
  };

  const handleSaveSigToProfile = async (sigOverride?: string) => {
    const targetSig = sigOverride ?? signatureUrl;
    if (!targetSig) return;
    setSavingSigProfile(true);
    try {
      await rememberSignature(targetSig);
    } catch (err: any) {
      setError(err?.message || 'ไม่สามารถบันทึกลายเซ็นลงบัญชีได้');
    } finally {
      setSavingSigProfile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedForm || !dbUser) return;

    const rawSubmittedFullName =
      selectedForm === 'F-HR-029'
        ? `${String(formData.firstName || '').trim()} ${String(
            formData.lastName || ''
          ).trim()}`.trim() || String(formData.fullName || '').trim()
        : selectedForm === 'ADV-PCV'
        ? String(formData.payTo || formData.fullName || '').trim()
        : String(formData.fullName || '').trim();

    if (!rawSubmittedFullName) {
      setError(
        'กรุณากรอกชื่อ-สกุล เป็นภาษาอังกฤษ (English Only) ในแบบฟอร์มก่อนส่งคำร้อง'
      );
      return;
    }
    if (
      containsThaiChars(rawSubmittedFullName) ||
      !/[A-Za-z]/.test(rawSubmittedFullName)
    ) {
      setError(
        'ชื่อ-สกุล ในใบร้องขอต้องระบุเป็นภาษาอังกฤษเท่านั้น (กรุณาไม่ใส่ตัวอักษรภาษาไทย)'
      );
      return;
    }

    if (!signatureUrl) {
      setError('กรุณาลงลายมือชื่ออิเล็กทรอนิกส์ (E-Signature) ก่อนส่งคำร้อง');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      cacheEmployeeEnglishName(
        dbUser.uid,
        formData.employeeCode || dbUser.employeeCode,
        rawSubmittedFullName
      );
      if (rememberSig && signatureUrl !== dbUser.signatureUrl) {
        await rememberSignature(signatureUrl);
      }
      const resolvedRecipients = collectUniqueRecipientsFromIds(
        emailCandidates,
        selectedRecipientIds
      );
      const cleanCopyEmail = requesterCopyEmail.trim();
      const created = await createDocumentRequest(dbUser, {
        formType: selectedForm,
        formData: {
          ...formData,
          fullName: rawSubmittedFullName,
          ...(selectedForm === 'ADV-PCV'
            ? { payTo: rawSubmittedFullName }
            : {}),
          notifyRecipientIds: selectedRecipientIds,
          notifyRecipientEmails: resolvedRecipients.map((r) => r.email),
          notifyRecipients: resolvedRecipients.map((r) => ({
            email: r.email,
            name: r.name,
          })),
          ...(sendRequesterCopy && cleanCopyEmail
            ? { notifyRequesterEmail: cleanCopyEmail }
            : {}),
          ...(notifyCustomNote.trim()
            ? { notifyCustomNote: notifyCustomNote.trim() }
            : {}),
        },
        deliveryMethod,
        signatureUrl,
        sendRequesterCopy,
        requesterCopyEmail: cleanCopyEmail || undefined,
      });
      onSubmitted(created.id, created.emailDispatchResult);
    } catch (err: any) {
      setError(err.message || 'ไม่สามารถส่งคำร้องเอกสารได้');
    } finally {
      setSubmitting(false);
    }
  };

  if (!selectedForm) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              เลือกประเภทแบบฟอร์มเอกสารที่ต้องการยื่นคำร้อง
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              กรุณาเลือกแบบฟอร์มมาตรฐานองค์กรทั้ง 8 รายการด้านล่างเพื่อกรอกข้อมูลและลงนาม
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>กลับหน้าหลัก</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {FORM_CATALOG.map((form) => (
            <button
              key={form.code}
              type="button"
              onClick={() => handleSelectForm(form.code)}
              className="text-left border border-slate-200 bg-white rounded-lg p-5 hover:border-blue-800 hover:shadow-xs transition-all flex flex-col justify-between gap-4 group"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono font-bold text-blue-900">
                    {form.code}
                  </span>
                  <span>{form.categoryTh}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-900 transition-colors leading-snug">
                  {form.titleTh}
                </h3>
                <div className="text-xs text-slate-500 font-medium">
                  {form.titleEn}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed pt-1">
                  {form.descriptionTh}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-blue-900">
                <span>กรอกแบบฟอร์มนี้</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const meta = FORM_MAP[selectedForm];

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSelectedForm(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>เปลี่ยนแบบฟอร์ม</span>
          </button>
          <div>
            <div className="text-xs text-slate-500 font-mono">
              {meta.code} · {meta.categoryTh}
            </div>
            <h2 className="text-base font-bold text-slate-900">
              {meta.titleTh}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 transition-colors"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>พิมพ์ตัวอย่างแบบฟอร์ม</span>
        </button>
      </div>

      {/* Quick-Fill from Employee Directory */}
      {employees.length > 0 && (
        <div className="border border-slate-200 bg-white rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <UserCheck className="w-4 h-4 text-blue-900 shrink-0" />
            <span>ดึงข้อมูลพนักงานจากฐานข้อมูลอัตโนมัติ:</span>
          </div>
          <select
            defaultValue=""
            onChange={(e) => {
              const emp = employees.find((x) => x.empNo === e.target.value);
              if (emp) {
                const englishName =
                  extractEnglishName(emp.nameTh) ||
                  readCachedEmployeeEnglishName(null, emp.empNo);
                const { firstName, lastName } =
                  splitEnglishNameParts(englishName);
                const deptLabel = emp.division
                  ? `${emp.department} (${emp.division})`
                  : emp.department;
                setFormData((prev) => ({
                  ...prev,
                  fullName: englishName,
                  firstName,
                  lastName,
                  payTo: englishName,
                  passengers:
                    prev.passengers !== undefined ? englishName : prev.passengers,
                  employeeCode: emp.empNo,
                  position: emp.position,
                  department: deptLabel,
                  email: emp.email || prev.email || '',
                }));
                setSelectedRecipientIds(
                  computeDeptApproverIds(deptLabel, emp.empNo)
                );
                if (emp.email && !emp.email.endsWith('@suminoaapico.local')) {
                  setRequesterCopyEmail(emp.email);
                }
              }
            }}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-800 sm:min-w-[300px] focus:outline-none focus:border-blue-800"
          >
            <option value="">-- เลือกรหัสพนักงานเพื่อกรอกข้อมูลหัวฟอร์ม --</option>
            {employees.map((emp) => (
              <option key={emp.empNo} value={emp.empNo}>
                {emp.empNo} - {emp.nameTh} ({emp.department}/{emp.division})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Official Corporate Paper Form */}
      <OfficialFormRenderer
        formType={selectedForm}
        data={formData}
        onChange={setFormData}
        mode="edit"
        deliveryMethod={deliveryMethod}
        previewSignatureUrl={signatureUrl}
      />

      {/* Delivery Method & E-Signature Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 no-print">
        <div className="lg:col-span-5 border border-slate-200 bg-white rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              ช่องทางการรับเอกสารเมื่ออนุมัติแล้ว
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              เลือกรูปแบบเอกสารที่ต้องการรับหลังผ่านการอนุมัติครบทุกขั้นตอน
            </p>
          </div>
          <div className="space-y-2.5">
            {(
              [
                {
                  id: 'hardcopy',
                  title: 'เอกสารตัวจริง (Hardcopy)',
                  desc: 'รับเอกสารฉบับจริงที่มีตราประทับ/ลายเซ็นที่ฝ่ายบุคคล',
                  icon: FileCheck2,
                },
                {
                  id: 'pdf',
                  title: 'ไฟล์ PDF (อิเล็กทรอนิกส์)',
                  desc: 'ดาวน์โหลดไฟล์ PDF พร้อมแจ้งเตือนผ่านอีเมลพนักงานทันที',
                  icon: FileText,
                },
                {
                  id: 'letter',
                  title: 'จดหมาย / ไปรษณีย์ภายใน',
                  desc: 'จัดส่งใส่ซองปิดผนึกผ่านระบบรับ-ส่งเอกสารภายในองค์กร',
                  icon: Mail,
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = deliveryMethod === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    active
                      ? 'border-blue-900 bg-blue-50/40'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="deliveryMethod"
                    checked={active}
                    onChange={() => setDeliveryMethod(opt.id)}
                    className="mt-1 accent-blue-900"
                  />
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      active ? 'text-blue-900' : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {opt.title}
                    </div>
                    <div className="text-xs text-slate-500">{opt.desc}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7">
          <SignaturePad
            value={signatureUrl}
            onChange={setSignatureUrl}
            savedSignature={dbUser?.signatureUrl}
            label="ลงลายมือชื่อผู้ยื่นคำร้อง (ระบบจดจำไว้ให้สำหรับครั้งถัดไป)"
            rememberInProfile={rememberSig}
            onToggleRemember={setRememberSig}
            onSaveProfileSignature={handleSaveSigToProfile}
            savingProfileSignature={savingSigProfile}
          />
        </div>
      </div>

      <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div className="flex items-start gap-2.5 text-xs">
          <MessageCircle className="w-4 h-4 text-[#06C755] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold text-emerald-950">
              แอดไลน์ <span className="font-mono">{LINE_OA_ID}</span> เพื่อติดตามเอกสารที่ขอดำเนินการได้ทันที
            </div>
            <div className="text-emerald-800">
              หลังแอดไลน์แล้ว พิมพ์รหัสพนักงานของคุณ (เช่น{' '}
              <span className="font-mono font-bold">
                {dbUser?.employeeCode || 'SAT0417'}
              </span>
              ) ส่งในแชท เพื่อรับการ์ดแจ้งเตือนทุกขั้นตอนการอนุมัติ
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyOa}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 transition-colors"
          >
            {copiedOa ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedOa ? 'คัดลอกแล้ว' : LINE_OA_ID}</span>
          </button>
          <a
            href={LINE_OA_ADD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg transition-colors"
          >
            <span>แอดไลน์ {LINE_OA_ID}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Corporate Email Notification Recipient Picker */}
      {emailCandidates.length > 0 && (
        <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-4 no-print">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Mail className="w-4 h-4 text-blue-900 shrink-0" />
              <span>
                ติ๊กเลือกอีเมลผู้เกี่ยวข้องเพื่อแจ้งรับทราบและดำเนินเอกสารต่อ (ไทย / English)
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ระบบจะส่งอีเมล 2 ภาษาพร้อมปุ่มลิงก์เข้าระบบ (https://sat-docummentrequest.netlify.app/) ไปยังหัวหน้าแผนกและผู้เกี่ยวข้องที่ท่านเลือกด้านล่างทันทีเมื่อกดยืนยันคำร้อง
            </p>
          </div>

          <div className="border border-blue-200 bg-blue-50/50 rounded-lg p-3.5 space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={sendRequesterCopy}
                onChange={(e) => setSendRequesterCopy(e.target.checked)}
                className="mt-0.5 rounded accent-blue-900 shrink-0"
              />
              <div className="text-xs">
                <div className="font-bold text-blue-950">
                  ส่งสำเนาการ์ด Flex ยืนยันคำร้องกลับมาที่อีเมลของฉันด้วย (Requester Confirmation Copy)
                </div>
                <div className="text-slate-600 mt-0.5">
                  เมื่อกดยื่นคำร้อง ระบบจะส่งอีเมลแจ้งเตือนทั้งผู้อนุมัติ / ผู้เกี่ยวข้องที่ติ๊กเลือก และส่งสำเนายืนยันกลับมาที่อีเมลของคุณอัตโนมัติ
                </div>
              </div>
            </label>
            {sendRequesterCopy && (
              <div className="pl-6">
                <input
                  type="email"
                  value={requesterCopyEmail}
                  onChange={(e) => setRequesterCopyEmail(e.target.value)}
                  placeholder="กรอกอีเมลผู้ยื่นคำร้อง เช่น admin.it@suminoaapico.com"
                  className="w-full sm:max-w-md border border-blue-200 bg-white rounded-lg px-3 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-800"
                />
              </div>
            )}
          </div>

          <EmailRecipientSelector
            candidates={emailCandidates}
            selectedIds={selectedRecipientIds}
            onChangeSelectedIds={setSelectedRecipientIds}
            presetApproverIds={computeDeptApproverIds(
              String(formData.department || dbUser?.department || ''),
              String(formData.employeeCode || dbUser?.employeeCode || '')
            )}
            presetApproverLabel="หัวหน้าแผนกผู้อนุมัติ"
            presetDeptIds={emailCandidates
              .filter((c) =>
                samePrimaryDepartment(
                  c.department,
                  String(formData.department || dbUser?.department || '')
                )
              )
              .map((c) => c.empNo || c.uid)}
          />

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ข้อความเพิ่มเติมถึงผู้ที่เลือกทางอีเมล (ถ้ามี / Optional Note)
            </label>
            <input
              type="text"
              value={notifyCustomNote}
              onChange={(e) => setNotifyCustomNote(e.target.value)}
              placeholder="เช่น รบกวนตรวจสอบและดำเนินการต่อภายในวันนี้ / Please review and proceed"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-800"
            />
          </div>

          <div className="pt-1 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-600">
                ระบบจะจัดส่งอีเมลรูปแบบ <span className="font-semibold text-slate-800">การ์ด Flex สวยงาม</span> พร้อมปุ่มกดเข้าระบบเพื่ออนุมัติให้อัตโนมัติ
              </div>
              <button
                type="button"
                onClick={() => setShowEmailFlexPreview((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>
                  {showEmailFlexPreview
                    ? 'ซ่อนตัวอย่างการ์ด Flex อีเมล'
                    : 'ดูตัวอย่างการ์ด Flex ที่จะส่งเมล'}
                </span>
              </button>
            </div>

            {showEmailFlexPreview &&
              selectedForm &&
              (() => {
                const picked = collectUniqueRecipientsFromIds(
                  emailCandidates,
                  selectedRecipientIds
                );
                const previewDraft = buildFormalEmailOutput({
                  requestId: 'test-preview',
                  docNumber: 'DOC-PREVIEW',
                  formType: selectedForm,
                  requesterName:
                    String(formData.fullName || dbUser?.name || 'Staff').trim(),
                  requesterEmployeeCode:
                    String(formData.employeeCode || dbUser?.employeeCode || '').trim() ||
                    undefined,
                  requesterDepartment: String(
                    formData.department || dbUser?.department || '-'
                  ),
                  deliveryMethod,
                  formData,
                  stage: 'notify',
                  currentStatus: 'pending_dept_head',
                  recipientName:
                    picked.length === 1
                      ? picked[0].name
                      : picked.length > 1
                      ? 'ผู้เกี่ยวข้องทุกท่าน / Related Recipients'
                      : 'หัวหน้าแผนก / ผู้เกี่ยวข้อง',
                  recipientEmail:
                    picked.map((p) => p.email).join(', ') ||
                    'approver@suminoaapico.com',
                  customNote: notifyCustomNote.trim() || undefined,
                  relatedRecipientsText:
                    picked.length > 0
                      ? picked.map((p) => p.name).join(', ')
                      : undefined,
                });
                return (
                  <div className="bg-slate-100/90 border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-600">
                      หัวข้ออีเมล: {previewDraft.subject}
                    </div>
                    <EmailFlexCardPreview
                      card={previewDraft.flexCard}
                      showEnglish={true}
                    />
                  </div>
                );
              })()}
          </div>
        </div>
      )}

      {error && (
        <div className="border border-red-200 bg-red-50 text-red-800 px-4 py-3 rounded-lg text-sm no-print">
          {error}
        </div>
      )}

      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2 no-print">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 transition-colors"
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'กำลังส่งคำร้อง...' : 'ยืนยันและส่งคำร้องขออนุมัติ'}</span>
        </button>
      </div>
    </form>
  );
};
