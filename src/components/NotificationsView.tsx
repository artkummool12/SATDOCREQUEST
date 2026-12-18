import React, { useEffect, useMemo, useState } from 'react';
import {
  Mail,
  Eye,
  CheckCircle2,
  MessageSquareShare,
  Copy,
  Check,
  ExternalLink,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  listEmailNotifications,
  listLineNotifications,
} from '../lib/firestore-db';
import {
  APP_PUBLIC_URL,
  DEFAULT_LINE_GROUP_ID,
  buildDocFlowLineFlexPayload,
  buildRequestDeepLink,
  fetchLineBridgeStatus,
  formatThaiDateTimeShort,
  getDocumentColorTheme,
  getStatusColorTheme,
  type LineFlexEventType,
} from '../lib/line-flex';
import { buildFormalEmailOutput } from '../lib/email-templates';
import {
  FORM_CATALOG,
  FORM_MAP,
  type EmailNotification,
  type FormCode,
  type LineNotificationRecord,
} from '../types/document';

interface NotificationsViewProps {
  onSelectRequest: (requestId: string) => void;
}

const PREVIEW_FORM_CLASSES: Record<
  FormCode,
  {
    headerBg: string;
    subtext: string;
    codeText: string;
    accentText: string;
    softBox: string;
    btnBg: string;
    dot: string;
  }
> = {
  'F-HR-011': {
    headerBg: 'bg-indigo-800',
    subtext: 'text-indigo-200',
    codeText: 'text-indigo-800',
    accentText: 'text-indigo-700',
    softBox: 'bg-indigo-50 text-indigo-800',
    btnBg: 'bg-indigo-800 hover:bg-indigo-700',
    dot: 'bg-indigo-600',
  },
  'F-HR-012': {
    headerBg: 'bg-amber-700',
    subtext: 'text-amber-100',
    codeText: 'text-amber-700',
    accentText: 'text-amber-700',
    softBox: 'bg-amber-50 text-amber-800',
    btnBg: 'bg-amber-700 hover:bg-amber-600',
    dot: 'bg-amber-600',
  },
  'F-HR-029': {
    headerBg: 'bg-sky-700',
    subtext: 'text-sky-100',
    codeText: 'text-sky-700',
    accentText: 'text-sky-700',
    softBox: 'bg-sky-50 text-sky-800',
    btnBg: 'bg-sky-700 hover:bg-sky-600',
    dot: 'bg-sky-600',
  },
  'F-HR-032': {
    headerBg: 'bg-rose-700',
    subtext: 'text-rose-100',
    codeText: 'text-rose-700',
    accentText: 'text-rose-700',
    softBox: 'bg-rose-50 text-rose-800',
    btnBg: 'bg-rose-700 hover:bg-rose-600',
    dot: 'bg-rose-600',
  },
  'F-HR-036': {
    headerBg: 'bg-teal-700',
    subtext: 'text-teal-100',
    codeText: 'text-teal-700',
    accentText: 'text-teal-700',
    softBox: 'bg-teal-50 text-teal-800',
    btnBg: 'bg-teal-700 hover:bg-teal-600',
    dot: 'bg-teal-600',
  },
  'F-HR-051': {
    headerBg: 'bg-fuchsia-700',
    subtext: 'text-fuchsia-100',
    codeText: 'text-fuchsia-700',
    accentText: 'text-fuchsia-700',
    softBox: 'bg-fuchsia-50 text-fuchsia-800',
    btnBg: 'bg-fuchsia-700 hover:bg-fuchsia-600',
    dot: 'bg-fuchsia-600',
  },
  'F-GA-007': {
    headerBg: 'bg-violet-700',
    subtext: 'text-violet-100',
    codeText: 'text-violet-700',
    accentText: 'text-violet-700',
    softBox: 'bg-violet-50 text-violet-800',
    btnBg: 'bg-violet-700 hover:bg-violet-600',
    dot: 'bg-violet-600',
  },
  'ADV-PCV': {
    headerBg: 'bg-emerald-700',
    subtext: 'text-emerald-100',
    codeText: 'text-emerald-700',
    accentText: 'text-emerald-700',
    softBox: 'bg-emerald-50 text-emerald-800',
    btnBg: 'bg-emerald-700 hover:bg-emerald-600',
    dot: 'bg-emerald-600',
  },
};

