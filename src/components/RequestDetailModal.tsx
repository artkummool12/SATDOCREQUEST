import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Printer,
  Mail,
  Clock,
  FileCheck2,
  UserCheck,
  MessageSquarePlus,
  Send,
  Copy,
  Check,
  ExternalLink,
  Pencil,
  Trash2,
  Save,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  deleteDocumentRequestAsAdmin,
  getRequestDetail,
  listDirectoryEmailCandidates,
  processApprovalAction,
  resolveEmailRecipientsForStage,
  resolveLineRecipientsForStage,
  sendAndLogLineFlex,
  sendCustomBilingualEmailNotification,
  updateDocumentRequestAsAdmin,
  updateItRequestComment,
  type EmailRecipientCandidate,
  type EmailSubmitDispatchResult,
} from '../lib/firestore-db';
import {
  DELIVERY_LABELS,
  FORM_MAP,
  ROLE_LABELS,
  STATUS_LABELS,
  type ApprovalLog,
  type DeliveryMethod,
  type DocumentRequest,
  type EmailNotification,
  type FormCode,
  type RequestStatus,
  type UserRole,
} from '../types/document';
import { OfficialFormRenderer } from './forms/OfficialFormRenderer';
import { SignaturePad } from './SignaturePad';
import {
  EmailRecipientSelector,
  collectUniqueRecipientsFromIds,
} from './EmailRecipientSelector';
import {
  canSupervisorActAsDeptHead,
  isHrApproverUser,
  isItOfficerUser,
  isOwnRequest,
  isSuperAdminIdentity,
  samePrimaryDepartment,
} from '../lib/roles';
import {
  buildFormalEmailForRequestSnapshot,
  type EmailTemplateStage,
  type FormalEmailOutput,
} from '../lib/email-templates';
import { buildRequestDeepLink } from '../lib/line-flex';
import { EmailFlexCardPreview } from './EmailFlexCardPreview';

interface RequestDetailModalProps {
  requestId: string;
  initialLineAction?: 'approve' | 'reject' | null;
  initialEditMode?: boolean;
  initialEmailDispatch?: EmailSubmitDispatchResult | null;
  onBack: () => void;
  onUpdated: () => void;
}

