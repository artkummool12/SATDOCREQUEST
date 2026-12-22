import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  LayoutDashboard,
  FilePlus2,
  ClipboardCheck,
  UserCog,
  LogOut,
  Menu,
  X,
  Plus,
  Users,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { NewRequestView } from './components/NewRequestView';
import { ApprovalQueueView } from './components/ApprovalQueueView';
import { RequestDetailModal } from './components/RequestDetailModal';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { EmployeesView } from './components/EmployeesView';
import { NotificationBell } from './components/NotificationBell';
import { VisitorCounterFooter } from './components/VisitorCounterFooter';
import {
  OutlookToastContainer,
  formatCurrentRequestHeadline,
  playNotificationChime,
  triggerDesktopNotification,
} from './components/OutlookToastContainer';
import {
  buildBellNotificationsForUser,
  listRequestsForUser,
  subscribeRequestsForUser,
  type EmailSubmitDispatchResult,
} from './lib/firestore-db';
import {
  canAccessEmployeeDatabaseMenu,
  canSupervisorActAsDeptHead,
  isHrApproverUser,
  isItOfficerUser,
  isSuperAdminIdentity,
} from './lib/roles';
import {
  FORM_MAP,
  ROLE_LABELS,
  type BellNotificationItem,
  type DocumentRequest,
  type FormCode,
  type OutlookToastItem,
} from './types/document';

type ActiveTab =
  | 'dashboard'
  | 'new_request'
  | 'approvals'
  | 'employees'
  | 'profile';

