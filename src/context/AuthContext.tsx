import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  auth,
  googleAuthProvider,
  microsoftAuthProvider,
} from '../lib/firebase';
import {
  ensureInitialEmployeesSeeded,
  findByLineUserId,
  findEmployeeByCode,
  findEmployeesByEmail,
  getOrCreateFirebaseUser,
  getUserProfile,
  linkLineAccountToEmployee,
  loginOrSyncEmployeeUser,
  saveUserSignature,
  unlinkLineAccount,
  updateUserProfile,
  type LineProfilePayload,
} from '../lib/firestore-db';
import type { AppUser } from '../types/document';

const EMP_UID_KEY = 'docflow_emp_uid';

function readStoredEmpUid(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return (
      window.localStorage.getItem(EMP_UID_KEY) ||
      window.sessionStorage.getItem(EMP_UID_KEY)
    );
  } catch {
    return null;
  }
}

function writeStoredEmpUid(uid: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EMP_UID_KEY, uid);
    window.sessionStorage.setItem(EMP_UID_KEY, uid);
  } catch {
    // ignore storage quota restrictions
  }
}

function clearStoredEmpUid(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(EMP_UID_KEY);
    window.sessionStorage.removeItem(EMP_UID_KEY);
  } catch {
    // ignore
  }
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  dbUser: AppUser | null;
  loading: boolean;
  authError: string | null;
  loginWithEmployeeCode: (employeeCode: string) => Promise<void>;
  loginWithCorporateEmail: (
    email: string,
    preferredEmpNo?: string
  ) => Promise<void>;
  loginWithLineAndEmployeeCode: (
    employeeCodePassword: string,
    lineProfile: LineProfilePayload
  ) => Promise<void>;
  linkLineToCurrentUser: (lineProfile: LineProfilePayload) => Promise<void>;
  unlinkLineFromCurrentUser: () => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithMicrosoft: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  rememberSignature: (signatureUrl: string | null) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [dbUser, setDbUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const activeEmpUidRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    // Pre-seed initial corporate employee directory in Firestore if empty
    ensureInitialEmployeesSeeded().catch((err) => {
      console.error('Initial employee seed check error:', err);
    });

    const storedEmpUid = readStoredEmpUid();

    if (storedEmpUid) {
      activeEmpUidRef.current = storedEmpUid;
      writeStoredEmpUid(storedEmpUid);
      getUserProfile(storedEmpUid)
        .then((user) => {
          if (active) {
            if (user) {
              setDbUser(user);
              setAuthError(null);
            } else {
              clearStoredEmpUid();
              activeEmpUidRef.current = null;
            }
          }
        })
        .catch(() => {
          clearStoredEmpUid();
          activeEmpUidRef.current = null;
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (user) {
        try {
          const synced = await getOrCreateFirebaseUser(user);
          if (active) {
            setDbUser(synced);
            setAuthError(null);
          }
        } catch (err: any) {
          console.error('Failed to sync Firebase user profile:', err);
          if (active) {
            setAuthError(err?.message || 'ไม่สามารถเชื่อมต่อบัญชีผู้ใช้งานได้');
          }
        } finally {
          if (active) setLoading(false);
        }
      } else if (!activeEmpUidRef.current) {
        setDbUser(null);
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const loginWithEmployeeCode = useCallback(async (employeeCode: string) => {
    setAuthError(null);
    const code = employeeCode.trim().toUpperCase();
    if (!code) {
      setAuthError('กรุณากรอกรหัสพนักงาน');
      return;
    }

    try {
      const emp = await findEmployeeByCode(code);
      if (!emp) {
        throw new Error(
          'ไม่พบรหัสพนักงานนี้ในฐานข้อมูล Firebase กรุณาตรวจสอบรหัสพนักงาน (เช่น SAT0009, SAT0011)'
        );
      }
      const user = await loginOrSyncEmployeeUser(emp);
      activeEmpUidRef.current = user.uid;
      writeStoredEmpUid(user.uid);
      setDbUser(user);
      setAuthError(null);
    } catch (err: any) {
      const message =
        err?.message || 'ไม่สามารถเข้าสู่ระบบด้วยรหัสพนักงานได้';
      setAuthError(message);
      throw err;
    }
  }, []);

  const loginWithCorporateEmail = useCallback(
    async (emailInput: string, preferredEmpNo?: string) => {
      setAuthError(null);
      const cleanEmail = emailInput.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        const msg = 'กรุณากรอกอีเมลองค์กรให้ถูกต้อง';
        setAuthError(msg);
        throw new Error(msg);
      }

      try {
        const matches = await findEmployeesByEmail(cleanEmail);
        if (matches.length === 0) {
          throw new Error(
            'ไม่พบอีเมลองค์กรนี้ในฐานข้อมูลพนักงาน กรุณาตรวจสอบอีเมลหรือเข้าสู่ระบบด้วยรหัสพนักงาน'
          );
        }
        const preferred = preferredEmpNo
          ? matches.find(
              (m) => m.empNo.toUpperCase() === preferredEmpNo.trim().toUpperCase()
            )
          : undefined;
        const selected = preferred || matches[0];
        const user = await loginOrSyncEmployeeUser(selected);
        activeEmpUidRef.current = user.uid;
        writeStoredEmpUid(user.uid);
        setDbUser(user);
        setAuthError(null);
      } catch (err: any) {
        const message =
          err?.message || 'ไม่สามารถเข้าสู่ระบบด้วยอีเมลองค์กรได้';
        setAuthError(message);
        throw err;
      }
    },
    []
  );

  const loginWithLineAndEmployeeCode = useCallback(
    async (
      employeeCodePassword: string,
      lineProfile: LineProfilePayload
    ) => {
      setAuthError(null);
      const code = employeeCodePassword
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_:-]/g, '');
      if (!code) {
        const msg = 'กรุณากรอกรหัสพนักงานเพื่อยืนยันเข้าสู่ระบบด้วย LINE';
        setAuthError(msg);
        throw new Error(msg);
      }

      try {
        const existing = await findByLineUserId(lineProfile.lineUserId);
        if (
          existing.employee &&
          existing.employee.empNo.toUpperCase() !== code
        ) {
          throw new Error(
            `รหัสผ่าน (รหัสพนักงาน) ไม่ตรงกับบัญชีที่ผูกไว้กับ LINE นี้`
          );
        }

        const { user } = await linkLineAccountToEmployee(code, lineProfile);
        activeEmpUidRef.current = user.uid;
        writeStoredEmpUid(user.uid);
        setDbUser(user);
        setAuthError(null);
      } catch (err: any) {
        const message =
          err?.message || 'ไม่สามารถยืนยันรหัสพนักงานกับบัญชี LINE ได้';
        setAuthError(message);
        throw err;
      }
    },
    []
  );

  const linkLineToCurrentUser = useCallback(
    async (lineProfile: LineProfilePayload) => {
      if (!dbUser) return;
      const code = dbUser.employeeCode?.trim().toUpperCase();
      if (code) {
        const { user } = await linkLineAccountToEmployee(
          code,
          lineProfile,
          dbUser.uid
        );
        setDbUser(user);
        return;
      }
      // Fallback: if Google/Microsoft user has not bound employeeCode yet
      const updated = await updateUserProfile(dbUser.uid, {
        lineUserId: lineProfile.lineUserId,
        lineDisplayName: lineProfile.displayName,
        linePictureUrl: lineProfile.pictureUrl ?? null,
        lineLinkedAt: new Date().toISOString(),
      });
      setDbUser(updated);
    },
    [dbUser]
  );

  const unlinkLineFromCurrentUser = useCallback(async () => {
    if (!dbUser) return;
    await unlinkLineAccount(dbUser.uid, dbUser.employeeCode);
    setDbUser((prev) =>
      prev
        ? {
            ...prev,
            lineUserId: null,
            lineDisplayName: null,
            linePictureUrl: null,
            lineLinkedAt: null,
          }
        : prev
    );
  }, [dbUser]);

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      console.error('Google Sign-In failed:', err);
      if (err?.code !== 'auth/popup-closed-by-user') {
        setAuthError('การเข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
    }
  }, []);

  const loginWithMicrosoft = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, microsoftAuthProvider);
    } catch (err: any) {
      console.error('Microsoft/Outlook Sign-In failed:', err);
      if (err?.code === 'auth/popup-closed-by-user') return;
      setAuthError(
        'การเข้าสู่ระบบด้วย Microsoft / Outlook ไม่สำเร็จ กรุณาตรวจสอบการตั้งค่า หรือใช้รหัสพนักงานในการเข้าสู่ระบบ'
      );
    }
  }, []);

  const logout = useCallback(async () => {
    clearStoredEmpUid();
    activeEmpUidRef.current = null;
    setDbUser(null);
    setAuthError(null);
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // ignore firebase signout error
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const uid = dbUser?.uid || activeEmpUidRef.current || auth.currentUser?.uid;
    if (!uid) return;
    try {
      const updated = await getUserProfile(uid);
      if (updated) {
        setDbUser(updated);
      }
    } catch (err) {
      console.error('Failed to refresh profile from Firestore:', err);
    }
  }, [dbUser?.uid]);

  const rememberSignature = useCallback(
    async (signatureUrl: string | null) => {
      const uid =
        dbUser?.uid || activeEmpUidRef.current || auth.currentUser?.uid;
      if (!uid) return;
      await saveUserSignature(uid, signatureUrl);
      setDbUser((prev) => (prev ? { ...prev, signatureUrl } : prev));
    },
    [dbUser?.uid]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        dbUser,
        loading,
        authError,
        loginWithEmployeeCode,
        loginWithCorporateEmail,
        loginWithLineAndEmployeeCode,
        linkLineToCurrentUser,
        unlinkLineFromCurrentUser,
        loginWithGoogle,
        loginWithMicrosoft,
        logout,
        refreshProfile,
        rememberSignature,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