export const RequestDetailModal: React.FC<RequestDetailModalProps> = ({
  requestId,
  initialLineAction = null,
  initialEditMode = false,
  initialEmailDispatch = null,
  onBack,
  onUpdated,
}) => {
  const { dbUser, rememberSignature } = useAuth();
  const [request, setRequest] = useState<DocumentRequest | null>(null);
  const [logs, setLogs] = useState<ApprovalLog[]>([]);
  const [notifications, setNotifications] = useState<EmailNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionSig, setActionSig] = useState<string>(
    dbUser?.signatureUrl || ''
  );
  const [rememberSig, setRememberSig] = useState(true);
  const [savingSigProfile, setSavingSigProfile] = useState(false);
  const [comment, setComment] = useState('');
  const [itCommentInput, setItCommentInput] = useState('');
  const [savingItComment, setSavingItComment] = useState(false);
  const [itCommentNotice, setItCommentNotice] = useState<string | null>(null);
  const [itCommentError, setItCommentError] = useState<string | null>(null);
  const [sendingLineNotice, setSendingLineNotice] = useState(false);
  const [lineDispatchBanner, setLineDispatchBanner] = useState<{
    text: string;
    status: 'sent' | 'queued_no_token' | 'failed';
  } | null>(null);
  const [processing, setProcessing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedEmailKey, setCopiedEmailKey] = useState<string | null>(null);
  const [liveStageEmail, setLiveStageEmail] = useState<{
    recipientEmail: string;
    recipientName: string;
    positionLabel: string;
    stage: EmailTemplateStage;
    draft: FormalEmailOutput;
  } | null>(null);
  const [emailCandidates, setEmailCandidates] = useState<EmailRecipientCandidate[]>([]);
  const [selectedEmailIds, setSelectedEmailIds] = useState<string[]>([]);
  const [stageApproverIds, setStageApproverIds] = useState<string[]>([]);
  const [emailStageMode, setEmailStageMode] = useState<'notify' | 'current_stage'>('notify');
  const [customEmailNote, setCustomEmailNote] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailDispatchBanner, setEmailDispatchBanner] = useState<{
    text: string;
    ok: boolean;
    mailtoHref?: string;
  } | null>(null);
  const [submitEmailNotice, setSubmitEmailNotice] =
    useState<EmailSubmitDispatchResult | null>(initialEmailDispatch);

  useEffect(() => {
    setSubmitEmailNotice(initialEmailDispatch);
  }, [initialEmailDispatch, requestId]);
  const [emailPreviewMode, setEmailPreviewMode] = useState<'flex' | 'text'>('flex');
  const [isEditing, setIsEditing] = useState(false);
  const [editFormData, setEditFormData] = useState<Record<string, any>>({});
  const [editDeliveryMethod, setEditDeliveryMethod] =
    useState<DeliveryMethod>('pdf');
  const [editRequesterName, setEditRequesterName] = useState('');
  const [editRequesterCode, setEditRequesterCode] = useState('');
  const [editRequesterDept, setEditRequesterDept] = useState('');
  const [editRequesterEmail, setEditRequesterEmail] = useState('');
  const [editStatus, setEditStatus] = useState<RequestStatus>('pending_dept_head');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editNotice, setEditNotice] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadDetail = async () => {
    if (!dbUser) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, candidatesList] = await Promise.all([
        getRequestDetail(requestId, dbUser),
        listDirectoryEmailCandidates().catch(() => []),
      ]);
      setEmailCandidates(candidatesList);

      if (!detail) {
        setError('ไม่พบเอกสารคำร้องที่ระบุ');
        setRequest(null);
        setLiveStageEmail(null);
      } else {
        setRequest(detail.request);
        setItCommentInput(detail.request.itComment || '');
        setLogs(detail.logs);
        setNotifications(detail.notifications);
        setEditFormData({ ...(detail.request.formData || {}) });
        setEditDeliveryMethod(detail.request.deliveryMethod || 'pdf');
        setEditRequesterName(detail.request.requesterName || '');
        setEditRequesterCode(detail.request.requesterEmployeeCode || '');
        setEditRequesterDept(detail.request.requesterDepartment || '');
        setEditRequesterEmail(detail.request.requesterEmail || '');
        setEditStatus(detail.request.status);
        if (initialEditMode && isSuperAdminIdentity(dbUser)) {
          setIsEditing(true);
        }

        const stageForDraft: EmailTemplateStage =
          detail.request.status === 'completed'
            ? 'approved'
            : (detail.request.status as
                | 'pending_dept_head'
                | 'pending_hr'
                | 'pending_manager'
                | 'approved'
                | 'rejected');
        const resolved = await resolveEmailRecipientsForStage({
          req: detail.request,
          stage: stageForDraft,
        });
        const rEmail =
          resolved.emails.join(', ') ||
          detail.request.requesterEmail ||
          'duangrat.t@suminoaapico.com';
        const rName =
          resolved.names.join(', ') || detail.request.requesterName;
        setLiveStageEmail({
          recipientEmail: rEmail,
          recipientName: rName,
          positionLabel: resolved.positionLabel,
          stage: stageForDraft,
          draft: buildFormalEmailForRequestSnapshot(
            detail.request,
            {
              email: rEmail,
              name: rName,
              positionLabel: resolved.positionLabel,
            },
            stageForDraft
          ),
        });

        const stageEmailSet = new Set(
          resolved.emails.map((e) => e.trim().toLowerCase())
        );
        const stageIds = candidatesList
          .filter((c) => stageEmailSet.has(c.email.trim().toLowerCase()))
          .map((c) => c.empNo || c.uid);
        setStageApproverIds(stageIds);

        const savedIds = Array.isArray(detail.request.formData?.notifyRecipientIds)
          ? (detail.request.formData.notifyRecipientIds as string[])
          : [];
        const savedEmails = Array.isArray(detail.request.formData?.notifyRecipientEmails)
          ? new Set(
              (detail.request.formData.notifyRecipientEmails as string[]).map((e) =>
                String(e).trim().toLowerCase()
              )
            )
          : new Set<string>();
        const fromSavedEmails = candidatesList
          .filter((c) => savedEmails.has(c.email.trim().toLowerCase()))
          .map((c) => c.empNo || c.uid);
        const initialSelected = Array.from(
          new Set([...stageIds, ...savedIds, ...fromSavedEmails])
        );
        setSelectedEmailIds(initialSelected);
      }
    } catch (err: any) {
      setError(err.message || 'ไม่สามารถโหลดข้อมูลเอกสารได้');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId, dbUser?.uid]);

  const prevSavedSigRef = useRef<string>(dbUser?.signatureUrl || '');
  useEffect(() => {
    const saved = dbUser?.signatureUrl || '';
    if (saved && saved !== prevSavedSigRef.current) {
      setActionSig((prev) => prev || saved);
    }
    prevSavedSigRef.current = saved;
  }, [dbUser?.signatureUrl]);

  if (loading) {
    return (
      <div className="border border-slate-200 bg-white rounded-lg p-8 space-y-4">
        <div className="h-6 w-48 bg-slate-100 rounded animate-pulse" />
        <div className="h-64 bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  if (error || !request) {
    return (
      <div className="border border-red-200 bg-red-50 rounded-lg p-6 space-y-3">
        <div className="text-sm font-semibold text-red-800">
          {error || 'ไม่พบข้อมูลเอกสาร'}
        </div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>กลับหน้ารายการ</span>
        </button>
      </div>
    );
  }

  const formMeta = FORM_MAP[request.formType as FormCode];
  const statusMeta = STATUS_LABELS[request.status];
  const isItRequest = request.formType === 'F-GA-007';
  const isFingerScanRequest = request.formType === 'F-HR-011';
  const effectiveStatusLabel =
    isFingerScanRequest && request.status === 'approved'
      ? 'อนุมัติเรียบร้อยแล้ว (ครบ 2 ขั้นตอน)'
      : isItRequest && request.status === 'pending_hr'
      ? 'รอฝ่ายบุคคล / เจ้าหน้าที่ IT (SAT0417) อนุมัติ'
      : statusMeta.label;

  const userIsSuperAdmin = isSuperAdminIdentity(dbUser);

  const canApproveCurrentStep =
    dbUser &&
    ((request.status === 'pending_dept_head' &&
      canSupervisorActAsDeptHead(dbUser, request.requesterDepartment)) ||
      (request.status === 'pending_hr' &&
        (isHrApproverUser(dbUser) ||
          userIsSuperAdmin ||
          (isItRequest && isItOfficerUser(dbUser)))) ||
      (request.status === 'pending_manager' &&
        (dbUser.role === 'manager' || userIsSuperAdmin)));

  const canConfirmReceipt =
    dbUser &&
    !isFingerScanRequest &&
    request.status === 'approved' &&
    (isOwnRequest(dbUser, request) || userIsSuperAdmin);

  const canWriteItComment =
    Boolean(dbUser) &&
    isItRequest &&
    request.status !== 'rejected' &&
    (isItOfficerUser(dbUser) ||
      isHrApproverUser(dbUser) ||
      userIsSuperAdmin);

  const handleSaveItComment = async () => {
    if (!dbUser) return;
    setSavingItComment(true);
    setItCommentError(null);
    setItCommentNotice(null);
    try {
      await updateItRequestComment(request.id, dbUser, itCommentInput);
      setItCommentNotice('บันทึกความคิดเห็น IT ลงบนแบบฟอร์มเรียบร้อยแล้ว');
      await loadDetail();
      onUpdated();
    } catch (err: any) {
      setItCommentError(err.message || 'ไม่สามารถบันทึกความคิดเห็นได้');
    } finally {
      setSavingItComment(false);
    }
  };

  const handleSaveSigToProfile = async (sigOverride?: string) => {
    const targetSig = sigOverride ?? actionSig;
    if (!targetSig) return;
    setSavingSigProfile(true);
    try {
      await rememberSignature(targetSig);
    } catch (err: any) {
      setActionError(err?.message || 'ไม่สามารถบันทึกลายเซ็นลงบัญชีได้');
    } finally {
      setSavingSigProfile(false);
    }
  };

  const handleAction = async (action: 'approve' | 'reject' | 'receive') => {
    if (!dbUser) return;
    if (action === 'reject' && !comment.trim()) {
      setActionError('กรุณาระบุเหตุผลในการไม่อนุมัติเอกสาร');
      return;
    }
    if ((action === 'approve' || action === 'receive') && !actionSig) {
      setActionError('กรุณาลงลายมือชื่ออิเล็กทรอนิกส์ก่อนยืนยันรายการ');
      return;
    }

    setProcessing(true);
    setActionError(null);
    try {
      if (
        (action === 'approve' || action === 'receive') &&
        rememberSig &&
        actionSig &&
        actionSig !== dbUser.signatureUrl
      ) {
        await rememberSignature(actionSig);
      }
      await processApprovalAction(request.id, dbUser, {
        action,
        comment,
        signatureUrl: actionSig,
      });
      setComment('');
      await loadDetail();
      onUpdated();
    } catch (err: any) {
      setActionError(err.message || 'ไม่สามารถบันทึกการดำเนินการได้');
    } finally {
      setProcessing(false);
    }
  };

  const handleSendLinePushForRequest = async () => {
    if (!dbUser || !request) return;
    setSendingLineNotice(true);
    setLineDispatchBanner(null);
    try {
      const resolved = await resolveLineRecipientsForStage({
        req: request,
        nextStatus: request.status,
        extraText: request.itComment || undefined,
      });
      const eventType =
        request.status === 'pending_dept_head'
          ? 'submitted'
          : request.status === 'pending_hr'
          ? 'approved_dept_head'
          : request.status === 'pending_manager'
          ? 'approved_hr'
          : request.status === 'rejected'
          ? 'rejected'
          : request.status === 'completed'
          ? 'completed'
          : 'approved';
      const targetUserIds =
        resolved.stepUserIds.length > 0
          ? resolved.stepUserIds
          : dbUser.lineUserId
          ? [dbUser.lineUserId]
          : [];
      const recipientNames =
        resolved.stepNames.length > 0
          ? resolved.stepNames.join(', ')
          : dbUser.lineUserId
          ? `${dbUser.name} (${dbUser.employeeCode || 'ส่วนตัว'})`
          : undefined;
      const log = await sendAndLogLineFlex({
        eventType,
        requestId: request.id,
        docNumber: request.docNumber,
        formType: request.formType,
        formTitle: formMeta?.titleTh || request.formType,
        requesterUid: request.requesterUid,
        requesterName: request.requesterName,
        requesterDepartment: request.requesterDepartment,
        statusLabel: effectiveStatusLabel,
        expectedStep: request.status,
        includeApprovalActions: request.status.startsWith('pending_'),
        recipientLabel: recipientNames,
        recipientNames,
        toUserIds: targetUserIds,
        sendToDefaultTargetAlso: true,
        actorName: dbUser.name,
      });
      setLineDispatchBanner({
        text: log.statusMessage || 'ส่งการ์ดแจ้งเตือน LINE Flex เรียบร้อยแล้ว',
        status: log.deliveryStatus,
      });
    } catch (err: any) {
      setLineDispatchBanner({
        text: err?.message || 'ไม่สามารถส่งแจ้งเตือนเข้า LINE ได้',
        status: 'failed',
      });
    } finally {
      setSendingLineNotice(false);
    }
  };

  const handleEnterEditMode = () => {
    if (!request || !userIsSuperAdmin) return;
    setEditFormData({ ...(request.formData || {}) });
    setEditDeliveryMethod(request.deliveryMethod || 'pdf');
    setEditRequesterName(request.requesterName || '');
    setEditRequesterCode(request.requesterEmployeeCode || '');
    setEditRequesterDept(request.requesterDepartment || '');
    setEditRequesterEmail(request.requesterEmail || '');
    setEditStatus(request.status);
    setEditNote('');
    setEditError(null);
    setEditNotice(null);
    setIsEditing(true);
  };

  const handleSaveAdminEdit = async () => {
    if (!dbUser || !request || !userIsSuperAdmin) return;
    setSavingEdit(true);
    setEditError(null);
    setEditNotice(null);
    try {
      await updateDocumentRequestAsAdmin(request.id, dbUser, {
        formData: editFormData,
        deliveryMethod: editDeliveryMethod,
        requesterName: editRequesterName.trim() || request.requesterName,
        requesterEmployeeCode: editRequesterCode.trim() || null,
        requesterDepartment:
          editRequesterDept.trim() || request.requesterDepartment,
        requesterEmail: editRequesterEmail.trim() || request.requesterEmail,
        status: editStatus,
        editNote: editNote.trim() || undefined,
      });
      setIsEditing(false);
      setEditNotice('บันทึกการแก้ไขข้อมูลเอกสารเรียบร้อยแล้ว');
      await loadDetail();
      onUpdated();
    } catch (err: any) {
      setEditError(err?.message || 'ไม่สามารถบันทึกการแก้ไขเอกสารได้');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteRequest = async () => {
    if (!dbUser || !request || !userIsSuperAdmin) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDocumentRequestAsAdmin(request.id, dbUser);
      setConfirmDeleteOpen(false);
      onUpdated();
      onBack();
    } catch (err: any) {
      setDeleteError(err?.message || 'ไม่สามารถลบรายการคำร้องได้');
    } finally {
      setDeleting(false);
    }
  };

  const steps = isFingerScanRequest
    ? [
        {
          num: 1,
          title: 'พนักงานผู้ร้องขอ',
          done: true,
          current: false,
          actor: request.requesterName,
          time: request.createdAt,
        },
        {
          num: 2,
          title: 'หัวหน้าแผนกอนุมัติ',
          done: Boolean(
            request.deptHeadApprovedAt ||
              request.managerApprovedAt ||
              request.status === 'approved' ||
              request.status === 'completed'
          ),
          current: request.status === 'pending_dept_head',
          actor: request.deptHeadName || request.managerName,
          time: request.deptHeadApprovedAt || request.managerApprovedAt,
        },
      ]
    : isItRequest
    ? [
        {
          num: 1,
          title: 'พนักงานยื่นคำร้อง',
          done: true,
          current: false,
          actor: request.requesterName,
          time: request.createdAt,
        },
        {
          num: 2,
          title: 'หัวหน้าแผนกอนุมัติ',
          done: Boolean(request.deptHeadApprovedAt),
          current: request.status === 'pending_dept_head',
          actor: request.deptHeadName,
          time: request.deptHeadApprovedAt,
        },
        {
          num: 3,
          title: 'ฝ่ายบุคคล/เจ้าหน้าที่ IT รหัส SAT0417 โดยตรง',
          done: Boolean(
            request.hrApprovedAt ||
              request.managerApprovedAt ||
              request.status === 'approved' ||
              request.status === 'completed'
          ),
          current: request.status === 'pending_hr',
          actor: request.hrName || request.managerName,
          time: request.hrApprovedAt || request.managerApprovedAt,
        },
      ]
    : [
        {
          num: 1,
          title: 'พนักงานยื่นคำร้อง',
          done: true,
          current: false,
          actor: request.requesterName,
          time: request.createdAt,
        },
        {
          num: 2,
          title: 'หัวหน้าแผนกอนุมัติ',
          done: Boolean(request.deptHeadApprovedAt),
          current: request.status === 'pending_dept_head',
          actor: request.deptHeadName,
          time: request.deptHeadApprovedAt,
        },
        {
          num: 3,
          title: 'ฝ่ายบุคคล/บัญชีตรวจสอบ',
          done: Boolean(request.hrApprovedAt),
          current: request.status === 'pending_hr',
          actor: request.hrName,
          time: request.hrApprovedAt,
        },
        {
          num: 4,
          title: 'ผู้บริหารอนุมัติขั้นสุดท้าย',
          done: Boolean(request.managerApprovedAt),
          current: request.status === 'pending_manager',
          actor: request.managerName,
          time: request.managerApprovedAt,
        },
        {
          num: 5,
          title: 'พนักงานยืนยันรับเอกสาร',
          done: Boolean(request.receivedAt),
          current: request.status === 'approved',
          actor: request.receivedAt ? request.requesterName : null,
          time: request.receivedAt,
        },
      ];

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>กลับหน้ารายการ</span>
          </button>
          <div>
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span className="font-mono font-bold text-blue-900 tabular-nums">
                {request.docNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>{DELIVERY_LABELS[request.deliveryMethod]}</span>
            </div>
            <h2 className="text-base font-bold text-slate-900">
              {formMeta?.titleTh || request.formType}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-xs font-semibold px-2 py-1 ${statusMeta.textClass}`}>
            {effectiveStatusLabel}
          </span>
          {userIsSuperAdmin && (
            <>
              <button
                type="button"
                onClick={isEditing ? () => setIsEditing(false) : handleEnterEditMode}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  isEditing
                    ? 'text-slate-700 bg-slate-100 border-slate-300'
                    : 'text-amber-800 bg-amber-50 border-amber-200 hover:bg-amber-100'
                }`}
              >
                {isEditing ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>ปิดโหมดแก้ไข</span>
                  </>
                ) : (
                  <>
                    <Pencil className="w-3.5 h-3.5" />
                    <span>แก้ไขเอกสาร (Admin)</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDeleteOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ลบเอกสาร</span>
              </button>
            </>
          )}
          <button
            type="button"
            disabled={sendingLineNotice}
            onClick={handleSendLinePushForRequest}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg disabled:opacity-60 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {sendingLineNotice ? 'กำลังส่ง LINE...' : 'ส่งแจ้งเตือนเข้า LINE'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>พิมพ์ / บันทึกเป็น PDF</span>
          </button>
        </div>
      </div>

      {editNotice && (
        <div className="px-4 py-2.5 rounded-lg text-xs no-print border border-emerald-200 bg-emerald-50 text-emerald-900">
          {editNotice}
        </div>
      )}

      {lineDispatchBanner && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs no-print border ${
            lineDispatchBanner.status === 'sent'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : lineDispatchBanner.status === 'queued_no_token'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {lineDispatchBanner.text}
        </div>
      )}

      {submitEmailNotice && submitEmailNotice.attempted && (
        <div
          className={`px-4 py-3 rounded-lg text-xs no-print border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            submitEmailNotice.sent && submitEmailNotice.deliveryStatus === 'sent'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : submitEmailNotice.sent
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <div className="space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <Mail className="w-4 h-4 shrink-0" />
              <span>
                {submitEmailNotice.sent &&
                submitEmailNotice.deliveryStatus === 'sent'
                  ? 'ส่งอีเมลแจ้งเตือนคำร้องใหม่สำเร็จแล้ว'
                  : submitEmailNotice.sent
                  ? 'ส่งอีเมลสำเร็จบางส่วน'
                  : 'ส่งอีเมลอัตโนมัติผ่านเซิร์ฟเวอร์ไม่สำเร็จ (บันทึกคำร้องเรียบร้อยแล้ว)'}
              </span>
            </div>
            <div>{submitEmailNotice.message}</div>
            {submitEmailNotice.recipientEmails.length > 0 && (
              <div className="text-[11px] opacity-85 font-mono">
                อีเมลเป้าหมาย: {submitEmailNotice.recipientEmails.join(', ')}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {submitEmailNotice.mailtoHref && (
              <a
                href={submitEmailNotice.mailtoHref}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>เปิดส่งผ่าน Outlook / แอปเมล</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setSubmitEmailNotice(null)}
              className="p-1 rounded hover:bg-black/5"
              aria-label="ปิดการแจ้งเตือนอีเมล"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Workflow Progress Bar */}
      <div className="border border-slate-200 bg-white rounded-lg p-5 no-print">
        <div className="text-xs font-bold text-slate-800 mb-3">
          {isFingerScanRequest
            ? 'สถานะลำดับขั้นการอนุมัติ (2 ขั้นตอน - พนักงานผู้ร้องขอ และหัวหน้าแผนก)'
            : isItRequest
            ? 'สถานะลำดับขั้นการอนุมัติ (3 ขั้นตอน - เอกสารสารสนเทศ)'
            : 'สถานะลำดับขั้นการอนุมัติ (5 ขั้นตอน)'}
        </div>
        <div
          className={`grid grid-cols-1 gap-3 ${
            isFingerScanRequest
              ? 'sm:grid-cols-2'
              : isItRequest
              ? 'sm:grid-cols-3'
              : 'sm:grid-cols-5'
          }`}
        >
          {steps.map((s) => (
            <div
              key={s.num}
              className={`border rounded-lg p-3 ${
                s.done
                  ? 'border-emerald-200 bg-emerald-50/40'
                  : s.current && request.status !== 'rejected'
                  ? 'border-blue-800 bg-blue-50/40'
                  : 'border-slate-200 bg-slate-50/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span
                  className={
                    s.done
                      ? 'text-emerald-800'
                      : s.current && request.status !== 'rejected'
                      ? 'text-blue-900'
                      : 'text-slate-500'
                  }
                >
                  {s.num}. {s.title}
                </span>
                {s.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : s.current && request.status !== 'rejected' ? (
                  <Clock className="w-4 h-4 text-blue-800 shrink-0" />
                ) : null}
              </div>
              <div className="mt-1.5 text-[11px] text-slate-600 truncate">
                {s.actor || (s.current ? 'กำลังรอพิจารณา' : 'รอลำดับถัดไป')}
              </div>
              {s.time && (
                <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                  {new Date(s.time).toLocaleString('th-TH', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        {request.status === 'rejected' && (
          <div className="mt-4 border border-red-200 bg-red-50 rounded-lg p-3.5 flex items-start gap-2.5 text-sm text-red-800">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">เอกสารถูกปฏิเสธโดย {request.rejectedBy}:</span>{' '}
              <span>{request.rejectedReason}</span>
            </div>
          </div>
        )}
      </div>

      {/* Action Panel for Approver OR Employee Receipt */}
      {(canApproveCurrentStep || canConfirmReceipt) && (
        <div className="border border-blue-200 bg-white rounded-lg p-5 space-y-4 no-print">
          {initialLineAction && (
            <div className="border border-emerald-200 bg-emerald-50 text-emerald-900 px-3.5 py-2 rounded-lg text-xs font-medium">
              เปิดคำร้องจากลิงก์แจ้งเตือน LINE —{' '}
              {dbUser?.signatureUrl
                ? 'ระบบดึงลายเซ็นที่จดจำไว้ให้อัตโนมัติ พร้อมกดยืนยันได้ทันที'
                : 'กรุณาลงลายมือชื่ออิเล็กทรอนิกส์ด้านล่างเพื่อดำเนินการ'}
            </div>
          )}
          <div className="flex items-center gap-2 text-sm font-bold text-blue-900">
            <UserCheck className="w-4 h-4" />
            <span>
              {canConfirmReceipt
                ? 'ยืนยันการรับเอกสาร (สำหรับพนักงานผู้ยื่นคำร้อง)'
                : `ดำเนินการพิจารณาอนุมัติ (${effectiveStatusLabel})`}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7">
              <SignaturePad
                value={actionSig}
                onChange={setActionSig}
                savedSignature={dbUser?.signatureUrl}
                label={
                  canConfirmReceipt
                    ? 'ลงลายมือชื่อรับเอกสาร (Receipt Signature)'
                    : 'ลงลายมือชื่อผู้อนุมัติ (Approver E-Signature)'
                }
                rememberInProfile={rememberSig}
                onToggleRemember={setRememberSig}
                onSaveProfileSignature={handleSaveSigToProfile}
                savingProfileSignature={savingSigProfile}
              />
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  ความเห็นเพิ่มเติม / เหตุผล (บังคับระบุหากไม่อนุมัติ)
                </label>
                <textarea
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={
                    canConfirmReceipt
                      ? 'เช่น ได้รับเอกสารฉบับจริง / ไฟล์ PDF ครบถ้วนแล้ว'
                      : 'ระบุความเห็นหรือเหตุผลประกอบการพิจารณา...'
                  }
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-800"
                />
              </div>

              {actionError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                  {actionError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2.5">
                {canApproveCurrentStep && (
                  <>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => handleAction('reject')}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-red-700 border border-red-200 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>ไม่อนุมัติ (Reject)</span>
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => handleAction('approve')}
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {processing ? 'กำลังบันทึก...' : 'อนุมัติคำร้อง (Approve)'}
                      </span>
                    </button>
                  </>
                )}

                {canConfirmReceipt && (
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleAction('receive')}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    <span>
                      {processing
                        ? 'กำลังบันทึก...'
                        : 'ยืนยันการรับเอกสาร (Received)'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Standalone IT Comment Panel for F-GA-007 */}
      {canWriteItComment && (
        <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-3 no-print">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <MessageSquarePlus className="w-4 h-4 text-blue-900" />
              <span>ความคิดเห็นเจ้าหน้าที่ IT (แสดงในช่องความคิดเห็นของเอกสาร F-GA-007)</span>
            </div>
            {request.itCommentAt && (
              <span className="text-[11px] text-slate-400 tabular-nums">
                บันทึกล่าสุด{' '}
                {new Date(request.itCommentAt).toLocaleString('th-TH', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <textarea
              rows={2}
              value={itCommentInput}
              onChange={(e) => setItCommentInput(e.target.value)}
              placeholder="เช่น รับเรื่องดำเนินการแล้ว, รอจัดซื้ออะไหล่, ตรวจสอบเครื่องเรียบร้อย..."
              className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-800"
            />
            <button
              type="button"
              disabled={savingItComment || !itCommentInput.trim()}
              onClick={handleSaveItComment}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              {savingItComment ? 'กำลังบันทึก...' : 'บันทึกความคิดเห็น IT'}
            </button>
          </div>
          {itCommentError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
              {itCommentError}
            </div>
          )}
          {itCommentNotice && (
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">
              {itCommentNotice}
            </div>
          )}
        </div>
      )}

      {isEditing && userIsSuperAdmin && (
        <div className="border-2 border-amber-300 bg-amber-50/40 rounded-xl p-5 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                <Pencil className="w-4 h-4 text-amber-700" />
                <span>โหมดแก้ไขเอกสารคำร้อง (Super Admin · SAT0417)</span>
              </h3>
              <p className="text-xs text-amber-900/80 mt-0.5">
                คุณสามารถแก้ไขข้อมูลผู้ยื่น ช่องทางรับ สถานะ และรายละเอียดภายในแบบฟอร์มด้านล่างได้โดยตรง
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setIsEditing(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveAdminEdit}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingEdit ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                ชื่อผู้ยื่นคำร้อง (English)
              </label>
              <input
                type="text"
                value={editRequesterName}
                onChange={(e) => setEditRequesterName(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                รหัสพนักงาน
              </label>
              <input
                type="text"
                value={editRequesterCode}
                onChange={(e) => setEditRequesterCode(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                แผนก / ฝ่าย
              </label>
              <input
                type="text"
                value={editRequesterDept}
                onChange={(e) => setEditRequesterDept(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                อีเมลผู้ยื่นคำร้อง
              </label>
              <input
                type="email"
                value={editRequesterEmail}
                onChange={(e) => setEditRequesterEmail(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                ช่องทางรับเอกสาร
              </label>
              <select
                value={editDeliveryMethod}
                onChange={(e) =>
                  setEditDeliveryMethod(e.target.value as DeliveryMethod)
                }
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
              >
                {Object.entries(DELIVERY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                สถานะคำร้อง
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as RequestStatus)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
              >
                {(Object.keys(STATUS_LABELS) as RequestStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              หมายเหตุการแก้ไข (บันทึกลงประวัติเอกสาร / Optional)
            </label>
            <input
              type="text"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              placeholder="เช่น แก้ไขจำนวนเงิน / ปรับปรุงวันที่ตามคำขอพนักงาน"
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
            />
          </div>

          {editError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {editError}
            </div>
          )}
        </div>
      )}

      {/* Official Corporate Document Paper */}
      <OfficialFormRenderer
        formType={request.formType as FormCode}
        data={isEditing && userIsSuperAdmin ? editFormData : request.formData}
        onChange={isEditing && userIsSuperAdmin ? setEditFormData : undefined}
        mode={isEditing && userIsSuperAdmin ? 'edit' : 'view'}
        requestMeta={request}
        deliveryMethod={
          isEditing && userIsSuperAdmin
            ? editDeliveryMethod
            : request.deliveryMethod
        }
      />

      {/* Audit Logs & Automated Email Notification History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 no-print">
        <div className="border border-slate-200 bg-white rounded-lg p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">
            ประวัติการดำเนินการเอกสาร (Audit Trail)
          </h3>
          <div className="divide-y divide-slate-100">
            {logs.map((log) => (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    {log.actorName}{' '}
                    <span className="font-normal text-slate-500">
                      ({ROLE_LABELS[log.actorRole as UserRole] || log.actorRole})
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {log.comment || log.action}
                  </div>
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                  {new Date(log.createdAt).toLocaleString('th-TH', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-4">
          {(() => {
            const selectedPairs = collectUniqueRecipientsFromIds(
              emailCandidates,
              selectedEmailIds
            );
            const activeStage: EmailTemplateStage =
              emailStageMode === 'notify'
                ? 'notify'
                : liveStageEmail?.stage || 'pending_dept_head';
            const activeRecipientEmail =
              selectedPairs.length > 0
                ? selectedPairs.map((p) => p.email).join(',')
                : liveStageEmail?.recipientEmail ||
                  request.requesterEmail ||
                  'duangrat.t@suminoaapico.com';
            const activeRecipientName =
              selectedPairs.length > 0
                ? selectedPairs.length === 1
                  ? selectedPairs[0].name
                  : 'ผู้เกี่ยวข้องทุกท่าน / Related Recipients'
                : liveStageEmail?.recipientName || request.requesterName;
            const activeDraft = buildFormalEmailForRequestSnapshot(
              request,
              {
                email: activeRecipientEmail,
                name: activeRecipientName,
                positionLabel:
                  emailStageMode === 'current_stage'
                    ? liveStageEmail?.positionLabel
                    : undefined,
              },
              activeStage,
              {
                customNote: customEmailNote.trim() || undefined,
                relatedRecipientsText:
                  selectedPairs.length > 0
                    ? selectedPairs.map((p) => p.name).join(', ')
                    : undefined,
              }
            );

            const handleSendSelectedEmails = async () => {
              if (!dbUser || !request) return;
              const targets =
                selectedPairs.length > 0
                  ? selectedPairs.map((p) => ({ email: p.email, name: p.name }))
                  : activeRecipientEmail
                      .split(',')
                      .map((e) => e.trim())
                      .filter(Boolean)
                      .map((e) => ({ email: e, name: activeRecipientName }));
              setSendingEmail(true);
              setEmailDispatchBanner(null);
              try {
                const res = await sendCustomBilingualEmailNotification({
                  req: request,
                  recipients: targets,
                  sender: dbUser,
                  stageMode: activeStage,
                  customNote: customEmailNote.trim() || undefined,
                });
                setEmailDispatchBanner({
                  text: res.serverSent
                    ? `${res.message} (${res.acceptedEmails.join(', ')})`
                    : res.message,
                  ok: res.serverSent,
                  mailtoHref: res.serverSent ? undefined : res.mailtoHref,
                });
                if (res.serverSent) {
                  setSubmitEmailNotice(null);
                }
                await loadDetail();
              } catch (err: any) {
                setEmailDispatchBanner({
                  text: err?.message || 'ไม่สามารถส่งอีเมลแจ้งเตือนได้',
                  ok: false,
                  mailtoHref: activeDraft.mailtoHref,
                });
              } finally {
                setSendingEmail(false);
              }
            };

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Mail className="w-4 h-4 text-blue-900" />
                    <span>แจ้งเตือนอีเมลผู้ที่เกี่ยวข้อง (ภาษาไทย / English)</span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={sendingEmail}
                      onClick={handleSendSelectedEmails}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {sendingEmail
                          ? 'กำลังส่งอีเมล...'
                          : `ส่งการ์ด Flex อีเมล (${selectedPairs.length || 1})`}
                      </span>
                    </button>
                    <a
                      href={activeDraft.mailtoHref}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>เปิด Outlook / Mailto</span>
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        const plain = `${activeDraft.subject}\n\n${activeDraft.body}`;
                        try {
                          if (
                            typeof ClipboardItem !== 'undefined' &&
                            navigator.clipboard.write
                          ) {
                            await navigator.clipboard.write([
                              new ClipboardItem({
                                'text/plain': new Blob([plain], {
                                  type: 'text/plain',
                                }),
                                'text/html': new Blob([activeDraft.htmlBody], {
                                  type: 'text/html',
                                }),
                              }),
                            ]);
                          } else {
                            await navigator.clipboard.writeText(plain);
                          }
                          setCopiedEmailKey('live');
                          window.setTimeout(() => setCopiedEmailKey(null), 2000);
                        } catch {
                          // ignore clipboard error
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50 transition-colors"
                    >
                      {copiedEmailKey === 'live' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span>คัดลอก Flex แล้ว</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>คัดลอก Flex วางในเมล</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {emailDispatchBanner && (
                  <div
                    className={`px-3 py-2.5 rounded-lg text-xs border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      emailDispatchBanner.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                  >
                    <span>{emailDispatchBanner.text}</span>
                    {!emailDispatchBanner.ok && emailDispatchBanner.mailtoHref && (
                      <a
                        href={emailDispatchBanner.mailtoHref}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 shrink-0 self-start sm:self-auto"
                      >
                        <Mail className="w-3 h-3" />
                        <span>เปิดส่งผ่าน Outlook / แอปเมล</span>
                      </a>
                    )}
                  </div>
                )}

                {emailCandidates.length > 0 && (
                  <div className="border border-slate-200 bg-slate-50/50 rounded-lg p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-700">
                        รูปแบบข้อความ:
                      </span>
                      <button
                        type="button"
                        onClick={() => setEmailStageMode('notify')}
                        className={`px-2.5 py-1 rounded-md font-semibold border transition-colors ${
                          emailStageMode === 'notify'
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        แจ้งรับทราบ &amp; ดำเนินเอกสารต่อ
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmailStageMode('current_stage')}
                        className={`px-2.5 py-1 rounded-md font-semibold border transition-colors ${
                          emailStageMode === 'current_stage'
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        ขออนุมัติขั้นตอนปัจจุบัน ({effectiveStatusLabel})
                      </button>
                    </div>

                    <EmailRecipientSelector
                      candidates={emailCandidates}
                      selectedIds={selectedEmailIds}
                      onChangeSelectedIds={setSelectedEmailIds}
                      presetApproverIds={stageApproverIds}
                      presetApproverLabel="ผู้อนุมัติขั้นตอนปัจจุบัน"
                      presetDeptIds={emailCandidates
                        .filter((c) =>
                          samePrimaryDepartment(
                            c.department,
                            request.requesterDepartment
                          )
                        )
                        .map((c) => c.empNo || c.uid)}
                      compact
                    />

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        หมายเหตุเพิ่มเติมในอีเมล (ถ้ามี / Optional Note)
                      </label>
                      <input
                        type="text"
                        value={customEmailNote}
                        onChange={(e) => setCustomEmailNote(e.target.value)}
                        placeholder="เช่น รบกวนดำเนินการต่อและแจ้งผลกลับ / Please review and proceed"
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-900 focus:outline-none focus:border-blue-800"
                      />
                    </div>
                  </div>
                )}

                <div className="border border-blue-200 bg-slate-100/80 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-blue-900">
                      ตัวอย่างการ์ด Flex อีเมล (ไทย / EN): ถึง {activeRecipientName} (
                      {activeRecipientEmail})
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEmailPreviewMode('flex')}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                          emailPreviewMode === 'flex'
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        การ์ด Flex สวยงาม
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmailPreviewMode('text')}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                          emailPreviewMode === 'text'
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        ข้อความล้วน
                      </button>
                      <a
                        href={activeDraft.actionUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 transition-colors"
                      >
                        <span>กดเข้าระบบเพื่ออนุมัติ</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                  <div className="text-xs font-bold text-slate-900 bg-white border border-slate-200 rounded-lg px-3 py-2">
                    หัวข้ออีเมล: {activeDraft.subject}
                  </div>
                  {emailPreviewMode === 'flex' ? (
                    <div className="py-1">
                      <EmailFlexCardPreview card={activeDraft.flexCard} />
                    </div>
                  ) : (
                    <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed bg-white border border-slate-200 rounded-lg p-3 max-h-72 overflow-y-auto">
                      {activeDraft.body}
                    </pre>
                  )}
                </div>
              </>
            );
          })()}

          {notifications.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="text-xs font-semibold text-slate-600">
                ประวัติอีเมลที่ระบบบันทึกไว้ ({notifications.length} รายการ):
              </div>
              {notifications.map((n) => {
                const nUrl = n.actionUrl || buildRequestDeepLink(n.requestId);
                return (
                  <div
                    key={n.id}
                    className="border border-slate-200 bg-slate-50/50 rounded-lg p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-semibold ${
                            n.status === 'sent'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {n.status === 'sent'
                            ? 'ส่งสำเร็จถึง:'
                            : 'รอส่ง / บันทึกไว้ถึง:'}{' '}
                          {n.recipientName ? `${n.recipientName} ` : ''}
                          ({n.recipientEmail || '-'})
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            n.status === 'sent'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {n.status === 'sent'
                            ? 'ส่งผ่านเซิร์ฟเวอร์แล้ว'
                            : 'ยังไม่ถูกส่งอัตโนมัติ'}
                        </span>
                      </div>
                      <span className="text-slate-400 tabular-nums">
                        {new Date(n.sentAt).toLocaleString('th-TH', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900">
                      {n.subject}
                    </div>
                    <pre className="text-xs text-slate-600 whitespace-pre-wrap font-sans leading-relaxed">
                      {n.body}
                    </pre>
                    <div className="pt-1 flex flex-wrap gap-2">
                      <a
                        href={nUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-900 rounded hover:bg-blue-800 transition-colors"
                      >
                        <span>เปิดระบบเพื่อดำเนินการ</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {confirmDeleteOpen && userIsSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-600" />
                <span>ยืนยันการลบรายการเอกสาร (Super Admin)</span>
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                คุณต้องการลบคำร้อง{' '}
                <span className="font-mono font-bold text-blue-900">
                  {request.docNumber}
                </span>{' '}
                ของ{' '}
                <span className="font-semibold text-slate-900">
                  {request.requesterName}
                </span>{' '}
                ออกจากระบบถาวรหรือไม่? (รวมประวัติอนุมัติและการแจ้งเตือนทั้งหมด)
              </p>
            </div>

            {deleteError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeleteError(null);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteRequest}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? 'กำลังลบ...' : 'ยืนยันลบรายการถาวร'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