const MainShell: React.FC = () => {
  const {
    dbUser,
    loading,
    authError,
    loginWithEmployeeCode,
    loginWithCorporateEmail,
    loginWithLineAndEmployeeCode,
    loginWithGoogle,
    loginWithMicrosoft,
    logout,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [lang, setLang] = useState<'th' | 'jp' | 'en'>('th');
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const reqId = new URLSearchParams(window.location.search).get('requestId');
    return reqId && reqId !== 'test-preview' ? reqId : null;
  });
  const [openInEditMode, setOpenInEditMode] = useState(false);
  const [pendingEmailDispatch, setPendingEmailDispatch] =
    useState<EmailSubmitDispatchResult | null>(null);
  const [pendingLineAction, setPendingLineAction] = useState<
    'approve' | 'reject' | null
  >(() => {
    if (typeof window === 'undefined') return null;
    const act = new URLSearchParams(window.location.search).get('lineAction');
    return act === 'approve' || act === 'reject' ? act : null;
  });
  const [requests, setRequests] = useState<DocumentRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<OutlookToastItem[]>([]);
  const [desktopPermission, setDesktopPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return window.Notification.permission;
  });

  const seenRequestIdsRef = useRef<Set<string>>(new Set());
  const initializedFeedUidRef = useRef<string | null>(null);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((toastId: string) => {
    const existingTimer = toastTimersRef.current.get(toastId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      toastTimersRef.current.delete(toastId);
    }
    setToasts((prev) => prev.filter((t) => t.id !== toastId));
  }, []);

  const pushOutlookToast = useCallback(
    (toast: OutlookToastItem) => {
      setToasts((prev) => [toast, ...prev].slice(0, 3));
      playNotificationChime();
      triggerDesktopNotification(toast, (reqId) => setSelectedRequestId(reqId));

      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(toast.id);
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 10000);
      toastTimersRef.current.set(toast.id, timerId);
    },
    []
  );

  const handleRequestDesktopPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setDesktopPermission('unsupported');
      return;
    }
    try {
      const result = await window.Notification.requestPermission();
      setDesktopPermission(result);
    } catch {
      setDesktopPermission(window.Notification.permission);
    }
  }, []);

  const handleTestOutlookToast = useCallback(() => {
    const now = new Date();
    const sample: OutlookToastItem = {
      id: `toast-test-${now.getTime()}`,
      docNumber: 'DOC-ตัวอย่าง',
      formType: 'F-HR-011',
      formTitle: 'ตัวอย่างการแจ้งเตือนคำร้องใหม่',
      requesterName: dbUser?.name || 'พนักงานทดสอบ',
      requesterDepartment: dbUser?.department || 'ทุกแผนก',
      headline: formatCurrentRequestHeadline(now),
      createdAt: now.toISOString(),
    };
    pushOutlookToast(sample);
  }, [dbUser, pushOutlookToast]);

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach((timer) => window.clearTimeout(timer));
      toastTimersRef.current.clear();
    };
  }, []);

  const loadRequests = useCallback(async () => {
    if (!dbUser) return;
    setLoadingRequests(true);
    try {
      const list = await listRequestsForUser(dbUser);
      setRequests(list);
    } catch (err) {
      console.error('Failed to fetch requests from Firestore:', err);
    } finally {
      setLoadingRequests(false);
    }
  }, [dbUser]);

  useEffect(() => {
    if (!dbUser) {
      setRequests([]);
      setLoadingRequests(false);
      setToasts([]);
      seenRequestIdsRef.current.clear();
      initializedFeedUidRef.current = null;
      return;
    }

    setLoadingRequests(true);
    const unsubscribe = subscribeRequestsForUser(
      dbUser,
      (visibleRequests) => {
        if (initializedFeedUidRef.current !== dbUser.uid) {
          seenRequestIdsRef.current = new Set(visibleRequests.map((r) => r.id));
          initializedFeedUidRef.current = dbUser.uid;
        } else {
          const newlyAdded = visibleRequests.filter(
            (r) => !seenRequestIdsRef.current.has(r.id)
          );
          for (const r of visibleRequests) {
            seenRequestIdsRef.current.add(r.id);
          }

          if (newlyAdded.length > 0) {
            const now = new Date();
            const headline = formatCurrentRequestHeadline(now);
            newlyAdded.slice(0, 3).forEach((req, idx) => {
              const formMeta = FORM_MAP[req.formType as FormCode];
              pushOutlookToast({
                id: `toast-${req.id}-${now.getTime()}-${idx}`,
                requestId: req.id,
                docNumber: req.docNumber,
                formType: req.formType,
                formTitle: formMeta?.titleTh || req.formType,
                requesterName: req.requesterName,
                requesterDepartment: req.requesterDepartment,
                headline,
                createdAt: now.toISOString(),
              });
            });
          }
        }

        setRequests(visibleRequests);
        setLoadingRequests(false);
      },
      (err) => {
        console.error('Realtime Firestore subscription error:', err);
        setLoadingRequests(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [dbUser, pushOutlookToast]);

  const bellNotifications = useMemo<BellNotificationItem[]>(() => {
    if (!dbUser) return [];
    return buildBellNotificationsForUser(dbUser, requests);
  }, [dbUser, requests]);

  const pendingActionCount = useMemo(() => {
    if (!dbUser) return 0;
    const userIsHr = isHrApproverUser(dbUser);
    const userIsIt = isItOfficerUser(dbUser);
    return requests.filter((req) => {
      if (isSuperAdminIdentity(dbUser)) {
        return (
          ['pending_dept_head', 'pending_hr', 'pending_manager'].includes(
            req.status
          ) ||
          (req.status === 'approved' && req.formType !== 'F-HR-011')
        );
      }
      if (
        req.status === 'pending_dept_head' &&
        canSupervisorActAsDeptHead(dbUser, req.requesterDepartment)
      )
        return true;
      if (
        (userIsHr || (userIsIt && req.formType === 'F-GA-007')) &&
        req.status === 'pending_hr'
      )
        return true;
      if (dbUser.role === 'manager' && req.status === 'pending_manager')
        return true;
      if (
        req.status === 'approved' &&
        req.requesterUid === dbUser.uid &&
        req.formType !== 'F-HR-011'
      )
        return true;
      return false;
    }).length;
  }, [requests, dbUser]);

  const canSeeEmployeesMenu = canAccessEmployeeDatabaseMenu(dbUser);

  useEffect(() => {
    if (activeTab === 'employees' && dbUser && !canSeeEmployeesMenu) {
      setActiveTab('dashboard');
    }
  }, [activeTab, dbUser, canSeeEmployeesMenu]);

  useEffect(() => {
    if (dbUser && selectedRequestId && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('requestId') || url.searchParams.has('lineAction')) {
        url.searchParams.delete('requestId');
        url.searchParams.delete('lineAction');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
  }, [dbUser, selectedRequestId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">
          กำลังโหลดระบบจัดการเอกสาร...
        </div>
      </div>
    );
  }

  if (!dbUser) {
    return (
      <LoginScreen
        onLoginEmployeeCode={loginWithEmployeeCode}
        onLoginCorporateEmail={loginWithCorporateEmail}
        onLoginWithLine={loginWithLineAndEmployeeCode}
        onLoginGoogle={loginWithGoogle}
        onLoginMicrosoft={loginWithMicrosoft}
        error={authError}
        lang={lang}
        setLang={setLang}
      />
    );
  }

  const t = {
    th: {
      dashboard: 'หน้าหลักคำร้องเอกสาร',
      newRequest: 'ยื่นคำร้องเอกสารใหม่',
      approvals: 'รออนุมัติ / ยืนยันรับ',
      employees: 'ฐานข้อมูลพนักงาน',
      profile: 'ข้อมูลส่วนตัวและสิทธิ์',
      systemTitle: 'ระบบเอกสารองค์กร',
      portalHeader: 'ระบบจัดการคำร้องและอนุมัติเอกสาร',
      newReqBtn: 'ยื่นคำร้องใหม่',
      logout: 'ออกจากระบบ',
      requestDetail: 'รายละเอียดและพิจารณาเอกสาร',
      home: 'หน้าหลัก',
      pending: 'รออนุมัติ',
      newReqShort: 'ยื่นคำร้อง',
      profileTab: 'โปรไฟล์',
    },
    jp: {
      dashboard: '申請ダッシュボード',
      newRequest: '新規書類申請',
      approvals: '承認待ち / 受領確認',
      employees: '従業員データベース',
      profile: '個人設定・権限',
      systemTitle: '社内電子申請システム',
      portalHeader: '電子申請・承認システム',
      newReqBtn: '新規申請',
      logout: 'ログアウト',
      requestDetail: '申請詳細・承認',
      home: 'ホーム',
      pending: '承認待ち',
      newReqShort: '申請する',
      profileTab: 'プロフィール',
    },
    en: {
      dashboard: 'Document Dashboard',
      newRequest: 'New Request',
      approvals: 'Pending Approvals / Receipt',
      employees: 'Employee Database',
      profile: 'Profile & Settings',
      systemTitle: 'Corporate DocFlow',
      portalHeader: 'Document Workflow & Approval System',
      newReqBtn: 'New Request',
      logout: 'Logout',
      requestDetail: 'Request Detail & Approval',
      home: 'Home',
      pending: 'Pending',
      newReqShort: 'New Req',
      profileTab: 'Profile',
    },
  }[lang];

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }> = [
    { id: 'dashboard', label: t.dashboard, icon: LayoutDashboard },
    { id: 'new_request', label: t.newRequest, icon: FilePlus2 },
    {
      id: 'approvals',
      label: t.approvals,
      icon: ClipboardCheck,
      badgeCount: pendingActionCount,
    },
    ...(canSeeEmployeesMenu
      ? [{ id: 'employees' as const, label: t.employees, icon: Users }]
      : []),
    { id: 'profile', label: t.profile, icon: UserCog },
  ];

  const handleNavigate = (tab: ActiveTab) => {
    setActiveTab(tab);
    setSelectedRequestId(null);
    setOpenInEditMode(false);
    setPendingEmailDispatch(null);
    setMobileMenuOpen(false);
  };

  const pageTitle = selectedRequestId
    ? t.requestDetail
    : navItems.find((n) => n.id === activeTab)?.label || t.home;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 no-print">
        <div className="h-16 px-4 flex items-center gap-3 border-b border-slate-800">
          <div className="bg-white rounded-md px-2 py-1 flex items-center justify-center shrink-0">
            <img
              src="/assets/aistudio/LOGO_34f0bd18.png"
              alt="SUMINO AAPICO"
              className="h-6 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold tracking-tight text-white truncate">
              SUMINO AAPICO
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {t.systemTitle}
            </div>
          </div>
        </div>

        {/* Language Switcher Bar */}
        <div className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between gap-1 bg-slate-950/50">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            Language:
          </span>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'th', label: 'ไทย' },
                { id: 'jp', label: '日本語' },
                { id: 'en', label: 'EN' },
              ] as const
            ).map((lOpt) => (
              <button
                key={lOpt.id}
                type="button"
                onClick={() => setLang(lOpt.id)}
                className={`px-2 py-0.5 text-[11px] font-bold rounded transition-colors ${
                  lang === lOpt.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {lOpt.label}
              </button>
            ))}
          </div>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && !selectedRequestId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-white truncate">
              {dbUser.name}
            </div>
            <div className="text-slate-400 truncate mt-0.5">
              {dbUser.employeeCode ? `${dbUser.employeeCode} · ` : ''}
              {dbUser.position || ROLE_LABELS[dbUser.role]}
            </div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {dbUser.department}
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800 hover:text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.logout}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 text-slate-100 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="bg-white rounded px-1.5 py-0.5 shrink-0">
                  <img
                    src="/assets/aistudio/LOGO_34f0bd18.png"
                    alt="SUMINO AAPICO"
                    className="h-5 w-auto object-contain"
                  />
                </div>
                <span className="text-sm font-bold text-white truncate">
                  {t.systemTitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile Language Switcher */}
            <div className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between gap-1 bg-slate-950/50">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                Language:
              </span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'th', label: 'ไทย' },
                    { id: 'jp', label: '日本語' },
                    { id: 'en', label: 'EN' },
                  ] as const
                ).map((lOpt) => (
                  <button
                    key={lOpt.id}
                    type="button"
                    onClick={() => setLang(lOpt.id)}
                    className={`px-2 py-0.5 text-[11px] font-bold rounded transition-colors ${
                      lang === lOpt.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {lOpt.label}
                  </button>
                ))}
              </div>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id && !selectedRequestId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-blue-900 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badgeCount === 'number' &&
                      item.badgeCount > 0 && (
                        <span className="font-mono text-xs text-amber-300 tabular-nums">
                          {item.badgeCount}
                        </span>
                      )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-2.5">
              <div className="text-xs text-slate-300 truncate">
                {dbUser.employeeCode} · {dbUser.name}
              </div>
              <button
                type="button"
                onClick={logout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.logout}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-14 sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3.5 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:scale-95 transition-all"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src="/assets/aistudio/LOGO_34f0bd18.png"
              alt="SUMINO AAPICO"
              className="h-7 sm:h-8 w-auto object-contain shrink-0"
            />
            <div className="hidden sm:block h-5 w-px bg-slate-200 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                {pageTitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell
              dbUser={dbUser}
              notifications={bellNotifications}
              onSelectRequest={(id) => setSelectedRequestId(id)}
              onRefresh={loadRequests}
              desktopPermission={desktopPermission}
              onRequestDesktopPermission={handleRequestDesktopPermission}
              onTestOutlookToast={handleTestOutlookToast}
            />

            <button
              type="button"
              onClick={() => {
                setSelectedRequestId(null);
                setActiveTab('new_request');
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>ยื่นคำร้องใหม่</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {selectedRequestId ? (
            <RequestDetailModal
              requestId={selectedRequestId}
              initialLineAction={pendingLineAction}
              initialEditMode={openInEditMode}
              initialEmailDispatch={pendingEmailDispatch}
              onBack={() => {
                setSelectedRequestId(null);
                setPendingLineAction(null);
                setOpenInEditMode(false);
                setPendingEmailDispatch(null);
              }}
              onUpdated={loadRequests}
            />
          ) : activeTab === 'dashboard' ? (
            <DashboardView
              requests={requests}
              loading={loadingRequests}
              onSelectRequest={(id) => {
                setOpenInEditMode(false);
                setPendingEmailDispatch(null);
                setSelectedRequestId(id);
              }}
              onEditRequest={(id) => {
                setOpenInEditMode(true);
                setPendingEmailDispatch(null);
                setSelectedRequestId(id);
              }}
              onCreateNew={() => setActiveTab('new_request')}
              onDeleted={loadRequests}
            />
          ) : activeTab === 'new_request' ? (
            <NewRequestView
              onSubmitted={(newId, emailResult) => {
                setPendingEmailDispatch(emailResult || null);
                setSelectedRequestId(newId);
                setActiveTab('dashboard');
              }}
              onCancel={() => setActiveTab('dashboard')}
            />
          ) : activeTab === 'approvals' ? (
            <ApprovalQueueView
              requests={requests}
              onSelectRequest={(id) => setSelectedRequestId(id)}
            />
          ) : activeTab === 'employees' && canSeeEmployeesMenu ? (
            <EmployeesView />
          ) : (
            <ProfileSettingsView />
          )}
        </main>
        <VisitorCounterFooter lang={lang} />
      </div>

      {/* Native-like Mobile App Bottom Navigation Bar */}
      <nav
        aria-label="แถบเมนูมือถือ"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.08)] no-print"
      >
        <div className="grid grid-cols-4 items-end max-w-lg mx-auto px-1 pt-1.5 pb-1.5">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg active:scale-95 transition-all ${
              activeTab === 'dashboard' && !selectedRequestId
                ? 'text-blue-900 font-bold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[11px] leading-tight">{t.home}</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('approvals')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg active:scale-95 transition-all ${
              activeTab === 'approvals' && !selectedRequestId
                ? 'text-blue-900 font-bold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative">
              <ClipboardCheck className="w-5 h-5" />
              {pendingActionCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {pendingActionCount > 99 ? '99+' : pendingActionCount}
                </span>
              )}
            </div>
            <span className="text-[11px] leading-tight">{t.pending}</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('new_request')}
            className="flex flex-col items-center justify-center -mt-4 active:scale-95 transition-transform"
          >
            <span
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg border-2 border-white ${
                activeTab === 'new_request' && !selectedRequestId
                  ? 'bg-blue-700 text-white'
                  : 'bg-blue-900 text-white'
              }`}
            >
              <FilePlus2 className="w-5 h-5" />
            </span>
            <span
              className={`text-[11px] mt-0.5 leading-tight ${
                activeTab === 'new_request' && !selectedRequestId
                  ? 'text-blue-900 font-bold'
                  : 'text-slate-700 font-semibold'
              }`}
            >
              {t.newReqShort}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('profile')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg active:scale-95 transition-all ${
              activeTab === 'profile' && !selectedRequestId
                ? 'text-blue-900 font-bold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <UserCog className="w-5 h-5" />
            <span className="text-[11px] leading-tight">{t.profileTab}</span>
          </button>
        </div>
      </nav>

      <OutlookToastContainer
        toasts={toasts}
        onDismiss={dismissToast}
        onSelectRequest={(id) => setSelectedRequestId(id)}
      />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <MainShell />
    </AuthProvider>
  );
}
