import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  Eye,
  MessageCircle,
  Copy,
  Check,
  ExternalLink,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { deleteDocumentRequestAsAdmin } from '../lib/firestore-db';
import { LINE_OA_ADD_URL, LINE_OA_ID } from '../lib/line-flex';
import { isOwnRequest, isSuperAdminIdentity } from '../lib/roles';
import {
  DELIVERY_LABELS,
  FORM_CATALOG,
  FORM_MAP,
  STATUS_LABELS,
  type DocumentRequest,
  type FormCode,
  type RequestStatus,
} from '../types/document';

interface DashboardViewProps {
  requests: DocumentRequest[];
  loading: boolean;
  onSelectRequest: (id: string) => void;
  onEditRequest?: (id: string) => void;
  onCreateNew: () => void;
  onDeleted?: () => void;
}

type StatusFilter = 'all' | 'pending' | 'approved' | 'completed' | 'rejected';

export const DashboardView: React.FC<DashboardViewProps> = ({
  requests,
  loading,
  onSelectRequest,
  onEditRequest,
  onCreateNew,
  onDeleted,
}) => {
  const { dbUser } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [formFilter, setFormFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedOa, setCopiedOa] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRequest | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const userIsSuperAdmin = isSuperAdminIdentity(dbUser);

  const handleCopyOa = async () => {
    try {
      await navigator.clipboard.writeText(LINE_OA_ID);
      setCopiedOa(true);
      window.setTimeout(() => setCopiedOa(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleConfirmDelete = async () => {
    if (!dbUser || !deleteTarget || !userIsSuperAdmin) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDocumentRequestAsAdmin(deleteTarget.id, dbUser);
      setDeleteTarget(null);
      onDeleted?.();
    } catch (err: any) {
      setDeleteError(err?.message || 'ไม่สามารถลบรายการคำร้องได้');
    } finally {
      setDeleting(false);
    }
  };

  const dashboardRequests = useMemo(() => {
    if (!dbUser) return [];
    if (userIsSuperAdmin) return requests;
    return requests.filter((req) => isOwnRequest(dbUser, req));
  }, [requests, dbUser, userIsSuperAdmin]);

  const scopeNotice = useMemo(() => {
    if (!dbUser) return '';
    if (userIsSuperAdmin) {
      return 'สิทธิ์ Super Admin (SAT0417 · นายกิตติ์ธนา คำมูล): แสดง แก้ไข และลบคำร้องได้ทุกรายการในองค์กร';
    }
    return 'สิทธิ์ผู้ใช้งาน: แสดงเฉพาะรายการคำร้องของตนเองที่ยื่นขอเอกสารเท่านั้น';
  }, [dbUser, userIsSuperAdmin]);

  const stats = useMemo(() => {
    const total = dashboardRequests.length;
    const pending = dashboardRequests.filter((r) =>
      ['pending_dept_head', 'pending_hr', 'pending_manager'].includes(r.status)
    ).length;
    const readyOrDone = dashboardRequests.filter((r) =>
      ['approved', 'completed'].includes(r.status)
    ).length;
    const rejected = dashboardRequests.filter((r) => r.status === 'rejected').length;
    return { total, pending, readyOrDone, rejected };
  }, [dashboardRequests]);

  const filtered = useMemo(() => {
    return dashboardRequests.filter((req) => {
      if (statusFilter === 'pending') {
        if (
          !['pending_dept_head', 'pending_hr', 'pending_manager'].includes(
            req.status
          )
        ) {
          return false;
        }
      } else if (statusFilter !== 'all' && req.status !== statusFilter) {
        return false;
      }

      if (formFilter !== 'all' && req.formType !== formFilter) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const formTitle =
          FORM_MAP[req.formType as FormCode]?.titleTh?.toLowerCase() || '';
        return (
          req.docNumber.toLowerCase().includes(q) ||
          req.requesterName.toLowerCase().includes(q) ||
          req.requesterDepartment.toLowerCase().includes(q) ||
          req.formType.toLowerCase().includes(q) ||
          formTitle.includes(q)
        );
      }
      return true;
    });
  }, [dashboardRequests, statusFilter, formFilter, searchQuery]);

  const renderStatusLabel = (status: RequestStatus, formType?: string) => {
    const meta = STATUS_LABELS[status];
    const label =
      formType === 'F-HR-011' && status === 'approved'
        ? 'อนุมัติเรียบร้อยแล้ว (2 ขั้นตอน)'
        : formType === 'F-GA-007' && status === 'pending_hr'
        ? 'รอฝ่ายบุคคล / เจ้าหน้าที่ IT (SAT0417) อนุมัติ'
        : meta.label;
    return (
      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.textClass}`}>
        {status === 'rejected' ? (
          <XCircle className="w-3.5 h-3.5 shrink-0" />
        ) : status === 'approved' || status === 'completed' ? (
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Clock className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {scopeNotice && (
        <div className="border border-slate-200 bg-white rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-medium text-slate-800">{scopeNotice}</span>
          {dbUser && (
            <span className="font-mono text-slate-500">
              {dbUser.employeeCode || dbUser.uid} · {dbUser.name}
            </span>
          )}
        </div>
      )}

      {/* LINE OA Document Tracking Banner */}
      <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#06C755] text-white flex items-center justify-center shrink-0">
            <MessageCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-bold text-emerald-950 flex flex-wrap items-center gap-1.5">
              <span>แอดไลน์ {LINE_OA_ID} เพื่อติดตามเอกสารที่ขอดำเนินการ</span>
              {dbUser?.lineUserId && (
                <span className="font-semibold text-emerald-700">
                  · เชื่อมต่อบัญชี LINE แล้ว
                </span>
              )}
            </div>
            <p className="text-[11px] text-emerald-900/90 leading-relaxed">
              {dbUser?.lineUserId
                ? `เพิ่มเพื่อน LINE OA (${LINE_OA_ID}) เพื่อรับการ์ดแจ้งเตือนสถานะคำร้องและอนุมัติเอกสารผ่านแชท LINE ได้ทันที`
                : `เพิ่มเพื่อน LINE OA (${LINE_OA_ID}) แล้วพิมพ์รหัสพนักงาน (${dbUser?.employeeCode || 'เช่น SAT0009'}) ส่งในแชท เพื่อติดตามสถานะคำร้องทุกขั้นตอน`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyOa}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-mono font-semibold text-emerald-900 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-100/60 transition-colors"
          >
            {copiedOa ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                <span>คัดลอกแล้ว</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>{LINE_OA_ID}</span>
              </>
            )}
          </button>
          <a
            href={LINE_OA_ADD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>แอดไลน์ {LINE_OA_ID}</span>
          </a>
        </div>
      </div>

      {/* 4 Summary Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="border border-slate-200 bg-white rounded-lg p-3.5 sm:p-4">
          <div className="text-xs font-medium text-slate-500">คำร้องทั้งหมด</div>
          <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {stats.total}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-400">รายการในระบบ</div>
        </div>
        <div className="border border-slate-200 bg-white rounded-lg p-3.5 sm:p-4">
          <div className="text-xs font-medium text-slate-500">รอการอนุมัติ</div>
          <div className="mt-1 text-xl sm:text-2xl font-bold text-amber-700 tabular-nums">
            {stats.pending}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-400">
            หัวหน้า / HR / ผู้บริหาร
          </div>
        </div>
        <div className="border border-slate-200 bg-white rounded-lg p-3.5 sm:p-4">
          <div className="text-xs font-medium text-slate-500">
            อนุมัติแล้ว / เสร็จสมบูรณ์
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold text-emerald-700 tabular-nums">
            {stats.readyOrDone}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-400">
            พร้อมรับหรือรับเอกสารแล้ว
          </div>
        </div>
        <div className="border border-slate-200 bg-white rounded-lg p-3.5 sm:p-4">
          <div className="text-xs font-medium text-slate-500">ไม่อนุมัติ</div>
          <div className="mt-1 text-xl sm:text-2xl font-bold text-red-700 tabular-nums">
            {stats.rejected}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-400">ส่งกลับผู้ยื่นคำร้อง</div>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="border border-slate-200 bg-white rounded-lg p-3.5 sm:p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto no-scrollbar">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['pending', 'รอดำเนินการ'],
                ['approved', 'อนุมัติแล้ว'],
                ['completed', 'รับเอกสารแล้ว'],
                ['rejected', 'ไม่อนุมัติ'],
              ] as Array<[StatusFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={formFilter}
              onChange={(e) => setFormFilter(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-blue-800"
            >
              <option value="all">ทุกแบบฟอร์ม (8 ประเภท)</option>
              {FORM_CATALOG.map((f) => (
                <option key={f.code} value={f.code}>
                  {f.code} - {f.titleTh}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาเลขที่เอกสาร, ชื่อ, แผนก..."
                className="w-full sm:w-56 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-800"
              />
            </div>
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="space-y-2.5 py-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-11 bg-slate-100 rounded animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 px-4 border-t border-slate-100">
            <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-900">
              ยังไม่มีรายการคำร้องเอกสารที่ตรงกับเงื่อนไข
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              คุณสามารถเริ่มต้นสร้างคำร้องเอกสารใหม่จากแบบฟอร์มมาตรฐานทั้ง 8 ประเภท พร้อมลงลายมือชื่ออิเล็กทรอนิกส์ได้ทันที
            </p>
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>ยื่นคำร้องเอกสารใหม่</span>
            </button>
          </div>
        ) : (
          <>
            {/* Mobile App Card List */}
            <div className="md:hidden divide-y divide-slate-100 border-t border-slate-200">
              {filtered.map((req) => {
                const formMeta = FORM_MAP[req.formType as FormCode];
                return (
                  <div
                    key={req.id}
                    onClick={() => onSelectRequest(req.id)}
                    className="w-full text-left py-3.5 px-1 active:bg-slate-50 transition-colors space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-blue-900 tabular-nums">
                        {req.docNumber}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {new Date(req.createdAt).toLocaleDateString('th-TH', {
                          year: '2-digit',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 leading-snug">
                      {formMeta?.titleTh || req.formType}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
                      <span>{req.requesterName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-500">{req.requesterDepartment}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {renderStatusLabel(req.status, req.formType)}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRequest(req.id);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-900 px-2 py-1 rounded border border-slate-200 bg-white"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>เปิดดู</span>
                        </button>
                        {userIsSuperAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onEditRequest) {
                                  onEditRequest(req.id);
                                } else {
                                  onSelectRequest(req.id);
                                }
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 px-2 py-1 rounded border border-amber-200 bg-amber-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>แก้ไข</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteError(null);
                                setDeleteTarget(req);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 px-2 py-1 rounded border border-red-200 bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>ลบ</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto border-t border-slate-200">
              <table className="w-full min-w-[780px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                    <th className="py-2.5 px-3">เลขที่เอกสาร</th>
                    <th className="py-2.5 px-3">แบบฟอร์ม</th>
                    <th className="py-2.5 px-3">ผู้ยื่นคำร้อง</th>
                    <th className="py-2.5 px-3">ช่องทางรับ</th>
                    <th className="py-2.5 px-3">สถานะปัจจุบัน</th>
                    <th className="py-2.5 px-3">วันที่ยื่น</th>
                    <th className="py-2.5 px-3 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((req) => {
                    const formMeta = FORM_MAP[req.formType as FormCode];
                    return (
                      <tr
                        key={req.id}
                        onClick={() => onSelectRequest(req.id)}
                        className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3 font-mono text-xs font-semibold text-blue-900 tabular-nums whitespace-nowrap">
                          {req.docNumber}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900 text-xs sm:text-sm">
                            {formMeta?.titleTh || req.formType}
                          </div>
                          <div className="text-xs text-slate-500 font-mono">
                            {req.formType}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-xs sm:text-sm font-medium text-slate-900">
                            {req.requesterName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {req.requesterDepartment}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {DELIVERY_LABELS[req.deliveryMethod] ||
                            req.deliveryMethod}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {renderStatusLabel(req.status, req.formType)}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {new Date(req.createdAt).toLocaleDateString('th-TH', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectRequest(req.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-white hover:border-slate-300 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>เปิดดู</span>
                            </button>
                            {userIsSuperAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (onEditRequest) {
                                      onEditRequest(req.id);
                                    } else {
                                      onSelectRequest(req.id);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 border border-amber-200 bg-amber-50 rounded hover:bg-amber-100 transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>แก้ไข</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteError(null);
                                    setDeleteTarget(req);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 border border-red-200 bg-red-50 rounded hover:bg-red-100 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>ลบ</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {deleteTarget && userIsSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-600" />
                <span>ยืนยันการลบรายการเอกสาร (Super Admin)</span>
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                คุณต้องการลบคำร้อง{' '}
                <span className="font-mono font-bold text-blue-900">
                  {deleteTarget.docNumber}
                </span>{' '}
                ({FORM_MAP[deleteTarget.formType as FormCode]?.titleTh || deleteTarget.formType}) ของ{' '}
                <span className="font-semibold text-slate-900">
                  {deleteTarget.requesterName}
                </span>{' '}
                ออกจากระบบถาวรหรือไม่? (รวมประวัติอนุมัติและแจ้งเตือนทั้งหมด)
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
                  setDeleteTarget(null);
                  setDeleteError(null);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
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
