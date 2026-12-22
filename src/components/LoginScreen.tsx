import React, { useEffect, useState } from 'react';
import {
  FileText,
  ShieldCheck,
  PenTool,
  CheckCircle2,
  LogIn,
  IdCard,
  Building2,
  UserCheck,
  Briefcase,
  MessageCircle,
  KeyRound,
  Eye,
  EyeOff,
  X,
  Copy,
  Check,
  ExternalLink,
  Mail,
} from 'lucide-react';
import { FORM_CATALOG, ROLE_LABELS, type UserRole } from '../types/document';
import {
  findByLineUserId,
  findEmployeeByCode,
  findEmployeesByEmail,
  type LineProfilePayload,
} from '../lib/firestore-db';
import {
  fetchLineLoginAuthUrl,
  getDisplayCallbackUrls,
  isAllowedOAuthOrigin,
  openLineOAuthPopup,
} from '../lib/line-oauth';
import { LINE_OA_ADD_URL, LINE_OA_ID } from '../lib/line-flex';
import { resolveRoleFromPosition } from '../lib/roles';

interface LookupEmployee {
  empNo: string;
  nameTh: string;
  department: string;
  division: string;
  position: string;
  email?: string | null;
  role: UserRole;
}

interface LoginScreenProps {
  onLoginEmployeeCode: (employeeCode: string) => Promise<void>;
  onLoginCorporateEmail: (
    email: string,
    preferredEmpNo?: string
  ) => Promise<void>;
  onLoginWithLine: (
    employeeCodePassword: string,
    lineProfile: LineProfilePayload
  ) => Promise<void>;
  onLoginGoogle: () => Promise<void>;
  onLoginMicrosoft: () => Promise<void>;
  error: string | null;
  lang: 'th' | 'jp' | 'en';
  setLang: (lang: 'th' | 'jp' | 'en') => void;
}

