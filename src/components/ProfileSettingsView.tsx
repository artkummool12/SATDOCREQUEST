import React, { useEffect, useState } from 'react';
import {
  Save,
  Users,
  Shield,
  CheckCircle2,
  MessageCircle,
  Link2,
  Unlink,
  PenTool,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  Settings,
  Database,
  AlertCircle,
  Mail,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  dispatchEmailToServerEndpoint,
  fetchEmailBridgeStatus,
  getAllUsers,
  getLineSettingsFromFirestore,
  listEmployees,
  saveLineSettingsToFirestore,
  updateUserProfile,
  type EmailBridgeStatus,
} from '../lib/firestore-db';
import {
  LINE_OA_ADD_URL,
  LINE_OA_ID,
  fetchLineBridgeStatus,
  type LineBridgeStatus,
} from '../lib/line-flex';
import {
  fetchLineLoginAuthUrl,
  getDisplayCallbackUrls,
  isAllowedOAuthOrigin,
  openLineOAuthPopup,
} from '../lib/line-oauth';
import {
  ROLE_LABELS,
  type AppUser,
  type EmployeeDirectoryRecord,
  type UserRole,
} from '../types/document';
import { isSuperAdminIdentity, resolveRoleFromPosition } from '../lib/roles';
import { SignaturePad } from './SignaturePad';

const FIREBASE_CONSOLE_DATA_URL =
  'https://console.firebase.google.com/project/yielding-toolbox-tn50x/firestore/databases/ai-studio-docflowth-784042cf-3a81-42bc-a036-63d4a464cbc1/data';
const NETLIFY_WEBHOOK_URL =
  'https://sat-docummentrequest.netlify.app/api/line/webhook';

