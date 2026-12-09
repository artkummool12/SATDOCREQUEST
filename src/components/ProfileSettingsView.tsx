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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getAllUsers,
  listEmployees,
  updateUserProfile,
} from '../lib/firestore-db';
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
import { resolveRoleFromPosition } from '../lib/roles';
import { SignaturePad } from './SignaturePad';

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

  const [allUsers, setAllUsers] = useState<AppUser[]>([]);
  const [directory, setDirectory] = useState<EmployeeDirectoryRecord[]>([]);

  useEffect(() => {
    if (dbUser) {
      setName(dbUser.name);
      setEmployeeCode(dbUser.employeeCode);
      setPosition(dbUser.position);
      setDepartment(dbUser.department);
      setRole(dbUser.role);
      setSignatureUrl(dbUser.signatureUrl || '');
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
      // Refresh single-use state URL for next click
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

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSaveProfile}
        className="border border-slate-200 bg-white rounded-lg p-6 space-y-5"
      >
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            ข้อมูลพนักงานและลายเซ็นมาตรฐาน
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ข้อมูลนี้จะถูกกรอกอัตโนมัติลงในแบบฟอร์มเอกสารทั้ง 8 ประเภทเมื่อคุณยื่นคำร้อง
          </p>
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
                    resolveRoleFromPosition(emp.position, emp.role, deptLabel)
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
              รูปแบบบัญชีที่เข้าสู่ระบบ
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
                const autoRole = resolveRoleFromPosition(nextPos, role);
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
            label="ลายเซ็นมาตรฐานส่วนตัว (ระบบจดจำไว้ให้ทุกอุปกรณ์ ไม่ต้องอัปโหลดบ่อย)"
            onSaveProfileSignature={async () => {
              if (signatureUrl) {
                await rememberSignature(signatureUrl);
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
              เมื่อเชื่อมต่อบัญชี LINE กับรหัสพนักงานแล้ว ระบบจะส่งการ์ดแจ้งเตือนส่วนตัวตรงถึงผู้เกี่ยวข้องตามขั้นตอน หรือกดอนุมัติผ่านแชท LINE ได้ทันที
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
                2. พิมพ์รหัสพนักงาน (เช่น <span className="font-mono font-bold">SAT0009</span>) ส่งเข้าแชท LINE OA ของบริษัทโดยตรง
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

      {/* Admin User Directory */}
      {dbUser?.role === 'admin' && allUsers.length > 0 && (
        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-bold text-slate-900">
              จัดการสิทธิ์ผู้ใช้งานทั้งหมด ({allUsers.length} บัญชี)
            </h3>
          </div>
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full min-w-[640px] text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50">
                  <th className="py-2.5 px-3">ชื่อ-สกุล</th>
                  <th className="py-2.5 px-3">อีเมล</th>
                  <th className="py-2.5 px-3">แผนก</th>
                  <th className="py-2.5 px-3">บทบาท (Role)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {u.name}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">
                      {u.email}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">
                      {u.department}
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