function toLookupEmployee(emp: {
  empNo: string;
  nameTh: string;
  department: string;
  division: string;
  position: string;
  role: string;
  email?: string | null;
}): LookupEmployee {
  const deptLabel = emp.division
    ? `${emp.department} (${emp.division})`
    : emp.department;
  return {
    empNo: emp.empNo,
    nameTh: emp.nameTh,
    department: emp.department,
    division: emp.division,
    position: emp.position,
    email: emp.email ?? null,
    role: resolveRoleFromPosition(emp.position, emp.role, deptLabel, {
      empNo: emp.empNo,
      email: emp.email,
    }),
  };
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginEmployeeCode,
  onLoginCorporateEmail,
  onLoginWithLine,
  onLoginGoogle,
  onLoginMicrosoft,
  error,
  lang,
  setLang,
}) => {
  const [loginInput, setLoginInput] = useState('');
  const [lookupMatches, setLookupMatches] = useState<LookupEmployee[]>([]);
  const [selectedEmpNo, setSelectedEmpNo] = useState<string>('');
  const [lookupChecked, setLookupChecked] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [preloadedLineUrl, setPreloadedLineUrl] = useState<string | null>(null);
  const [lineStepLoading, setLineStepLoading] = useState(false);
  const [lineProfile, setLineProfile] = useState<LineProfilePayload | null>(null);
  const [lineLinkedEmployee, setLineLinkedEmployee] =
    useState<LookupEmployee | null>(null);
  const [linePasswordCode, setLinePasswordCode] = useState('');
  const [showLinePassword, setShowLinePassword] = useState(false);
  const [lineError, setLineError] = useState<string | null>(null);
  const [lineConfigMissing, setLineConfigMissing] = useState(false);
  const [serverRedirectUri, setServerRedirectUri] = useState<string | null>(null);
  const [copiedOaId, setCopiedOaId] = useState(false);

  const handleCopyOaId = async () => {
    try {
      await navigator.clipboard.writeText(LINE_OA_ID);
      setCopiedOaId(true);
      window.setTimeout(() => setCopiedOaId(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    const trimmed = loginInput.trim();
    if (!trimmed) {
      setLookupMatches([]);
      setSelectedEmpNo('');
      setLookupChecked(false);
      return;
    }

    let cancelled = false;
    setLookingUp(true);
    const timer = window.setTimeout(async () => {
      try {
        if (trimmed.includes('@')) {
          const list = await findEmployeesByEmail(trimmed);
          if (!cancelled) {
            const mapped = list.map(toLookupEmployee);
            setLookupMatches(mapped);
            setSelectedEmpNo((prev) =>
              mapped.some((m) => m.empNo === prev)
                ? prev
                : mapped[0]?.empNo || ''
            );
            setLookupChecked(true);
          }
        } else {
          const emp = await findEmployeeByCode(trimmed.toUpperCase());
          if (!cancelled) {
            const mapped = emp ? [toLookupEmployee(emp)] : [];
            setLookupMatches(mapped);
            setSelectedEmpNo(mapped[0]?.empNo || '');
            setLookupChecked(true);
          }
        }
      } catch {
        if (!cancelled) {
          setLookupMatches([]);
          setSelectedEmpNo('');
          setLookupChecked(false);
        }
      } finally {
        if (!cancelled) setLookingUp(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loginInput]);

  useEffect(() => {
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
        const profile = event.data.lineProfile as LineProfilePayload;
        setLineProfile(profile);
        setLineError(null);
        setLinePasswordCode('');
        setLineStepLoading(true);
        try {
          const found = await findByLineUserId(profile.lineUserId);
          if (found.employee) {
            setLineLinkedEmployee(toLookupEmployee(found.employee));
          } else {
            setLineLinkedEmployee(null);
          }
        } catch {
          setLineLinkedEmployee(null);
        } finally {
          setLineStepLoading(false);
        }
      } else if (event.data?.type === 'LINE_OAUTH_ERROR') {
        setLineStepLoading(false);
        setLineError(event.data?.message || 'เข้าสู่ระบบด้วย LINE ไม่สำเร็จ');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleStartLineLogin = async () => {
    setLineError(null);
    setLineConfigMissing(false);
    setLineStepLoading(true);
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
                  'ยังไม่ได้ตั้งค่า LINE_LOGIN_CHANNEL_ID และ LINE_LOGIN_CHANNEL_SECRET'
              );
            }
            setPreloadedLineUrl(res.url);
            return res.url;
          })();
      const popup = openLineOAuthPopup(urlToOpen);
      if (!popup) {
        throw new Error('เบราว์เซอร์บล็อกป๊อปอัป กรุณาอนุญาตป๊อปอัปเพื่อเข้าสู่ระบบด้วย LINE');
      }
      const closeWatcher = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(closeWatcher);
          setLineStepLoading(false);
        }
      }, 500);
      fetchLineLoginAuthUrl()
        .then((nextRes) => {
          if (nextRes.configured && nextRes.url) setPreloadedLineUrl(nextRes.url);
        })
        .catch(() => {});
    } catch (err: any) {
      setLineError(err?.message || 'ไม่สามารถเชื่อมต่อ LINE Login ได้');
      setLineStepLoading(false);
    }
  };

  const handleLinePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lineProfile || !linePasswordCode.trim()) return;
    setLineStepLoading(true);
    setLineError(null);
    try {
      await onLoginWithLine(linePasswordCode.trim(), lineProfile);
    } catch (err: any) {
      setLineError(
        err?.message || 'รหัสผ่าน (รหัสพนักงาน) ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง'
      );
    } finally {
      setLineStepLoading(false);
    }
  };

  const handlePrimarySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = loginInput.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      if (trimmed.includes('@')) {
        await onLoginCorporateEmail(trimmed, selectedEmpNo || undefined);
      } else {
        await onLoginEmployeeCode(trimmed.toUpperCase());
      }
    } catch {
      // error displayed via prop
    } finally {
      setSubmitting(false);
    }
  };

  const activeLookup =
    lookupMatches.find((m) => m.empNo === selectedEmpNo) ||
    lookupMatches[0] ||
    null;
  const isEmailInput = loginInput.trim().includes('@');

  const loginT = {
    th: {
      companyName: 'บริษัท ซูมิโน อาปิโก (ไทยแลนด์) จำกัด',
      systemSub: 'ระบบจัดการคำร้องและอนุมัติเอกสารองค์กร',
      headerHint: 'เข้าสู่ระบบได้ด้วยอีเมลองค์กร หรือรหัสพนักงาน',
      badgeTop: 'ระบบเอกสารอิเล็กทรอนิกส์และลายเซ็นดิจิทัล',
      heroTitle: 'ยื่นคำร้องและอนุมัติเอกสารองค์กร ครบวงจรในระบบเดียว',
      heroDesc: 'รองรับแบบฟอร์มมาตรฐานองค์กร 8 ประเภท พร้อมการดึงข้อมูลพนักงาน อีเมลองค์กร และตำแหน่งงานอัตโนมัติ และการแจ้งเตือนทุกขั้นตอน',
      card1Title: '8 แบบฟอร์มมาตรฐาน',
      card1Desc: 'โครงสร้างเอกสารเหมือนแบบฟอร์มกระดาษจริง พร้อมพิมพ์ PDF',
      card2Title: 'ลายเซ็นดิจิทัล',
      card2Desc: 'เซ็นชื่อผ่านหน้าจอหรืออัปโหลดลายเซ็นในทุกขั้นตอนอนุมัติ',
      card3Title: 'แจ้งเตือนอีเมล 2 ภาษา & LINE',
      card3Desc: 'ติ๊กเลือกผู้เกี่ยวข้องเพื่อส่งเมลไทย/อังกฤษพร้อมลิงก์เข้าระบบ',
      formListTitle: 'รายการแบบฟอร์มเอกสารที่รองรับ',
      formListCount: '8 แบบฟอร์ม',
      loginBoxTitle: 'เข้าสู่ระบบด้วยอีเมลองค์กร หรือ รหัสพนักงาน',
      loginBoxDesc: 'กรอกอีเมลองค์กรของท่าน (เช่น duangrat.t@suminoaapico.com) หรือรหัสพนักงาน ระบบจะอ้างอิงชื่อ แผนก ตำแหน่ง อีเมล และสิทธิ์ให้อัตโนมัติ',
      inputLabel: 'อีเมลองค์กร หรือ รหัสพนักงาน (Corporate Email / Employee Code)',
      inputPlaceholder: 'เช่น name.l@suminoaapico.com หรือ SAT0001',
      checkingInfo: 'กำลังตรวจสอบข้อมูลอีเมล / รหัสพนักงาน...',
      foundEmployees: 'พบพนักงานที่ใช้อีเมลนี้',
      foundSystem: 'พบข้อมูลพนักงานในระบบ',
      position: 'ตำแหน่ง',
      department: 'แผนก',
      signInBtn: 'เข้าสู่ระบบ',
    },
    jp: {
      companyName: 'スミノ・アピコ（タイランド）株式会社',
      systemSub: '企業文書申請・承認管理システム',
      headerHint: '企業メールまたは社員番号でログイン',
      badgeTop: '電子文書管理・デジタル署名システム',
      heroTitle: '企業文書の申請・承認をワンストップで実現',
      heroDesc: '8種類の標準企業フォームに対応し、社員情報やメールアドレスの自動取得、各ステップでの通知をサポートします。',
      card1Title: '8種類の標準フォーム',
      card1Desc: '紙の帳票に準拠した文書構造で、PDF出力にも対応',
      card2Title: 'デジタル署名',
      card2Desc: '画面上の署名またはアップロード署名により各ステップで承認',
      card3Title: '二言語メール通知 & LINE',
      card3Desc: '関係者を選択して日/英メールおよびシステムリンクを送信',
      formListTitle: '対応文書フォーム一覧',
      formListCount: '8 フォーム',
      loginBoxTitle: '企業メール または 社員番号でログイン',
      loginBoxDesc: '社用メールアドレス（例: duangrat.t@suminoaapico.com）または社員番号を入力すると、氏名・部署・役職・権限が自動設定されます。',
      inputLabel: '企業メール または 社員番号 (Corporate Email / Employee Code)',
      inputPlaceholder: '例: name.l@suminoaapico.com または SAT0001',
      checkingInfo: 'メール / 社員番号を確認中...',
      foundEmployees: 'このメールアドレスの社員が見つかりました',
      foundSystem: 'システム内の従業員データが見つかりました',
      position: '役職',
      department: '部署',
      signInBtn: 'ログイン',
    },
  }[lang === 'jp' ? 'jp' : 'th'];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <img
              src="/assets/aistudio/LOGO_34f0bd18.png"
              alt="SUMINO AAPICO"
              className="h-9 w-auto object-contain shrink-0"
            />
            <div>
              <div className="text-sm sm:text-base font-bold tracking-tight text-slate-900 leading-tight">
                {loginT.companyName}
              </div>
              <div className="text-[11px] text-slate-500">
                {loginT.systemSub}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* 2-Language Flag Toggle Button (Thai / Japanese) */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setLang('th')}
                className={`px-2.5 py-1 text-xs font-bold rounded flex items-center gap-1.5 transition-colors ${
                  lang === 'th' ? 'bg-blue-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'
                }`}
                title="ภาษาไทย"
              >
                <span className="text-base leading-none">🇹🇭</span>
                <span>ไทย</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('jp')}
                className={`px-2.5 py-1 text-xs font-bold rounded flex items-center gap-1.5 transition-colors ${
                  lang === 'jp' ? 'bg-blue-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'
                }`}
                title="日本語"
              >
                <span className="text-base leading-none">🇯🇵</span>
                <span>日本語</span>
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
              <Mail className="w-4 h-4 text-blue-900" />
              <span>{loginT.headerHint}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div className="order-2 lg:order-1 lg:col-span-6 space-y-6 pt-2">
            <div className="text-xs font-semibold text-blue-900 tracking-wide">
              {loginT.badgeTop}
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 leading-tight text-balance">
              {loginT.heroTitle}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
              {loginT.heroDesc}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-1.5">
                <FileText className="w-5 h-5 text-blue-900" />
                <div className="text-sm font-semibold text-slate-900">
                  {loginT.card1Title}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {loginT.card1Desc}
                </p>
              </div>
              <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-1.5">
                <PenTool className="w-5 h-5 text-blue-900" />
                <div className="text-sm font-semibold text-slate-900">
                  {loginT.card2Title}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {loginT.card2Desc}
                </p>
              </div>
              <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-1.5">
                <ShieldCheck className="w-5 h-5 text-blue-900" />
                <div className="text-sm font-semibold text-slate-900">
                  {loginT.card3Title}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {loginT.card3Desc}
                </p>
              </div>
            </div>

            <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-bold text-slate-900">
                  {loginT.formListTitle}
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {loginT.formListCount}
                </span>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                {FORM_CATALOG.map((item) => (
                  <li
                    key={item.code}
                    className="flex items-start gap-2 text-xs text-slate-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-900 shrink-0 mt-0.5" />
                    <span>
                      <span className="font-mono font-semibold text-slate-900">
                        {item.code}
                      </span>{' '}
                      · {lang === 'jp' ? item.titleEn : item.titleTh}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Right Login Box: Corporate Email OR Employee Code */}
          <div className="order-1 lg:order-2 lg:col-span-6">
            <div className="border border-slate-200 bg-white rounded-lg p-5 sm:p-8 space-y-5 max-w-lg mx-auto shadow-xs">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {loginT.loginBoxTitle}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {loginT.loginBoxDesc}
                </p>
              </div>

              <form onSubmit={handlePrimarySubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {loginT.inputLabel}
                  </label>
                  <div className="relative">
                    {isEmailInput ? (
                      <Mail className="w-4 h-4 text-blue-900 absolute left-3 top-1/2 -translate-y-1/2" />
                    ) : (
                      <IdCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    )}
                    <input
                      type="text"
                      required
                      autoFocus
                      value={loginInput}
                      onChange={(e) => setLoginInput(e.target.value)}
                      placeholder={loginT.inputPlaceholder}
                      className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:border-blue-800"
                    />
                  </div>
                </div>

                {lookingUp && (
                  <div className="border border-slate-200 bg-slate-50 rounded-lg p-3 text-xs text-slate-500">
                    {loginT.checkingInfo}
                  </div>
                )}

                {!lookingUp && activeLookup && (
                  <div className="border border-emerald-200 bg-emerald-50/60 rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>
                          {lookupMatches.length > 1
                            ? `${loginT.foundEmployees} ${lookupMatches.length} ท่าน`
                            : loginT.foundSystem}
                        </span>
                      </span>
                      <span className="font-mono text-xs font-bold text-emerald-800">
                        {activeLookup.empNo}
                      </span>
                    </div>

                    {lookupMatches.length > 1 && (
                      <div className="space-y-1.5 pt-1">
                        {lookupMatches.map((m) => (
                          <label
                            key={m.empNo}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border text-xs cursor-pointer transition-colors ${
                              m.empNo === activeLookup.empNo
                                ? 'bg-white border-emerald-500 text-slate-900 font-semibold'
                                : 'bg-white/70 border-slate-200 text-slate-700 hover:bg-white'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="radio"
                                name="sharedEmailEmployee"
                                checked={m.empNo === activeLookup.empNo}
                                onChange={() => setSelectedEmpNo(m.empNo)}
                                className="accent-emerald-700"
                              />
                              <span className="truncate">{m.nameTh}</span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 shrink-0">
                              {m.empNo} · {m.position}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}

                    <div className="text-sm font-bold text-slate-900">
                      {activeLookup.nameTh}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                      <div className="flex items-center gap-1.5">
                        <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{loginT.position}: {activeLookup.position || '-'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {loginT.department}:{' '}
                          {activeLookup.division
                            ? `${activeLookup.department} (${activeLookup.division})`
                            : activeLookup.department || '-'}
                        </span>
                      </div>
                    </div>
                    {activeLookup.email && (
                      <div className="flex items-center gap-1.5 text-xs text-blue-900 font-mono">
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        <span>{activeLookup.email}</span>
                      </div>
                    )}
                    <div className="text-[11px] font-semibold text-blue-900 pt-1 border-t border-emerald-200/70">
                      สิทธิ์ที่ได้รับอัตโนมัติ: {ROLE_LABELS[activeLookup.role]}
                    </div>
                  </div>
                )}

                {!lookingUp &&
                  lookupChecked &&
                  lookupMatches.length === 0 &&
                  loginInput.trim().length >= 3 && (
                    <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 text-xs text-amber-800">
                      ไม่พบอีเมลองค์กรหรือรหัสพนักงาน{' '}
                      <span className="font-mono font-bold">{loginInput.trim()}</span>{' '}
                      ในฐานข้อมูลพนักงาน
                    </div>
                  )}

                {error && (
                  <div className="border border-red-200 bg-red-50 text-red-800 px-3.5 py-2.5 rounded-lg text-xs leading-relaxed">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !loginInput.trim()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'กำลังเข้าสู่ระบบ...'
                      : isEmailInput
                      ? 'เข้าสู่ระบบด้วยอีเมลองค์กร'
                      : 'เข้าสู่ระบบด้วยรหัสพนักงาน / อีเมล'}
                  </span>
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink mx-3 text-[11px] text-slate-400">
                  หรือเข้าสู่ระบบด้วย LINE / บัญชีองค์กร
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              {/* LINE Login Flow with Employee Code Password Verification */}
              {lineProfile ? (
                <form
                  onSubmit={handleLinePasswordSubmit}
                  className="border border-emerald-200 bg-emerald-50/50 rounded-lg p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {lineProfile.pictureUrl ? (
                        <img
                          src={lineProfile.pictureUrl}
                          alt={lineProfile.displayName}
                          className="w-9 h-9 rounded-full object-cover border border-emerald-300 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-[#06C755] text-white text-xs font-bold flex items-center justify-center shrink-0">
                          LINE
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {lineProfile.displayName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          LINE ID: {lineProfile.lineUserId}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLineProfile(null);
                        setLineLinkedEmployee(null);
                        setLinePasswordCode('');
                        setLineError(null);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700"
                      aria-label="ยกเลิกการเข้าสู่ระบบ LINE"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {lineLinkedEmployee ? (
                    <div className="rounded-md bg-white border border-emerald-200 px-3 py-2 text-xs space-y-0.5">
                      <div className="font-bold text-emerald-800">
                        พบข้อมูลพนักงานที่ผูก LINE ID นี้อัตโนมัติ:
                      </div>
                      <div className="font-semibold text-slate-900">
                        {lineLinkedEmployee.nameTh} · {lineLinkedEmployee.position}
                      </div>
                      <div className="text-slate-500">
                        แผนก {lineLinkedEmployee.department}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-md bg-white border border-slate-200 px-3 py-2 text-xs text-slate-700">
                      เข้าสู่ระบบด้วย LINE ครั้งแรก — กรอกรหัสพนักงานของท่านเป็นรหัสผ่านเพื่อบันทึกและอ้างอิง LINE ID นี้เข้าฐานข้อมูลอัตโนมัติ
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      รหัสผ่าน (กรอกรหัสพนักงานของท่าน เช่น SAT0009)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showLinePassword ? 'text' : 'password'}
                        required
                        autoFocus
                        value={linePasswordCode}
                        onChange={(e) =>
                          setLinePasswordCode(e.target.value.toUpperCase())
                        }
                        placeholder="กรอกรหัสพนักงาน (เช่น SAT0009)"
                        className="w-full border border-slate-300 rounded-lg pl-9 pr-9 py-2 text-sm font-mono font-semibold uppercase text-slate-900 bg-white focus:outline-none focus:border-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLinePassword((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label="แสดงหรือซ่อนรหัสผ่าน"
                      >
                        {showLinePassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {lineError && (
                    <div className="border border-red-200 bg-red-50 text-red-800 px-3 py-2 rounded text-xs">
                      {lineError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={lineStepLoading || !linePasswordCode.trim()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg disabled:opacity-60 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>
                      {lineStepLoading
                        ? 'กำลังตรวจสอบและบันทึก LINE ID...'
                        : 'ยืนยันรหัสพนักงานและเข้าสู่ระบบด้วย LINE'}
                    </span>
                  </button>
                </form>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={lineStepLoading}
                    onClick={handleStartLineLogin}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-[#06C755] hover:bg-[#05b34c] rounded-lg disabled:opacity-60 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>
                      {lineStepLoading
                        ? 'กำลังเชื่อมต่อ LINE...'
                        : 'เข้าสู่ระบบด้วย LINE (ผูกบัญชีพนักงานอัตโนมัติ)'}
                    </span>
                  </button>

                  {lineError && (
                    <div className="border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2 rounded-lg text-xs">
                      {lineError}
                    </div>
                  )}

                  {lineConfigMissing && (
                    <div className="border border-slate-200 bg-slate-50 rounded-lg p-3 text-[11px] text-slate-700 space-y-1.5">
                      <div className="font-bold text-slate-900">
                        กรุณาตั้งค่าตัวแปรสภาพแวดล้อมบนโฮสต์นี้ (Netlify Site configuration → Environment variables → Trigger deploy):
                      </div>
                      <div className="font-mono text-slate-800">
                        LINE_LOGIN_CHANNEL_ID, LINE_LOGIN_CHANNEL_SECRET
                      </div>
                      <div className="font-bold text-slate-900 pt-1">
                        Callback URLs สำหรับตั้งค่าใน LINE Developers Console:
                      </div>
                      {getDisplayCallbackUrls(serverRedirectUri).map((cbUrl) => (
                        <div key={cbUrl} className="font-mono break-all">
                          • {cbUrl}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* LINE OA Add Friend Notice for Document Tracking */}
              <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
                    <MessageCircle className="w-4 h-4 text-[#06C755] shrink-0" />
                    <span>แอดไลน์ {LINE_OA_ID} เพื่อติดตามเอกสารที่ขอดำเนินการ</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyOaId}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono font-semibold text-emerald-900 bg-white border border-emerald-200 rounded hover:bg-emerald-100/60 transition-colors"
                  >
                    {copiedOaId ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-700" />
                        <span>คัดลอกแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{LINE_OA_ID}</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-emerald-900/90 leading-relaxed">
                  เพิ่มเพื่อน LINE Official Account <span className="font-mono font-bold">{LINE_OA_ID}</span> แล้วพิมพ์รหัสพนักงาน (เช่น <span className="font-mono font-semibold">SAT0009</span>) ส่งในแชท หรือเข้าสู่ระบบด้วย LINE เพื่อรับการแจ้งเตือนติดตามสถานะเอกสารทุกขั้นตอน
                </p>
                <a
                  href={LINE_OA_ADD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-bold text-[#059669] bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>เพิ่มเพื่อน LINE OA ({LINE_OA_ID}) เพื่อติดตามเอกสาร</span>
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onLoginMicrosoft}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    viewBox="0 0 21 21"
                    aria-hidden="true"
                  >
                    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
                  </svg>
                  <span>Outlook / Microsoft</span>
                </button>
                <button
                  type="button"
                  onClick={onLoginGoogle}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0 text-blue-900" />
                  <span>Google Workspace</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="max-w-6xl mx-auto px-6 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>SUMINO AAPICO (Thailand) Co.,Ltd. — ระบบคำร้องและอนุมัติเอกสาร</span>
          <span>รองรับการใช้งานบนคอมพิวเตอร์และโทรศัพท์มือถือ</span>
        </div>
      </footer>
    </div>
  );
};