export const ProfileSettingsView: React.FC = () => {
  const {
    dbUser,
    refreshProfile,
    rememberSignature,
    linkLineToCurrentUser,
    unlinkLineFromCurrentUser,
  } = useAuth();
  const [name, setName] = useState(dbUser?.name || '');
  const [employeeCode, setEmployeeCode] = useState(dbUser?.employeeCode || '');
  const [position, setPosition] = useState(dbUser?.position || '');
  const [department, setDepartment] = useState(dbUser?.department || '');
  const [role, setRole] = useState<UserRole>(dbUser?.role || 'employee');
  const [signatureUrl, setSignatureUrl] = useState<string>(
    dbUser?.signatureUrl || ''
  );

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lineConnecting, setLineConnecting] = useState(false);
  const [lineNotice, setLineNotice] = useState<string | null>(null);
  const [lineConfigMissing, setLineConfigMissing] = useState(false);
  const [serverRedirectUri, setServerRedirectUri] = useState<string | null>(null);
  const [preloadedLineUrl, setPreloadedLineUrl] = useState<string | null>(null);
  const [copiedOaId, setCopiedOaId] = useState(false);

  const [allUsers, setAllUsers] = useState<AppUser[]>([]);
  const [directory, setDirectory] = useState<EmployeeDirectoryRecord[]>([]);

  // Admin System & LINE OA Settings
  const canManageAdminSettings = isSuperAdminIdentity(dbUser);
  const [lineStatus, setLineStatus] = useState<LineBridgeStatus | null>(null);
  const [loadingLineStatus, setLoadingLineStatus] = useState(false);
  const [defaultGroupIdInput, setDefaultGroupIdInput] = useState(
    'Ce8c68bd4b75de7ae6d7bec66bc64c541'
  );
  const [notifyGroupOnEvents, setNotifyGroupOnEvents] = useState(true);
  const [savingAdminSettings, setSavingAdminSettings] = useState(false);
  const [adminSettingsNotice, setAdminSettingsNotice] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailBridgeStatus | null>(null);
  const [loadingEmailStatus, setLoadingEmailStatus] = useState(false);
  const [testEmailTarget, setTestEmailTarget] = useState<string>(() => {
    const raw = String(dbUser?.email || '').trim();
    return raw && !raw.endsWith('@suminoaapico.local')
      ? raw
      : 'admin.it@suminoaapico.com';
  });
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedEnvKey, setCopiedEnvKey] = useState<string | null>(null);

  useEffect(() => {
    if (dbUser) {
      setName(dbUser.name);
      setEmployeeCode(dbUser.employeeCode);
      setPosition(dbUser.position);
      setDepartment(dbUser.department);
      setRole(dbUser.role);
      setSignatureUrl(dbUser.signatureUrl || '');
      if (dbUser.email && !dbUser.email.endsWith('@suminoaapico.local')) {
        setTestEmailTarget((prev) => prev || dbUser.email);
      }
    }
  }, [dbUser]);

  const loadUsers = async () => {
    try {
      const list = await getAllUsers();
      setAllUsers(list);
    } catch {
      // ignore if inaccessible
    }
  };

  const loadAdminLineDiagnostics = async () => {
    setLoadingLineStatus(true);
    setLoadingEmailStatus(true);
    try {
      const [status, savedCfg, mailStatus] = await Promise.all([
        fetchLineBridgeStatus(),
        getLineSettingsFromFirestore(),
        fetchEmailBridgeStatus(),
      ]);
      setLineStatus(status);
      setEmailStatus(mailStatus);
      setDefaultGroupIdInput(
        savedCfg.defaultGroupId ||
          status.defaultGroupId ||
          'Ce8c68bd4b75de7ae6d7bec66bc64c541'
      );
      setNotifyGroupOnEvents(savedCfg.notifyGroupOnEvents);
    } catch {
      // ignore diagnostics error
    } finally {
      setLoadingLineStatus(false);
      setLoadingEmailStatus(false);
    }
  };

  useEffect(() => {
    loadUsers();
    listEmployees()
      .then((list) => setDirectory(list))
      .catch(() => {});
    fetchLineLoginAuthUrl()
      .then((res) => {
        if (res.redirectUri) setServerRedirectUri(res.redirectUri);
        if (res.configured && res.url) {
          setPreloadedLineUrl(res.url);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (canManageAdminSettings) {
      void loadAdminLineDiagnostics();
    }
  }, [canManageAdminSettings]);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (!isAllowedOAuthOrigin(event.origin)) return;
      if (event.data?.type === 'LINE_OAUTH_SUCCESS' && event.data?.lineProfile) {
        setLineConnecting(true);
        setError(null);
        setLineNotice(null);
        try {
          await linkLineToCurrentUser(event.data.lineProfile);
          setLineNotice(
            `เชื่อมต่อ LINE "${event.data.lineProfile.displayName}" กับบัญชีพนักงานสำเร็จแล้ว`
          );
          await loadUsers();
        } catch (err: any) {
          setError(err?.message || 'ไม่สามารถเชื่อมบัญชี LINE ได้');
        } finally {
          setLineConnecting(false);
        }
      } else if (event.data?.type === 'LINE_OAUTH_ERROR') {
        setLineConnecting(false);
        setError(event.data?.message || 'เข้าสู่ระบบ LINE ไม่สำเร็จ');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [linkLineToCurrentUser]);

  const handleCopyOaId = async () => {
    try {
      await navigator.clipboard.writeText(LINE_OA_ID);
      setCopiedOaId(true);
      window.setTimeout(() => setCopiedOaId(false), 2000);
    } catch {
      // fallback ignore
    }
  };

  const handleCopyEnvText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedEnvKey(key);
      window.setTimeout(() => setCopiedEnvKey(null), 2000);
    } catch {
      // fallback ignore
    }
  };

  const handleConnectLine = async () => {
    setError(null);
    setLineNotice(null);
    setLineConfigMissing(false);
    setLineConnecting(true);
    try {
      const urlToOpen = preloadedLineUrl
        ? preloadedLineUrl
        : await (async () => {
            const res = await fetchLineLoginAuthUrl();
            if (res.redirectUri) setServerRedirectUri(res.redirectUri);
            if (!res.configured || !res.url) {
              setLineConfigMissing(true);
              throw new Error(
                res.message ||
                  'ยังไม่ได้ตั้งค่า LINE_LOGIN_CHANNEL_ID และ LINE_LOGIN_CHANNEL_SECRET บนเซิร์ฟเวอร์'
              );
            }
            setPreloadedLineUrl(res.url);
            return res.url;
          })();
      const popup = openLineOAuthPopup(urlToOpen);
      if (!popup) {
        throw new Error('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปสำหรับเว็บนี้');
      }
      const closeWatcher = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(closeWatcher);
          setLineConnecting(false);
        }
      }, 500);
      fetchLineLoginAuthUrl()
        .then((nextRes) => {
          if (nextRes.configured && nextRes.url) setPreloadedLineUrl(nextRes.url);
        })
        .catch(() => {});
    } catch (err: any) {
      setError(err?.message || 'ไม่สามารถเปิดหน้าต่างเข้าสู่ระบบ LINE ได้');
      setLineConnecting(false);
    }
  };

  const handleUnlinkLine = async () => {
    setLineConnecting(true);
    setError(null);
    setLineNotice(null);
    try {
      await unlinkLineFromCurrentUser();
      setLineNotice('ยกเลิกการเชื่อมต่อ LINE ส่วนตัวเรียบร้อยแล้ว');
    } catch (err: any) {
      setError(err?.message || 'ไม่สามารถยกเลิกการเชื่อมต่อ LINE ได้');
    } finally {
      setLineConnecting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dbUser) return;
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      await updateUserProfile(dbUser.uid, {
        name,
        employeeCode,
        position,
        department,
        signatureUrl,
        role,
      });
      await refreshProfile();
      await loadUsers();
      setSavedNotice('บันทึกข้อมูลส่วนตัวและลายเซ็นลง Firebase เรียบร้อยแล้ว');
    } catch (err: any) {
      setError(err.message || 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeUserRole = async (targetUid: string, nextRole: UserRole) => {
    try {
      await updateUserProfile(targetUid, { role: nextRole });
      await loadUsers();
      if (targetUid === dbUser?.uid) {
        await refreshProfile();
      }
    } catch (err: any) {
      setError(err.message || 'ไม่สามารถเปลี่ยนสิทธิ์ผู้ใช้ได้');
    }
  };

  const handleSaveAdminLineSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdminSettings(true);
    setAdminSettingsNotice(null);
    setError(null);
    try {
      await saveLineSettingsToFirestore({
        defaultGroupId: defaultGroupIdInput.trim(),
        notifyGroupOnEvents,
      });
      setAdminSettingsNotice(
        'บันทึกการตั้งค่ากลุ่ม LINE และสถานะการแจ้งเตือนลง Firebase เรียบร้อยแล้ว'
      );
      await loadAdminLineDiagnostics();
    } catch (err: any) {
      setError(err?.message || 'ไม่สามารถบันทึกการตั้งค่า LINE ได้');
    } finally {
      setSavingAdminSettings(false);
    }
  };

  const handleTestAdminEmailSend = async () => {
    const target = testEmailTarget.trim();
    if (!target || !target.includes('@')) {
      setTestEmailResult({
        ok: false,
        message: 'กรุณากรอกอีเมลปลายทางสำหรับทดสอบให้ถูกต้อง',
      });
      return;
    }
    setSendingTestEmail(true);
    setTestEmailResult(null);
    try {
      const res = await dispatchEmailToServerEndpoint({
        to: [target],
        subject: '[ทดสอบระบบอีเมล] SUMINO AAPICO DocFlow TH Email Diagnostics',
        text: `นี่คืออีเมลทดสอบจากระบบ SUMINO AAPICO DocFlow TH\nผู้ทดสอบ: ${dbUser?.name || 'Admin'} (${dbUser?.employeeCode || 'SAT0417'})\nเวลา: ${new Date().toLocaleString('th-TH')}\n\nThis is a test email verifying automatic corporate email dispatch.`,
        html: `<div style="font-family:Arial,sans-serif;padding:20px;background:#f8fafc;"><div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;"><div style="background:#0f172a;color:#ffffff;padding:16px 20px;font-weight:700;">SUMINO AAPICO · ทดสอบระบบส่งอีเมลสำเร็จ</div><div style="padding:18px 20px;font-size:14px;color:#1e293b;line-height:1.6;">เซิร์ฟเวอร์อีเมลสามารถเชื่อมต่อและจัดส่งการ์ด Flex อัตโนมัติได้เรียบร้อยแล้ว<br/><strong>ผู้ทดสอบ:</strong> ${dbUser?.name || 'Admin'} (${dbUser?.employeeCode || 'SAT0417'})</div></div></div>`,
      });
      setTestEmailResult({
        ok: res.sent,
        message: res.sent
          ? `ส่งอีเมลทดสอบสำเร็จไปยัง ${res.acceptedEmails.join(', ') || target}`
          : res.message || 'ส่งอีเมลทดสอบไม่สำเร็จ',
      });
    } catch (err: any) {
      setTestEmailResult({
        ok: false,
        message: err?.message || 'เกิดข้อผิดพลาดในการทดสอบส่งอีเมล',
      });
    } finally {
      setSendingTestEmail(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSaveProfile}
        className="border border-slate-200 bg-white rounded-lg p-6 space-y-5"
      >
        <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              ข้อมูลพนักงานและลายเซ็นมาตรฐาน
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ข้อมูลนี้จะถูกกรอกอัตโนมัติลงในแบบฟอร์มเอกสารทั้ง 8 ประเภทเมื่อคุณยื่นคำร้อง
            </p>
          </div>
          {canManageAdminSettings && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-900 bg-blue-50 border border-blue-200 px-3 py-1 rounded-md">
              <Shield className="w-3.5 h-3.5" />
              <span>สิทธิ์ผู้ดูแลระบบสูงสุด (Admin: {employeeCode || dbUser?.employeeCode})</span>
            </span>
          )}
        </div>

        {directory.length > 0 && (
          <div className="border border-slate-200 bg-slate-50/70 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-700">
              เชื่อมโยงบัญชีเข้ากับรหัสพนักงานในฐานข้อมูล:
            </span>
            <select
              value={employeeCode}
              onChange={(e) => {
                const emp = directory.find((x) => x.empNo === e.target.value);
                if (emp) {
                  const deptLabel = emp.division
                    ? `${emp.department} (${emp.division})`
                    : emp.department;
                  setEmployeeCode(emp.empNo);
                  setName(emp.nameTh);
                  setPosition(emp.position);
                  setDepartment(deptLabel);
                  setRole(
                    resolveRoleFromPosition(emp.position, emp.role, deptLabel, {
                      employeeCode: emp.empNo,
                      empNo: emp.empNo,
                      email: emp.email,
                    })
                  );
                } else {
                  setEmployeeCode(e.target.value);
                }
              }}
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-800 sm:min-w-[300px]"
            >
              <option value="">-- เลือกรหัสพนักงาน (เช่น SAT0011) --</option>
              {directory.map((emp) => (
                <option key={emp.empNo} value={emp.empNo}>
                  {emp.empNo} - {emp.nameTh} ({emp.position})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ชื่อ - นามสกุล (ภาษาไทย / อังกฤษ)
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              อีเมล / รูปแบบบัญชีที่เข้าสู่ระบบ
            </label>
            <input
              type="text"
              value={
                dbUser?.email?.endsWith('.local')
                  ? `เข้าสู่ระบบด้วยรหัสพนักงาน (${dbUser.employeeCode})`
                  : dbUser?.email || ''
              }
              disabled
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50 text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              รหัสพนักงาน
            </label>
            <input
              type="text"
              value={employeeCode}
              onChange={(e) => setEmployeeCode(e.target.value)}
              placeholder="เช่น SAT0011"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ตำแหน่งงาน (Administrator → Admin / Assistant Manager → หัวหน้าแผนก)
            </label>
            <input
              type="text"
              value={position}
              onChange={(e) => {
                const nextPos = e.target.value;
                setPosition(nextPos);
                const autoRole = resolveRoleFromPosition(nextPos, role, department, {
                  uid: dbUser?.uid,
                  employeeCode,
                  email: dbUser?.email,
                });
                if (autoRole === 'admin' || autoRole === 'dept_head') {
                  setRole(autoRole);
                }
              }}
              placeholder="เช่น Administrator หรือ Assistant Manager"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              แผนก / ฝ่าย
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="เช่น ฝ่ายทรัพยากรบุคคลและธุรการ"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-800"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              บทบาทผู้ใช้งานในระบบ (สามารถสลับเพื่อทดสอบขั้นตอนอนุมัติได้)
            </label>
            <div className="relative">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-800"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <PenTool className="w-3.5 h-3.5 text-blue-900" />
              <span>สถานะลายเซ็นใน Firestore:</span>
            </span>
            <span
              className={`font-semibold ${
                dbUser?.signatureUrl ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {dbUser?.signatureUrl
                ? 'จดจำลายเซ็นใน Firestore แล้ว (พร้อมใช้งานอัตโนมัติ)'
                : 'ยังไม่มีลายเซ็นที่บันทึกไว้'}
            </span>
          </div>
          <SignaturePad
            value={signatureUrl}
            onChange={setSignatureUrl}
            savedSignature={dbUser?.signatureUrl}
            label="ลายเซ็นมาตรฐานส่วนตัว (อัปโหลดครั้งเดียว ระบบจดจำและใส่ให้อัตโนมัติทุกคำร้อง)"
            rememberInProfile={true}
            onSaveProfileSignature={async (sigOverride?: string) => {
              const target = sigOverride ?? signatureUrl;
              if (target) {
                await rememberSignature(target);
                setSavedNotice('บันทึกลายเซ็นประจำตัวลง Firestore เรียบร้อยแล้ว');
              }
            }}
          />
        </div>

        {error && (
          <div className="border border-red-200 bg-red-50 text-red-800 px-4 py-2.5 rounded-lg text-xs">
            {error}
          </div>
        )}
        {savedNotice && (
          <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 px-4 py-2.5 rounded-lg text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedNotice}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนแปลง'}</span>
          </button>
        </div>
      </form>

      {/* Personal LINE Connection Card */}
      <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-[#06C755]" />
              <span>การเชื่อมต่อ LINE ส่วนตัว (สำหรับแจ้งเตือนตรงตาม Flow & อนุมัติผ่าน LINE)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              กรุณาแอดเพื่อน LINE OA <span className="font-mono font-bold text-emerald-800">{LINE_OA_ID}</span> เพื่อรับแจ้งเตือนสถานะและติดตามเอกสารที่ขอดำเนินการ
            </p>
          </div>
          <span
            className={`text-xs font-semibold ${
              dbUser?.lineUserId ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            {dbUser?.lineUserId ? 'เชื่อมต่อ LINE แล้ว' : 'ยังไม่ได้เชื่อมต่อ'}
          </span>
        </div>

        {/* Highlighted Add Friend @529vhijd Banner */}
        <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 text-xs">
            <div className="font-bold text-emerald-950">
              แอดไลน์ทางการระบบอนุมัติเอกสาร ({LINE_OA_ID}) เพื่อติดตามเอกสารที่ขอดำเนินการ
            </div>
            <div className="text-emerald-800">
              หลังแอดไลน์แล้ว ให้พิมพ์รหัสพนักงานของคุณ (เช่น{' '}
              <span className="font-mono font-bold">
                {employeeCode || 'SAT0417'}
              </span>
              ) ส่งในแชทหรือกดปุ่มเชื่อมต่อด้านล่าง
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyOaId}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 transition-colors"
            >
              {copiedOaId ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedOaId ? 'คัดลอกแล้ว' : LINE_OA_ID}</span>
            </button>
            <a
              href={LINE_OA_ADD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg transition-colors"
            >
              <span>แอดไลน์ {LINE_OA_ID}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {dbUser?.lineUserId ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-emerald-200 bg-emerald-50/50 rounded-lg p-4">
            <div className="flex items-center gap-3">
              {dbUser.linePictureUrl ? (
                <img
                  src={dbUser.linePictureUrl}
                  alt={dbUser.lineDisplayName || 'LINE'}
                  className="w-11 h-11 rounded-full object-cover border border-emerald-300 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-[#06C755] text-white flex items-center justify-center font-bold shrink-0">
                  LINE
                </div>
              )}
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {dbUser.lineDisplayName || 'บัญชี LINE ที่เชื่อมต่อ'}
                </div>
                <div className="text-xs text-slate-600 font-mono">
                  LINE ID: {dbUser.lineUserId}
                </div>
                {dbUser.employeeCode && (
                  <div className="text-[11px] text-emerald-800 font-medium mt-0.5">
                    ผูกกับรหัสพนักงาน {dbUser.employeeCode} เรียบร้อย
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={lineConnecting}
                onClick={handleConnectLine}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>เปลี่ยนบัญชี LINE</span>
              </button>
              <button
                type="button"
                disabled={lineConnecting}
                onClick={handleUnlinkLine}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>ยกเลิกเชื่อมต่อ</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-200 bg-slate-50/70 rounded-lg p-4">
            <div className="text-xs text-slate-600 space-y-1">
              <div className="font-semibold text-slate-900">
                วิธีผูก LINE ส่วนตัวกับรหัสพนักงาน ({employeeCode || 'กรุณาระบุรหัสพนักงานด้านบนก่อน'})
              </div>
              <div>
                1. กดปุ่ม &ldquo;เชื่อมต่อ LINE ส่วนตัว&rdquo; เพื่อยืนยันบัญชี LINE Login หรือ
              </div>
              <div>
                2. แอดไลน์ <span className="font-mono font-bold">{LINE_OA_ID}</span> แล้วพิมพ์รหัสพนักงาน (เช่น <span className="font-mono font-bold">SAT0009</span>) ส่งเข้าแชทโดยตรง
              </div>
            </div>
            <button
              type="button"
              disabled={lineConnecting}
              onClick={handleConnectLine}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{lineConnecting ? 'กำลังเชื่อมต่อ...' : 'เชื่อมต่อ LINE ส่วนตัว'}</span>
            </button>
          </div>
        )}

        {lineNotice && (
          <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 px-3.5 py-2.5 rounded-lg text-xs">
            {lineNotice}
          </div>
        )}

        {lineConfigMissing && (
          <div className="border border-amber-200 bg-amber-50 rounded-lg p-3.5 text-xs text-amber-900 space-y-1.5">
            <div className="font-bold">
              ต้องตั้งค่า Environment Variables บนโฮสต์ที่ใช้งานอยู่ (เช่น Netlify → Environment variables แล้ว Deploy ใหม่):
            </div>
            <div className="font-mono text-[11px]">
              LINE_LOGIN_CHANNEL_ID, LINE_LOGIN_CHANNEL_SECRET
            </div>
            <div className="font-bold pt-1">
              Callback URLs สำหรับตั้งค่าใน LINE Developers Console:
            </div>
            {getDisplayCallbackUrls(serverRedirectUri).map((cbUrl) => (
              <div key={cbUrl} className="font-mono text-[11px] break-all">
                • {cbUrl}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Admin System & LINE Group Settings (Only for Admin / SAT0417) */}
      {canManageAdminSettings && (
        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Settings className="w-4 h-4 text-blue-900" />
                <span>ตั้งค่าระบบและกลุ่ม LINE OA (สำหรับผู้ดูแลระบบ / Admin)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ตรวจสอบสถานะบอท {LINE_OA_ID}, โควต้าการส่งข้อความ, Group ID เป้าหมาย และเชื่อมต่อฐานข้อมูล Firebase
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loadingLineStatus}
                onClick={loadAdminLineDiagnostics}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingLineStatus ? 'animate-spin' : ''}`}
                />
                <span>รีเฟรชสถานะ LINE API</span>
              </button>
              <a
                href={FIREBASE_CONSOLE_DATA_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
              >
                <Database className="w-3.5 h-3.5" />
                <span>เปิดฐานข้อมูล Firebase</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">
                สถานะบอท LINE OA
              </div>
              <div className="text-sm font-bold text-slate-900">
                {lineStatus?.botInfo?.displayName || 'ระบบอนุมัติเอกสาร'} ({LINE_OA_ID})
              </div>
              <div className="text-[11px] text-slate-600 font-mono break-all">
                User ID: {lineStatus?.botInfo?.userId || 'U3d475f418c01f5a55fa6b573769e5400'}
              </div>
              <div
                className={`text-xs font-semibold pt-1 ${
                  lineStatus?.configured ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {lineStatus?.configured
                  ? 'เชื่อมต่อ Messaging API พร้อมส่ง Flex แล้ว'
                  : 'ยังไม่ได้อ่านค่าสถานะจาก API หรือ Token ยังไม่พร้อม'}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">
                โควต้าข้อความเดือนนี้
              </div>
              <div className="text-sm font-bold text-slate-900">
                {typeof lineStatus?.quota?.totalUsage === 'number'
                  ? `ใช้แล้ว ${lineStatus.quota.totalUsage.toLocaleString('th-TH')} ข้อความ`
                  : 'กำลังตรวจสอบโควต้า...'}
              </div>
              <div className="text-xs text-slate-600">
                {typeof lineStatus?.quota?.value === 'number'
                  ? `ขีดจำกัดแพ็กเกจ: ${lineStatus.quota.value.toLocaleString('th-TH')} ข้อความ/เดือน`
                  : 'ประเภทบัญชี: LINE Messaging API'}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">
                Webhook URL สำหรับ LINE Developers
              </div>
              <div className="text-[11px] font-mono text-slate-800 break-all">
                {NETLIFY_WEBHOOK_URL}
              </div>
              <div className="text-[11px] text-slate-500 pt-1">
                ตั้งค่า Webhook นี้ใน LINE Developers Console เพื่อรับ Group ID อัตโนมัติเมื่อเชิญบอทเข้ากลุ่ม
              </div>
            </div>
          </div>

          {lineStatus?.groupChecks && lineStatus.groupChecks.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800">
                ผลการตรวจสอบสิทธิ์บอทในกลุ่ม LINE ปลายทาง:
              </div>
              <div className="space-y-2">
                {lineStatus.groupChecks.map((gc) => (
                  <div
                    key={gc.groupId}
                    className={`border rounded-lg p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      gc.ok
                        ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                        : 'border-amber-200 bg-amber-50/70 text-amber-900'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="font-mono font-bold break-all">
                        Group ID: {gc.groupId}
                      </div>
                      <div>
                        {gc.ok
                          ? `บอทอยู่ในกลุ่ม "${gc.groupName || 'กลุ่มไลน์องค์กร'}" พร้อมรับการแจ้งเตือน Flex`
                          : `HTTP ${gc.status}: ${gc.error || 'บอทยังไม่ได้อยู่ในกลุ่ม หรือยังไม่ได้เปิด Allow bot to join group chats'}`}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 font-bold shrink-0">
                      {gc.ok ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>เชื่อมต่อกลุ่มแล้ว</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-4 h-4 text-amber-600" />
                          <span>รอเชิญบอทเข้ากลุ่ม</span>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={handleSaveAdminLineSettings}
            className="border-t border-slate-100 pt-4 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  LINE Group ID หลักสำหรับส่งแจ้งเตือนเอกสารองค์กร
                </label>
                <input
                  type="text"
                  value={defaultGroupIdInput}
                  onChange={(e) => setDefaultGroupIdInput(e.target.value)}
                  placeholder="เช่น Ce8c68bd4b75de7ae6d7bec66bc64c541"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:border-blue-800"
                />
              </div>
              <label className="flex items-center gap-2.5 border border-slate-200 rounded-lg px-3.5 py-2.5 cursor-pointer bg-slate-50/50">
                <input
                  type="checkbox"
                  checked={notifyGroupOnEvents}
                  onChange={(e) => setNotifyGroupOnEvents(e.target.checked)}
                  className="accent-blue-900"
                />
                <span className="text-xs font-semibold text-slate-800">
                  เปิดการส่ง LINE Flex แจ้งเตือนเข้ากลุ่มทุกขั้นตอนเอกสาร
                </span>
              </label>
            </div>

            {adminSettingsNotice && (
              <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 px-3.5 py-2.5 rounded-lg text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{adminSettingsNotice}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingAdminSettings}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingAdminSettings
                    ? 'กำลังบันทึก...'
                    : 'บันทึกการตั้งค่าระบบ LINE'}
                </span>
              </button>
            </div>
          </form>

          {/* Email Server Diagnostics & Test Send (Super Admin SAT0417) */}
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-900" />
                  <span>ตรวจสอบระบบส่งอีเมลอัตโนมัติ (Corporate Email Server)</span>
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  ตรวจสอบสถานะ SMTP / Resend ของเซิร์ฟเวอร์และทดลองส่งอีเมลจริงได้ทันที
                </p>
              </div>
              <button
                type="button"
                disabled={loadingEmailStatus}
                onClick={loadAdminLineDiagnostics}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingEmailStatus ? 'animate-spin' : ''}`}
                />
                <span>รีเฟรชสถานะอีเมล</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 space-y-1">
                <div className="text-[11px] font-semibold text-slate-500 uppercase">
                  ผู้ให้บริการส่งเมลเซิร์ฟเวอร์
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {emailStatus?.provider === 'resend'
                    ? 'Resend Email API'
                    : emailStatus?.provider === 'smtp'
                    ? `SMTP (${emailStatus.smtpHost || 'smtp.gmail.com'}:${emailStatus.smtpPort || 587})`
                    : 'ยังไม่ได้ตั้งค่า (โหมด Outlook/Mailto)'}
                </div>
                <div
                  className={`text-xs font-semibold ${
                    emailStatus?.configured
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {emailStatus?.configured
                    ? 'ตรวจพบตัวแปรส่งอีเมลบนเซิร์ฟเวอร์แล้ว'
                    : 'รอตั้งค่า SMTP_HOST / RESEND_API_KEY'}
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 space-y-1">
                <div className="text-[11px] font-semibold text-slate-500 uppercase">
                  อีเมลผู้ส่ง (From Address)
                </div>
                <div className="text-xs font-mono font-bold text-slate-900 break-all">
                  {emailStatus?.fromAddress || '-'}
                </div>
                <div className="text-[11px] text-slate-500">
                  หากใช้ Gmail SMTP ต้องใช้ App Password 16 หลักในตัวแปรลับ SMTP_PASS
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 space-y-2">
                <div className="text-[11px] font-semibold text-slate-500 uppercase">
                  ทดสอบส่งอีเมลจริง
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={testEmailTarget}
                    onChange={(e) => setTestEmailTarget(e.target.value)}
                    placeholder="admin.it@suminoaapico.com"
                    className="flex-1 min-w-0 border border-slate-200 bg-white rounded-md px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-blue-800"
                  />
                  <button
                    type="button"
                    disabled={sendingTestEmail}
                    onClick={handleTestAdminEmailSend}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 rounded-md hover:bg-blue-800 disabled:opacity-60 shrink-0"
                  >
                    <Send className="w-3 h-3" />
                    <span>{sendingTestEmail ? 'กำลังส่ง...' : 'ทดสอบส่ง'}</span>
                  </button>
                </div>
              </div>
            </div>

            {testEmailResult && (
              <div
                className={`border rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                  testEmailResult.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                {testEmailResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                )}
                <div className="space-y-1">
                  <div className="font-bold">
                    {testEmailResult.ok
                      ? 'ผลการทดสอบ: ส่งอีเมลสำเร็จ'
                      : 'ผลการทดสอบ: เซิร์ฟเวอร์ปฏิเสธการส่งอีเมล'}
                  </div>
                  <div>{testEmailResult.message}</div>
                </div>
              </div>
            )}

            {(!emailStatus?.configured || (testEmailResult && !testEmailResult.ok)) && (
              <div className="border border-amber-200 bg-amber-50/70 rounded-lg p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-amber-950">
                    ขั้นตอนตั้งค่าให้เว็บ Netlify (sat-docummentrequest.netlify.app) ส่งอีเมลอัตโนมัติได้ทันที
                  </div>
                  <a
                    href="https://myaccount.google.com/apppasswords"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-white border border-blue-200 rounded-md hover:bg-blue-50"
                  >
                    <span>สร้าง Google App Password 16 หลัก</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <ol className="list-decimal pl-4 space-y-1 text-amber-900 leading-relaxed">
                  <li>
                    เปิด{' '}
                    <span className="font-semibold">
                      Netlify Dashboard → เลือกไซต์ → Site configuration → Environment variables → Add a variable
                    </span>
                  </li>
                  <li>เพิ่มตัวแปรด้านล่างนี้ให้ครบ (หรือเลือกใส่แค่ <span className="font-mono font-bold">SMTP_USER</span> + <span className="font-mono font-bold">SMTP_PASS</span> ก็ได้ ระบบตรวจจับ Gmail ให้เอง):</li>
                </ol>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { key: 'SMTP_HOST', value: 'smtp.gmail.com' },
                    { key: 'SMTP_PORT', value: '587' },
                    { key: 'SMTP_USER', value: 'info.suminoaapico@gmail.com' },
                    { key: 'SMTP_FROM', value: 'SUMINO AAPICO DocFlow <info.suminoaapico@gmail.com>' },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded px-2.5 py-1.5"
                    >
                      <div className="min-w-0 font-mono text-[11px] truncate">
                        <span className="font-bold text-slate-900">{item.key}</span>
                        <span className="text-slate-400"> = </span>
                        <span className="text-blue-900">{item.value}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyEnvText(item.key, item.value)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded shrink-0"
                      >
                        {copiedEnvKey === item.key ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedEnvKey === item.key ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                      </button>
                    </div>
                  ))}
                  <div className="sm:col-span-2 flex items-center justify-between gap-2 bg-white border border-amber-300 rounded px-2.5 py-1.5">
                    <div className="font-mono text-[11px]">
                      <span className="font-bold text-slate-900">SMTP_PASS</span>
                      <span className="text-slate-400"> = </span>
                      <span className="text-amber-800">
                        รหัสผ่าน App Password 16 หลักของบัญชี Gmail (เช่น abcd efgh ijkl mnop)
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-amber-900 font-medium">
                  3. หลังบันทึกตัวแปรใน Netlify แล้ว กด <span className="font-bold">Deploys → Trigger deploy → Clear cache and deploy site</span> 1 ครั้ง แล้วกลับมาทดสอบส่งอีเมลด้านบนครับ
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin User Directory */}
      {canManageAdminSettings && allUsers.length > 0 && (
        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-bold text-slate-900">
              จัดการสิทธิ์ผู้ใช้งานทั้งหมด ({allUsers.length} บัญชี)
            </h3>
          </div>
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full min-w-[860px] text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50">
                  <th className="py-2.5 px-3">รหัส</th>
                  <th className="py-2.5 px-3">ชื่อ-สกุล / ตำแหน่ง</th>
                  <th className="py-2.5 px-3">อีเมล</th>
                  <th className="py-2.5 px-3">แผนก</th>
                  <th className="py-2.5 px-3">LINE ส่วนตัว (LINE ID)</th>
                  <th className="py-2.5 px-3">บทบาท (Role)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-700">
                      {u.employeeCode || '-'}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{u.name}</div>
                      {u.position && (
                        <div className="text-[11px] text-slate-500">{u.position}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">
                      {u.email}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">
                      {u.department}
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      {u.lineUserId ? (
                        <div className="space-y-0.5">
                          <div className="font-medium text-emerald-800 flex items-center gap-1">
                            <MessageCircle className="w-3.5 h-3.5 text-[#06C755] shrink-0" />
                            <span>{u.lineDisplayName || 'เชื่อมต่อแล้ว'}</span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {u.lineUserId}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">ยังไม่ผูก LINE</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="inline-flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-slate-400" />
                        <select
                          value={u.role}
                          onChange={(e) =>
                            handleChangeUserRole(
                              u.uid,
                              e.target.value as UserRole
                            )
                          }
                          className="border border-slate-200 rounded px-2 py-1 text-xs bg-white"
                        >
                          {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
