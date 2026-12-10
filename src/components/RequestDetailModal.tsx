import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getRequestDetail,
  processApprovalAction,
  resolveEmailRecipientsForStage,
  resolveLineRecipientsForStage,
  sendAndLogLineFlex,
  updateItRequestComment,
} from '../lib/firestore-db';
import {
  DELIVERY_LABELS,
  FORM_MAP,
  ROLE_LABELS,
  STATUS_LABELS,
  type ApprovalLog,
  type DocumentRequest,
  type EmailNotification,
  type FormCode,
  type UserRole,
} from '../types/document';
import { OfficialFormRenderer } from './forms/OfficialFormRenderer';
import { SignaturePad } from './SignaturePad';
import {
  canSupervisorActAsDeptHead,
  isHrApproverUser,
  isItOfficerUser,
  isSuperAdminIdentity,
} from '../lib/roles';
import {
  buildFormalEmailForRequestSnapshot,
  type FormalEmailOutput,
} from '../lib/email-templates';
import { buildRequestDeepLink } from '../lib/line-flex';

interface RequestDetailModalProps {
  requestId: string;
  initialLineAction?: 'approve' | 'reject' | null;
  onBack: () => void;
  onUpdated: () => void;
}

export const RequestDetailModal: React.FC<RequestDetailModalProps> = ({
  requestId,
  initialLineAction = null,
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
    draft: FormalEmailOutput;
  } | null>(null);

  const loadDetail = async () => {
    if (!dbUser) return;
    setLoading(true);
    setError(null);
    try {
      const detail = await getRequestDetail(requestId, dbUser);
      if (!detail) {
        setError('ไม่พบเอกสารคำร้องที่ระบุ');
        setRequest(null);
        setLiveStageEmail(null);
      } else {
        setRequest(detail.request);
        setItCommentInput(detail.request.itComment || '');
        setLogs(detail.logs);
        setNotifications(detail.notifications);

        const stageForDraft =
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

  useEffect(() => {
    if (dbUser?.signatureUrl && !actionSig) {
      setActionSig(dbUser.signatureUrl);
    }
  }, [dbUser, actionSig]);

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
    (request.requesterUid === dbUser.uid || userIsSuperAdmin);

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

  const handleSaveSigToProfile = async () => {
    if (!actionSig) return;
    setSavingSigProfile(true);
    try {
      await rememberSignature(actionSig);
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

      {/* Official Corporate Document Paper */}
      <OfficialFormRenderer
        formType={request.formType as FormCode}
        data={request.formData}
        mode="view"
        requestMeta={request}
        deliveryMethod={request.deliveryMethod}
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Mail className="w-4 h-4 text-blue-900" />
              <span>ข้อความอีเมลทางการขออนุมัติ &amp; ลิงก์เข้าระบบ</span>
            </h3>
            {liveStageEmail && (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={liveStageEmail.draft.mailtoHref}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>เปิดส่งอีเมล (Mailto)</span>
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    const plain = `${liveStageEmail.draft.subject}\n\n${liveStageEmail.draft.body}`;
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
                            'text/html': new Blob(
                              [liveStageEmail.draft.htmlBody],
                              { type: 'text/html' }
                            ),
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
                      <span>คัดลอกอีเมลแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>คัดลอกอีเมลทางการ</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {liveStageEmail && (
            <div className="border border-blue-200 bg-blue-50/40 rounded-lg p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-blue-900">
                  อีเมลขั้นตอนปัจจุบัน ({effectiveStatusLabel}): ถึง{' '}
                  {liveStageEmail.recipientName} ({liveStageEmail.recipientEmail})
                </span>
                <a
                  href={liveStageEmail.draft.actionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-900 rounded hover:bg-blue-800 transition-colors"
                >
                  <span>ปุ่มลิงก์เข้าระบบ</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="text-xs font-bold text-slate-900">
                {liveStageEmail.draft.subject}
              </div>
              <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed bg-white border border-slate-200 rounded p-3 max-h-60 overflow-y-auto">
                {liveStageEmail.draft.body}
              </pre>
            </div>
          )}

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
                      <span className="font-semibold text-emerald-700">
                        ส่งถึง: {n.recipientName ? `${n.recipientName} ` : ''}
                        ({n.recipientEmail || '-'})
                      </span>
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
    </div>
  );
};
