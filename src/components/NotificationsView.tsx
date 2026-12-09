import React, { useEffect, useMemo, useState } from 'react';
import {
  Mail,
  Eye,
  CheckCircle2,
  MessageSquareShare,
  Send,
  Copy,
  Check,
  ExternalLink,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  listEmailNotifications,
  listLineNotifications,
  sendAndLogLineFlex,
} from '../lib/firestore-db';
import {
  APP_PUBLIC_URL,
  buildDocFlowLineFlexPayload,
  fetchLineBridgeStatus,
  formatThaiDateTimeShort,
} from '../lib/line-flex';
import type {
  EmailNotification,
  LineNotificationRecord,
} from '../types/document';

interface NotificationsViewProps {
  onSelectRequest: (requestId: string) => void;
}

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
  const [testTargetMode, setTestTargetMode] = useState<'personal' | 'default'>(
    () => (dbUser?.lineUserId ? 'personal' : 'default')
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  useEffect(() => {
    if (dbUser?.lineUserId) {
      setTestTargetMode('personal');
    }
  }, [dbUser?.lineUserId]);

  const sampleFlex = useMemo(() => {
    return buildDocFlowLineFlexPayload({
      eventType: 'submitted',
      requestId: 'test-preview',
      docNumber: 'DOC-2569-0018',
      formType: 'F-GA-007',
      formTitle: 'ใบร้องขอดำเนินการเกี่ยวข้องกับสารสนเทศ',
      requesterName: dbUser?.name || 'พนักงานตัวอย่าง',
      requesterDepartment: dbUser?.department || 'Administration (HR/GA)',
      statusLabel: 'รอหัวหน้าแผนกอนุมัติ',
      includeApprovalActions: true,
      recipientLabel: dbUser?.name || undefined,
      timestampIso: new Date().toISOString(),
    });
  }, [dbUser]);

  const handleSendTestFlex = async () => {
    if (!dbUser) return;
    setSendingTest(true);
    setTestNotice(null);
    try {
      const usePersonal =
        testTargetMode === 'personal' && Boolean(dbUser.lineUserId);
      const targetUserIds =
        usePersonal && dbUser.lineUserId ? [dbUser.lineUserId] : [];
      const recipientNames = usePersonal
        ? `${dbUser.name} (${dbUser.employeeCode || 'ส่วนตัว'})`
        : undefined;

      const log = await sendAndLogLineFlex({
        eventType: 'test',
        requestId: 'test-preview',
        docNumber: `TEST-${new Date().getHours()}${String(
          new Date().getMinutes()
        ).padStart(2, '0')}`,
        formType: 'F-GA-007',
        formTitle: 'ทดสอบส่ง LINE Flex แจ้งเตือนคำร้องเอกสาร',
        requesterUid: dbUser.uid,
        requesterName: dbUser.name,
        requesterDepartment: dbUser.department || 'ทุกแผนก',
        statusLabel: 'ทดสอบแจ้งเตือนระบบ DocFlow',
        recipientLabel: recipientNames,
        recipientNames,
        toUserIds: targetUserIds,
        sendToDefaultTargetAlso: !usePersonal,
        actorName: dbUser.name,
        timestampIso: new Date().toISOString(),
      });
      setTestNotice(log.statusMessage || 'บันทึกการทดสอบ LINE Flex สำเร็จ');
      await loadAll();
    } catch (err: any) {
      setTestNotice(err?.message || 'ไม่สามารถทดสอบส่ง LINE Flex ได้');
    } finally {
      setSendingTest(false);
    }
  };

  const handleCopyJson = async (id: string, jsonText: string) => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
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
              ส่งการ์ดแจ้งเตือน LINE Flex สวยงามทุกครั้งที่มีคำร้องใหม่หรือผลการอนุมัติ พร้อมปุ่มเปิดใช้งานระบบที่ {APP_PUBLIC_URL}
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
          {/* Interactive LINE Flex Card Preview + Send Test */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 flex justify-center">
              <div className="w-full max-w-[340px] rounded-2xl overflow-hidden border border-slate-300 shadow-md bg-white">
                <div className="bg-[#1E3A8A] px-4 py-3.5 text-white">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-blue-100">SUMINO AAPICO · DocFlow</span>
                    <span className="text-amber-300">คำร้องเข้าใหม่</span>
                  </div>
                  <div className="text-base font-bold mt-1">
                    มีการร้องขอเอกสารใหม่
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      ใบร้องขอดำเนินการเกี่ยวข้องกับสารสนเทศ
                    </div>
                    <div className="text-xs text-slate-500">
                      รหัสแบบฟอร์ม F-GA-007
                    </div>
                  </div>
                  <div className="border-t border-slate-200 pt-3 space-y-2 text-xs">
                    <div className="flex gap-2">
                      <span className="w-24 shrink-0 text-slate-500">เลขที่เอกสาร</span>
                      <span className="font-bold text-blue-900 font-mono">
                        DOC-2569-0018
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
                      <span className="w-24 shrink-0 text-slate-500">สถานะล่าสุด</span>
                      <span className="font-bold text-blue-900">
                        รอหัวหน้าแผนกอนุมัติ
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-24 shrink-0 text-slate-500">วันที่ / เวลา</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatThaiDateTimeShort()}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 px-4 py-3 border-t border-slate-100 space-y-2">
                  <div className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-[#047857] text-white text-xs font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>อนุมัติทันทีผ่าน LINE</span>
                  </div>
                  <a
                    href={APP_PUBLIC_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-bold transition-colors"
                  >
                    <span>อนุมัติ / พิจารณาบนเว็บ</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={APP_PUBLIC_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 py-1.5 px-4 rounded-lg bg-slate-200/80 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors"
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
                  ส่งออก LINE Flex Message อัตโนมัติ (LINE Messaging API)
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  ทุกครั้งที่มีพนักงานยื่นคำร้องใหม่ หรือมีการอนุมัติ/ไม่อนุมัติ ระบบจะสร้าง LINE Flex Bubble พร้อมปุ่มกดเปิดเว็บ{' '}
                  <span className="font-mono text-blue-900 font-semibold">
                    {APP_PUBLIC_URL}
                  </span>{' '}
                  และส่งผ่านปลายทางเซิร์ฟเวอร์อัตโนมัติ
                </p>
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
                      ? `พร้อมส่ง (${lineMode})`
                      : 'ยังไม่ได้ตั้งค่า Token บนเซิร์ฟเวอร์'}
                  </span>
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
                    (Group ID / User ID หรือปล่อยว่างเพื่อส่ง Broadcast) ใน Netlify Dashboard เพื่อส่งเข้ากลุ่ม LINE อัตโนมัติ
                  </p>
                )}
              </div>

              {/* Target Mode Selector for Testing */}
              <div className="border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs">
                <div className="font-semibold text-slate-800">
                  เลือกปลายทางสำหรับการทดสอบส่ง LINE Flex:
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <label
                    className={`flex-1 flex items-center gap-2 border rounded-lg px-3 py-2 cursor-pointer ${
                      testTargetMode === 'personal'
                        ? 'border-emerald-700 bg-emerald-50/60 text-emerald-900 font-semibold'
                        : 'border-slate-200 text-slate-600'
                    } ${!dbUser?.lineUserId ? 'opacity-60' : ''}`}
                  >
                    <input
                      type="radio"
                      name="lineTestTarget"
                      checked={testTargetMode === 'personal'}
                      disabled={!dbUser?.lineUserId}
                      onChange={() => setTestTargetMode('personal')}
                      className="accent-emerald-700"
                    />
                    <span>
                      ส่งส่วนตัวเข้า LINE ของฉัน
                      {dbUser?.lineUserId
                        ? ` (${dbUser.lineDisplayName || 'เชื่อมต่อแล้ว'})`
                        : ' (ยังไม่ได้ผูก LINE)'}
                    </span>
                  </label>
                  <label
                    className={`flex-1 flex items-center gap-2 border rounded-lg px-3 py-2 cursor-pointer ${
                      testTargetMode === 'default'
                        ? 'border-blue-900 bg-blue-50/50 text-blue-900 font-semibold'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="lineTestTarget"
                      checked={testTargetMode === 'default'}
                      onChange={() => setTestTargetMode('default')}
                      className="accent-blue-900"
                    />
                    <span>ส่งเข้า LINE OA Target / Broadcast</span>
                  </label>
                </div>
              </div>

              {testNotice && (
                <div className="border border-blue-200 bg-blue-50 text-blue-900 px-3.5 py-2.5 rounded-lg text-xs">
                  {testNotice}
                </div>
              )}

              <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={sendingTest}
                  onClick={handleSendTestFlex}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg disabled:opacity-60 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {sendingTest ? 'กำลังส่ง LINE Flex...' : 'ทดสอบส่ง LINE Flex ทันที'}
                  </span>
                </button>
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
                กดปุ่ม "ทดสอบส่ง LINE Flex ทันที" ด้านบน หรือยื่นคำร้องเอกสารใหม่เพื่อดูประวัติที่นี่
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {lineItems.map((item) => (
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
              ))}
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
          {emailItems.map((n) => (
            <div
              key={n.id}
              className="border border-slate-200 bg-white rounded-lg p-5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span className="font-semibold text-slate-900">
                    ถึง: {n.recipientEmail}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500 tabular-nums">
                    {new Date(n.sentAt).toLocaleString('th-TH', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectRequest(n.requestId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 border border-blue-200 bg-blue-50/70 rounded-md hover:bg-blue-100 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>เปิดดูเอกสาร</span>
                </button>
              </div>
              <div className="text-sm font-bold text-slate-900">{n.subject}</div>
              <pre className="text-xs text-slate-600 whitespace-pre-wrap font-sans leading-relaxed bg-slate-50 border border-slate-100 rounded p-3">
                {n.body}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