const PREVIEW_STATUS_OPTIONS: Array<{
  eventType: LineFlexEventType;
  label: string;
  statusText: string;
  pillClass: string;
  barClass: string;
  dotClass: string;
}> = [
  {
    eventType: 'submitted',
    label: 'ยื่นคำร้องใหม่',
    statusText: 'รอหัวหน้าแผนกอนุมัติ',
    pillClass: 'bg-blue-100 text-blue-900',
    barClass: 'bg-blue-100 border-l-4 border-blue-600 text-blue-900',
    dotClass: 'bg-blue-600',
  },
  {
    eventType: 'approved_dept_head',
    label: 'หัวหน้าอนุมัติ',
    statusText: 'หัวหน้าแผนกอนุมัติแล้ว · รอ HR / บัญชี',
    pillClass: 'bg-amber-100 text-amber-900',
    barClass: 'bg-amber-100 border-l-4 border-amber-600 text-amber-900',
    dotClass: 'bg-amber-600',
  },
  {
    eventType: 'approved_hr',
    label: 'HR/บัญชี ตรวจสอบแล้ว',
    statusText: 'ฝ่ายบุคคลตรวจสอบแล้ว · รอผู้บริหาร',
    pillClass: 'bg-violet-100 text-violet-900',
    barClass: 'bg-violet-100 border-l-4 border-violet-600 text-violet-900',
    dotClass: 'bg-violet-600',
  },
  {
    eventType: 'approved',
    label: 'อนุมัติสมบูรณ์',
    statusText: 'อนุมัติเรียบร้อยแล้ว',
    pillClass: 'bg-emerald-100 text-emerald-900',
    barClass: 'bg-emerald-100 border-l-4 border-emerald-700 text-emerald-900',
    dotClass: 'bg-emerald-700',
  },
  {
    eventType: 'completed',
    label: 'รับเอกสารเสร็จสิ้น',
    statusText: 'พนักงานยืนยันรับเอกสารเรียบร้อยแล้ว',
    pillClass: 'bg-teal-100 text-teal-900',
    barClass: 'bg-teal-100 border-l-4 border-teal-700 text-teal-900',
    dotClass: 'bg-teal-700',
  },
  {
    eventType: 'rejected',
    label: 'ไม่อนุมัติ',
    statusText: 'เอกสารถูกปฏิเสธ / ส่งกลับแก้ไข',
    pillClass: 'bg-red-100 text-red-900',
    barClass: 'bg-red-100 border-l-4 border-red-700 text-red-900',
    dotClass: 'bg-red-700',
  },
  {
    eventType: 'it_comment',
    label: 'อัปเดตงาน IT',
    statusText: 'เจ้าหน้าที่ IT บันทึกความคืบหน้า',
    pillClass: 'bg-sky-100 text-sky-900',
    barClass: 'bg-sky-100 border-l-4 border-sky-600 text-sky-900',
    dotClass: 'bg-sky-600',
  },
];

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  onSelectRequest,
}) => {
  const { dbUser } = useAuth();
  const [tab, setTab] = useState<'line' | 'email'>('line');
  const [emailItems, setEmailItems] = useState<EmailNotification[]>([]);
  const [lineItems, setLineItems] = useState<LineNotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [lineConfigured, setLineConfigured] = useState<boolean | null>(null);
  const [lineMode, setLineMode] = useState<string>('checking');
  const [lineGroupId, setLineGroupId] = useState<string>(DEFAULT_LINE_GROUP_ID);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewForm, setPreviewForm] = useState<FormCode>('F-GA-007');
  const [previewEvent, setPreviewEvent] = useState<LineFlexEventType>('submitted');

  const loadAll = async () => {
    if (!dbUser) return;
    setLoading(true);
    try {
      const [emails, lines, bridge] = await Promise.all([
        listEmailNotifications(dbUser),
        listLineNotifications(dbUser),
        fetchLineBridgeStatus(),
      ]);
      setEmailItems(emails);
      setLineItems(lines);
      setLineConfigured(bridge.configured);
      setLineMode(bridge.mode);
      if (bridge.defaultGroupId) {
        setLineGroupId(bridge.defaultGroupId);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbUser?.uid]);

  const activeStatusOpt =
    PREVIEW_STATUS_OPTIONS.find((s) => s.eventType === previewEvent) ||
    PREVIEW_STATUS_OPTIONS[0];
  const activeFormMeta = FORM_MAP[previewForm];
  const activeDocClasses = PREVIEW_FORM_CLASSES[previewForm];
  const activeDocTheme = getDocumentColorTheme(previewForm);
  const activeStatusTheme = getStatusColorTheme(previewEvent);

  const sampleFlex = useMemo(() => {
    return buildDocFlowLineFlexPayload({
      eventType: previewEvent,
      requestId: 'test-preview',
      docNumber: 'DOC-2569-0018',
      formType: previewForm,
      formTitle: activeFormMeta.titleTh,
      requesterName: dbUser?.name || 'พนักงานตัวอย่าง',
      requesterDepartment: dbUser?.department || 'Administration (HR/GA)',
      statusLabel: activeStatusOpt.statusText,
      includeApprovalActions: ['submitted', 'approved_dept_head', 'approved_hr'].includes(
        previewEvent
      ),
      recipientLabel: dbUser?.name || undefined,
      actorName: previewEvent === 'submitted' ? undefined : dbUser?.name || 'ผู้อนุมัติ',
      timestampIso: new Date().toISOString(),
    });
  }, [dbUser, previewForm, previewEvent, activeFormMeta.titleTh, activeStatusOpt.statusText]);

  const handleCopyJson = async (id: string, jsonText: string) => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyFormalEmail = async (
    id: string,
    plainText: string,
    htmlText: string
  ) => {
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        const item = new ClipboardItem({
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
          'text/html': new Blob([htmlText], { type: 'text/html' }),
        });
        await navigator.clipboard.write([item]);
      } else {
        await navigator.clipboard.writeText(plainText);
      }
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      try {
        await navigator.clipboard.writeText(plainText);
        setCopiedId(id);
        window.setTimeout(() => setCopiedId(null), 2000);
      } catch {
        // ignore clipboard errors
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="border border-slate-200 bg-white rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              ศูนย์แจ้งเตือน LINE Flex & อีเมลองค์กร
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              แจ้งเตือน LINE Flex แยกสีตามประเภทเอกสารทั้ง 8 แบบฟอร์ม และแยกสีตามสถานะการขอ อนุมัติ หรือดำเนินการ พร้อมลิงก์ {APP_PUBLIC_URL}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setTab('line')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'line'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquareShare className="w-3.5 h-3.5" />
              <span>LINE Flex ({lineItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('email')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'email'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>อีเมล ({emailItems.length})</span>
            </button>
          </div>
        </div>
      </div>

      {tab === 'line' ? (
        <div className="space-y-5">
          {/* Interactive LINE Flex Card Preview + Color Theme Legend */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 flex flex-col items-center gap-3">
              <div className="w-full max-w-[340px] rounded-2xl overflow-hidden border border-slate-300 shadow-md bg-white">
                <div className={`${activeDocClasses.headerBg} px-4 py-3.5 text-white transition-colors`}>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <span className={`bg-white ${activeDocClasses.codeText} px-2 py-0.5 rounded`}>
                      {previewForm}
                    </span>
                    <span className={`${activeStatusOpt.pillClass} px-2 py-0.5 rounded`}>
                      {activeStatusTheme.badgeText}
                    </span>
                  </div>
                  <div className="text-base font-bold mt-2 leading-snug">
                    {activeStatusTheme.headerTitle}
                  </div>
                  <div className={`text-xs ${activeDocClasses.subtext} mt-0.5 leading-snug`}>
                    {activeFormMeta.titleTh}
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div className={`${activeStatusOpt.barClass} rounded-lg px-3 py-2`}>
                    <div className="text-[10px] text-slate-600">สถานะล่าสุด</div>
                    <div className="text-xs font-bold">{activeStatusOpt.statusText}</div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex gap-2">
                      <span className="w-24 shrink-0 text-slate-500">เลขที่เอกสาร</span>
                      <span className={`font-bold font-mono ${activeDocClasses.accentText}`}>
                        DOC-2569-0018
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-24 shrink-0 text-slate-500">ประเภทเอกสาร</span>
                      <span className={`font-bold ${activeDocClasses.accentText}`}>
                        {previewForm} ({activeDocTheme.tagLabel})
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-24 shrink-0 text-slate-500">ผู้ยื่นคำร้อง</span>
                      <span className="font-bold text-slate-900">
                        {dbUser?.name || 'พนักงานตัวอย่าง'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-24 shrink-0 text-slate-500">แผนก / ฝ่าย</span>
                      <span className="font-bold text-slate-900">
                        {dbUser?.department || 'Administration'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-24 shrink-0 text-slate-500">วันเวลา</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatThaiDateTimeShort()}
                      </span>
                    </div>
                  </div>

                  <div className={`${activeDocClasses.softBox} rounded-md px-2.5 py-1.5 text-[11px] font-bold text-center`}>
                    {sampleFlex.contents.body.contents[2]?.contents?.[0]?.text}
                  </div>
                </div>

                <div className="bg-slate-50 px-4 py-3 border-t border-slate-100 space-y-2">
                  {['submitted', 'approved_dept_head', 'approved_hr'].includes(previewEvent) && (
                    <>
                      <div className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-[#047857] text-white text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>อนุมัติผ่าน LINE</span>
                      </div>
                      <a
                        href={APP_PUBLIC_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg ${activeDocClasses.btnBg} text-white text-xs font-bold transition-colors`}
                      >
                        <span>พิจารณาบนเว็บ</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </>
                  )}
                  <a
                    href={APP_PUBLIC_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`w-full inline-flex items-center justify-center gap-2 py-1.5 px-4 rounded-lg text-xs font-semibold transition-colors ${
                      ['submitted', 'approved_dept_head', 'approved_hr'].includes(previewEvent)
                        ? 'bg-slate-200/80 hover:bg-slate-200 text-slate-800'
                        : `${activeDocClasses.btnBg} text-white font-bold py-2`
                    }`}
                  >
                    <span>ดูรายละเอียดเอกสาร</span>
                  </a>
                  <div className="text-[10px] text-center text-slate-500 truncate">
                    {APP_PUBLIC_URL}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 border border-slate-200 bg-white rounded-lg p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  รูปแบบการ์ด LINE Flex แยกสีตามเอกสารและสถานะอัตโนมัติ
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  ทุกครั้งที่มีการยื่นคำร้องใหม่ อนุมัติแต่ละขั้น ปฏิเสธ บันทึกความเห็น IT หรือยืนยันรับเอกสาร ระบบจะส่ง LINE Flex พร้อมปุ่มเปิด{' '}
                  <span className="font-mono text-blue-900 font-semibold">
                    {APP_PUBLIC_URL}
                  </span>{' '}
                  โดยแยกสีหัวการ์ดตามประเภทแบบฟอร์ม และแถบสีสถานะตามขั้นตอนอัตโนมัติ
                </p>
              </div>

              {/* Interactive Theme Inspector */}
              <div className="border border-slate-200 rounded-lg p-3.5 space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-800 mb-2">
                    สีประจำแต่ละเอกสาร (คลิกดูตัวอย่างการ์ด):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {FORM_CATALOG.map((f) => {
                      const cls = PREVIEW_FORM_CLASSES[f.code];
                      const active = previewForm === f.code;
                      return (
                        <button
                          key={f.code}
                          type="button"
                          onClick={() => setPreviewForm(f.code)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className={`w-2.5 h-2.5 rounded-full ${cls.dot}`} />
                          <span>{f.code}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <div className="font-semibold text-slate-800 mb-2">
                    สีประจำแต่ละสถานะและการดำเนินการ:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PREVIEW_STATUS_OPTIONS.map((st) => {
                      const active = previewEvent === st.eventType;
                      return (
                        <button
                          key={st.eventType}
                          type="button"
                          onClick={() => setPreviewEvent(st.eventType)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className={`w-2.5 h-2.5 rounded-full ${st.dotClass}`} />
                          <span>{st.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 bg-slate-50 rounded-lg p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    สถานะการเชื่อมต่อ LINE Channel Token:
                  </span>
                  <span
                    className={`font-semibold ${
                      lineConfigured ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {lineConfigured === null
                      ? 'กำลังตรวจสอบ...'
                      : lineConfigured
                      ? `พร้อมส่งเข้ากลุ่ม (${lineMode})`
                      : 'ยังไม่ได้ตั้งค่า Token บนเซิร์ฟเวอร์'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-600 pt-1">
                  <span>ปลายทาง LINE Group:</span>
                  <code className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded border border-slate-200 text-blue-900">
                    {lineGroupId}
                  </code>
                </div>
                {!lineConfigured && lineConfigured !== null && (
                  <p className="text-slate-600 leading-relaxed">
                    ตั้งค่า Environment Variable ชื่อ{' '}
                    <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">
                      LINE_CHANNEL_ACCESS_TOKEN
                    </code>{' '}
                    และ{' '}
                    <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">
                      LINE_TARGET_ID
                    </code>{' '}
                    ใน Netlify Dashboard เพื่อส่งเข้า LINE อัตโนมัติ
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
                <a
                  href={APP_PUBLIC_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-blue-900 border border-blue-200 bg-blue-50/60 rounded-lg hover:bg-blue-100 transition-colors"
                >
                  <span>เปิดลิงก์เว็บแอป</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyJson(
                      'sample',
                      JSON.stringify(sampleFlex, null, 2)
                    )
                  }
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 transition-colors"
                >
                  {copiedId === 'sample' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>คัดลอก JSON แล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>คัดลอก LINE Flex JSON</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* LINE Notification History */}
          {loading ? (
            <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-3">
              {[1, 2].map((i) => (
                <div key={i} className="h-16 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : lineItems.length === 0 ? (
            <div className="border border-slate-200 bg-white rounded-lg py-12 px-6 text-center">
              <MessageSquareShare className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
              <h3 className="text-sm font-semibold text-slate-900">
                ยังไม่มีประวัติการแจ้งเตือน LINE Flex
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                เมื่อมีการยื่นคำร้องเอกสารใหม่ อนุมัติ หรือดำเนินการต่าง ๆ ระบบจะบันทึกประวัติการแจ้งเตือนไว้ที่นี่
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {lineItems.map((item) => {
                const fCode = item.formType as FormCode | undefined;
                const docCls = fCode && PREVIEW_FORM_CLASSES[fCode];
                return (
                  <div
                    key={item.id}
                    className="border border-slate-200 bg-white rounded-lg p-4 sm:p-5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        {item.deliveryStatus === 'sent' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                        )}
                        {fCode && docCls && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${docCls.softBox}`}
                          >
                            {fCode}
                          </span>
                        )}
                        <span className="font-semibold text-slate-900">
                          {item.eventTitle}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 tabular-nums">
                        {new Date(item.sentAt).toLocaleString('th-TH', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>

                    {(item.recipientNames || item.deliveryMode || item.statusMessage) && (
                      <div className="text-xs text-slate-600 space-y-1">
                        {item.recipientNames && (
                          <div className="font-medium text-blue-900">
                            ผู้รับแจ้งเตือน: {item.recipientNames}
                            {item.deliveryMode === 'private_push'
                              ? ' (ส่งส่วนตัวเข้า LINE)'
                              : ''}
                          </div>
                        )}
                        {item.statusMessage && <div>{item.statusMessage}</div>}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {item.requestId && item.requestId !== 'test-preview' && (
                        <button
                          type="button"
                          onClick={() => onSelectRequest(item.requestId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 border border-blue-200 bg-blue-50/70 rounded-md hover:bg-blue-100 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>เปิดดูเอกสาร</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopyJson(item.id, item.flexJson)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50 transition-colors"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            <span>คัดลอก JSON แล้ว</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>คัดลอก Flex JSON</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : loading ? (
        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-slate-100 rounded animate-pulse" />
          ))}
        </div>
      ) : emailItems.length === 0 ? (
        <div className="border border-slate-200 bg-white rounded-lg py-14 px-6 text-center">
          <Mail className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-900">
            ยังไม่มีประวัติการแจ้งเตือนอีเมล
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            เมื่อเอกสารได้รับการอนุมัติขั้นสุดท้าย ระบบจะส่งอีเมลแจ้งเตือนและบันทึกประวัติไว้ที่นี่
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {emailItems.map((n) => {
            const actionUrl = n.actionUrl || buildRequestDeepLink(n.requestId);
            const cleanMailRecipients = String(n.recipientEmail || '')
              .split(',')
              .map((e) => e.trim())
              .filter((e) => e && !e.endsWith('@suminoaapico.local'))
              .join(',');
            const mailParams = new URLSearchParams();
            mailParams.set('subject', n.subject);
            mailParams.set('body', n.body);
            const mailtoHref = `mailto:${cleanMailRecipients}?${mailParams
              .toString()
              .replace(/\+/g, '%20')}`;
            const formalHtml = buildFormalEmailOutput({
              requestId: n.requestId,
              docNumber: n.docNumber || '-',
              formType: 'F-HR-011',
              requesterName: n.recipientName || 'พนักงาน',
              requesterDepartment: n.requesterDepartment || '-',
              deliveryMethod: 'pdf',
              stage:
                (n.stage as
                  | 'pending_dept_head'
                  | 'pending_hr'
                  | 'pending_manager'
                  | 'approved'
                  | 'rejected'
                  | 'notify') || 'pending_dept_head',
              recipientName: n.recipientName || '',
              recipientEmail: n.recipientEmail || '',
              createdAt: n.sentAt,
            }).htmlBody;
            const copyKey = `email_${n.id}`;

            return (
              <div
                key={n.id}
                className="border border-slate-200 bg-white rounded-lg p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-semibold text-slate-900">
                      ถึง: {n.recipientName ? `${n.recipientName} ` : ''}
                      <span className="font-mono text-blue-900">
                        {n.recipientEmail || '-'}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500 tabular-nums">
                      {new Date(n.sentAt).toLocaleString('th-TH', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectRequest(n.requestId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 rounded-md hover:bg-blue-800 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>เปิดระบบเพื่อดำเนินการ</span>
                    </button>
                    <a
                      href={actionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 border border-blue-200 bg-blue-50/70 rounded-md hover:bg-blue-100 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>ลิงก์ระบบ</span>
                    </a>
                  </div>
                </div>

                <div className="text-sm font-bold text-slate-900">
                  {n.subject}
                </div>

                <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                  {n.body}
                </pre>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>ส่งผ่านแอปอีเมล (Outlook / Mail)</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyFormalEmail(copyKey, `${n.subject}\n\n${n.body}`, formalHtml)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50 transition-colors"
                  >
                    {copiedId === copyKey ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>คัดลอกข้อความอีเมลแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>คัดลอกข้อความอีเมลทางการ</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
