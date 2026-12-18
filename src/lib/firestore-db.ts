import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { CORPORATE_EMPLOYEES } from './corporate-employees';
import {
  canSupervisorActAsDeptHead,
  canUserViewRequest,
  extractDivisionFromDepartment,
  getUserAccessLevel,
  isHrApproverUser,
  isItOfficerUser,
  isOwnRequest,
  isSuperAdminIdentity,
  isSupervisorLedDepartment,
  resolveRoleFromPosition,
  samePrimaryDepartment,
} from './roles';
import {
  buildFormalEmailOutput,
  type EmailTemplateStage,
} from './email-templates';
import {
  APP_PUBLIC_URL,
  DEFAULT_LINE_GROUP_ID,
  buildDocFlowLineFlexPayload,
  buildRequestDeepLink,
  dispatchLineFlexToServer,
  type LineFlexEventType,
} from './line-flex';
import { extractEnglishName } from './name-utils';
import type {
  AppUser,
  ApprovalLog,
  BellNotificationItem,
  DeliveryMethod,
  DocumentRequest,
  EmailNotification,
  EmployeeDirectoryRecord,
  FormCode,
  LineNotificationRecord,
  RequestStatus,
  UserRole,
} from '../types/document';

const SIG_CACHE_PREFIX = 'docflow_sig_';

function cacheSignatureLocal(
  uid: string,
  sig: string | null | undefined,
  employeeCode?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const keys = [`${SIG_CACHE_PREFIX}${uid}`];
    const cleanCode = String(employeeCode || '').trim().toUpperCase();
    if (cleanCode) {
      keys.push(`${SIG_CACHE_PREFIX}emp:${cleanCode}`);
    }
    for (const k of keys) {
      if (sig) {
        window.localStorage.setItem(k, sig);
      } else {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore storage quota errors
  }
}

function readCachedSignatureLocal(
  uid: string,
  employeeCode?: string | null
): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const direct = window.localStorage.getItem(`${SIG_CACHE_PREFIX}${uid}`);
    if (direct) return direct;
    const cleanCode = String(employeeCode || '').trim().toUpperCase();
    if (cleanCode) {
      return (
        window.localStorage.getItem(`${SIG_CACHE_PREFIX}emp:${cleanCode}`) ||
        null
      );
    }
    return null;
  } catch {
    return null;
  }
}

const FORM_TITLE_TH: Record<string, string> = {
  'F-HR-011': 'ใบไม่ได้สแกนนิ้ว',
  'F-HR-012': 'ใบขออนุญาตออกนอกบริเวณบริษัท',
  'F-HR-029': 'แบบขอหนังสือรับรอง',
  'F-HR-032': 'แบบฟอร์มขออนุมัติค่าพาหนะ / ค่าน้ำมัน',
  'F-HR-036': 'แบบฟอร์มการขอใช้รถบริษัทฯ',
  'F-HR-051': 'แบบฟอร์มการเบิกสวัสดิการ กรณีจดทะเบียนสมรส',
  'F-GA-007': 'ใบร้องขอดำเนินการเกี่ยวข้องกับสารสนเทศ (IT)',
  'ADV-PCV': 'ใบเบิกเงินทดลอง / ใบสั่งจ่ายเงินสดย่อย',
};

const STATUS_TH_SHORT: Record<string, string> = {
  pending_dept_head: 'รอหัวหน้าแผนกอนุมัติ',
  pending_hr: 'รอฝ่ายบุคคล/บัญชีตรวจสอบ',
  pending_manager: 'รอผู้บริหารอนุมัติขั้นสุดท้าย',
  approved: 'อนุมัติแล้ว (รอยืนยันรับเอกสาร)',
  completed: 'รับเอกสารเรียบร้อยแล้ว',
  rejected: 'ไม่อนุมัติ / ส่งกลับแก้ไข',
};

function sanitizeForFirestore<T>(val: T): T {
  if (val === undefined) {
    return null as T;
  }
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeForFirestore(item)) as T;
  }
  if (val && typeof val === 'object' && !(val instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return val;
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function validateSignatureSize(sig?: string | null): string | null {
  if (!sig) return null;
  if (sig.length > 500000) {
    throw new Error('ขนาดไฟล์ลายเซ็นใหญ่เกิน 500KB กรุณาใช้ไฟล์ที่มีขนาดเล็กลง');
  }
  return sig;
}

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function generateDocNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `DOC-${y}${m}${d}-${rand}`;
}

const CORPORATE_EMAIL_BY_EMP = new Map<string, string>(
  CORPORATE_EMPLOYEES.filter((e) => Boolean(e.email)).map((e) => [
    e.empNo.toUpperCase(),
    String(e.email).trim(),
  ])
);

function resolvePreferredCorporateEmail(
  empEmail?: string | null,
  existingEmail?: string | null,
  empNo?: string | null
): string {
  const cleanEmp = String(empEmail || '').trim();
  if (cleanEmp && !cleanEmp.endsWith('@suminoaapico.local')) {
    return cleanEmp;
  }
  const cleanExisting = String(existingEmail || '').trim();
  if (cleanExisting && !cleanExisting.endsWith('@suminoaapico.local')) {
    return cleanExisting;
  }
  const code = String(empNo || '').trim().toUpperCase();
  const seedEmail = code ? CORPORATE_EMAIL_BY_EMP.get(code) : '';
  if (seedEmail) return seedEmail;
  return code ? `${code.toLowerCase()}@suminoaapico.local` : '';
}

let seedPromise: Promise<void> | null = null;

export async function ensureInitialEmployeesSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const snap = await getDocs(collection(db, 'employees'));
        const existingMap = new Map<string, Record<string, any>>();
        snap.docs.forEach((d) => existingMap.set(d.id, d.data() || {}));
        const toUpsert = CORPORATE_EMPLOYEES.filter((emp) => {
          const prev = existingMap.get(emp.empNo);
          if (!prev) return true;
          if (emp.email && String(prev.email || '').trim() !== emp.email) {
            return true;
          }
          if (emp.role && String(prev.role || '').trim() !== emp.role) {
            return true;
          }
          return false;
        });

        if (toUpsert.length > 0) {
          const nowIso = new Date().toISOString();
          const chunkSize = 20;
          for (let i = 0; i < toUpsert.length; i += chunkSize) {
            const chunk = toUpsert.slice(i, i + chunkSize);
            await Promise.all(
              chunk.map((emp) => {
                const prev = existingMap.get(emp.empNo) || {};
                const deptFull = emp.division
                  ? `${emp.department} (${emp.division})`
                  : emp.department;
                const role = resolveRoleFromPosition(
                  emp.position,
                  emp.role,
                  deptFull,
                  { empNo: emp.empNo, email: emp.email }
                );
                const payload: Record<string, any> = {
                  empNo: emp.empNo,
                  nameTh: clampString(emp.nameTh, 200),
                  department: clampString(emp.department, 120),
                  division: clampString(emp.division, 120),
                  position: clampString(emp.position, 120),
                  role,
                  createdAt: String(prev.createdAt || nowIso),
                };
                const emailVal = emp.email || prev.email || null;
                if (emailVal) {
                  payload.email = clampString(emailVal, 200);
                }
                if (prev.lineUserId) payload.lineUserId = prev.lineUserId;
                if (prev.lineDisplayName) payload.lineDisplayName = prev.lineDisplayName;
                if (prev.linePictureUrl) payload.linePictureUrl = prev.linePictureUrl;
                if (prev.lineLinkedAt) payload.lineLinkedAt = prev.lineLinkedAt;
                return setDoc(doc(db, 'employees', emp.empNo), payload);
              })
            );
          }
        }
      } catch (error) {
        seedPromise = null;
        handleFirestoreError(error, OperationType.WRITE, 'employees');
      }
    })();
  }
  return seedPromise;
}

export async function syncCorporateDirectoryToFirestore(): Promise<number> {
  const res = await upsertEmployees(CORPORATE_EMPLOYEES);
  seedPromise = Promise.resolve();
  return res.importedCount;
}

export interface EmployeeInput {
  empNo: string;
  nameTh: string;
  department?: string;
  division?: string;
  position?: string;
  role?: string;
  email?: string | null;
}

function docToEmployee(
  id: string,
  data: Record<string, any>
): EmployeeDirectoryRecord {
  const empNo = String(data.empNo || id);
  const seedEmail = CORPORATE_EMAIL_BY_EMP.get(empNo.toUpperCase()) ?? null;
  return {
    id,
    empNo,
    nameTh: String(data.nameTh || ''),
    department: String(data.department || ''),
    division: String(data.division || ''),
    position: String(data.position || ''),
    role: String(data.role || 'employee'),
    email: data.email ?? seedEmail,
    lineUserId: data.lineUserId ?? null,
    lineDisplayName: data.lineDisplayName ?? null,
    linePictureUrl: data.linePictureUrl ?? null,
    lineLinkedAt: data.lineLinkedAt ?? null,
    createdAt: String(data.createdAt || ''),
  };
}

export async function listEmployees(): Promise<EmployeeDirectoryRecord[]> {
  await ensureInitialEmployeesSeeded();
  try {
    const snap = await getDocs(collection(db, 'employees'));
    const list: EmployeeDirectoryRecord[] = snap.docs.map((d) =>
      docToEmployee(d.id, d.data())
    );
    return list.sort((a, b) => a.empNo.localeCompare(b.empNo));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'employees');
  }
}

export async function findEmployeeByCode(
  empNo: string
): Promise<EmployeeDirectoryRecord | null> {
  await ensureInitialEmployeesSeeded();
  const code = empNo.trim().toUpperCase().replace(/[^A-Z0-9_:-]/g, '');
  if (!code) return null;

  try {
    const ref = doc(db, 'employees', code);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return docToEmployee(snap.id, snap.data());
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `employees/${code}`);
  }
}

const EMAIL_LOGIN_ALIASES: Record<string, string> = {
  'akekarin.s@suminoaapico.com': 'akkerin.s@suminoaapico.com',
  'yenrudee.b@suminoaapico.com': 'yenrude.b@suminoaapico.com',
  'calibration@suminoaapico.com': 'calibation@suminoaapico.com',
};

export function normalizeLookupEmail(raw: string): string {
  const clean = String(raw || '').trim().toLowerCase();
  return EMAIL_LOGIN_ALIASES[clean] || clean;
}

export async function findEmployeesByEmail(
  emailInput: string
): Promise<EmployeeDirectoryRecord[]> {
  const normalized = normalizeLookupEmail(emailInput);
  if (!normalized || !normalized.includes('@')) return [];

  await ensureInitialEmployeesSeeded();

  try {
    const allEmployees = await listEmployees();
    const matched = allEmployees.filter((emp) => {
      const empMail = normalizeLookupEmail(String(emp.email || ''));
      return empMail === normalized;
    });
    if (matched.length > 0) {
      return matched;
    }
  } catch {
    // fallback to static seed if list fails
  }

  return CORPORATE_EMPLOYEES.filter(
    (s) => normalizeLookupEmail(s.email || '') === normalized
  ).map((s) => ({
    id: s.empNo,
    empNo: s.empNo,
    nameTh: s.nameTh,
    department: s.department,
    division: s.division,
    position: s.position,
    role: s.role,
    email: s.email ?? null,
    lineUserId: null,
    lineDisplayName: null,
    linePictureUrl: null,
    lineLinkedAt: null,
    createdAt: '',
  }));
}

export async function upsertEmployees(
  items: EmployeeInput[]
): Promise<{ importedCount: number; records: EmployeeDirectoryRecord[] }> {
  const cleaned = items
    .map((item) => {
      const empNo = String(item.empNo || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_:-]/g, '')
        .slice(0, 32);
      const nameTh = clampString(item.nameTh, 200);
      const department = clampString(item.department, 120);
      const division = clampString(item.division, 120);
      const position = clampString(item.position, 120);
      const deptFull = division ? `${department} (${division})` : department;
      const email =
        String(item.email || '').trim() ||
        CORPORATE_EMAIL_BY_EMP.get(empNo) ||
        '';
      const role = resolveRoleFromPosition(position, item.role, deptFull, {
        empNo,
        email,
      });
      return {
        empNo,
        nameTh,
        department,
        division,
        position,
        role,
        email: email ? clampString(email, 200) : null,
      };
    })
    .filter((item) => item.empNo.length > 0 && item.nameTh.length > 0);

  if (cleaned.length === 0) {
    return { importedCount: 0, records: [] };
  }

  try {
    const existingSnap = await getDocs(collection(db, 'employees'));
    const existingMap = new Map<string, Record<string, any>>();
    existingSnap.forEach((d) => {
      existingMap.set(d.id, d.data() || {});
    });

    const nowIso = new Date().toISOString();
    const records: EmployeeDirectoryRecord[] = [];

    for (const row of cleaned) {
      const prev = existingMap.get(row.empNo);
      const createdAt =
        typeof prev?.createdAt === 'string' && prev.createdAt
          ? prev.createdAt
          : nowIso;
      const resolvedEmail = row.email || prev?.email || null;
      const payload: Record<string, any> = {
        empNo: row.empNo,
        nameTh: row.nameTh,
        department: row.department,
        division: row.division,
        position: row.position,
        role: row.role,
        createdAt,
      };
      if (resolvedEmail) payload.email = resolvedEmail;
      if (prev?.lineUserId) payload.lineUserId = prev.lineUserId;
      if (prev?.lineDisplayName) payload.lineDisplayName = prev.lineDisplayName;
      if (prev?.linePictureUrl) payload.linePictureUrl = prev.linePictureUrl;
      if (prev?.lineLinkedAt) payload.lineLinkedAt = prev.lineLinkedAt;

      await setDoc(doc(db, 'employees', row.empNo), payload);
      records.push(docToEmployee(row.empNo, payload));
    }

    return { importedCount: records.length, records };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'employees');
  }
}

export async function deleteEmployee(empNo: string): Promise<void> {
  const safeId = empNo.trim().toUpperCase();
  try {
    await deleteDoc(doc(db, 'employees', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `employees/${safeId}`);
  }
}

function docToAppUser(data: Record<string, any>, fallbackUid: string): AppUser {
  return {
    uid: String(data.uid || fallbackUid),
    name: String(data.name || ''),
    email: String(data.email || ''),
    employeeCode: String(data.employeeCode || ''),
    position: String(data.position || ''),
    department: String(data.department || ''),
    role: (data.role as UserRole) || 'employee',
    signatureUrl: data.signatureUrl ?? null,
    lineUserId: data.lineUserId ?? null,
    lineDisplayName: data.lineDisplayName ?? null,
    linePictureUrl: data.linePictureUrl ?? null,
    lineLinkedAt: data.lineLinkedAt ?? null,
    createdAt: String(data.createdAt || ''),
  };
}

async function resolveHydratedSignature(
  uid: string,
  employeeCode: string | null | undefined,
  currentSig: string | null | undefined
): Promise<string | null> {
  if (currentSig) {
    cacheSignatureLocal(uid, currentSig, employeeCode);
    return currentSig;
  }
  const cleanCode = String(employeeCode || '').trim().toUpperCase();
  if (cleanCode) {
    try {
      const empSnap = await getDoc(doc(db, 'users', `emp:${cleanCode}`));
      const empSig = empSnap.exists() ? empSnap.data()?.signatureUrl : null;
      if (empSig) {
        cacheSignatureLocal(uid, empSig, cleanCode);
        return empSig;
      }
      // Also check any other user doc carrying the same employeeCode
      const q = query(
        collection(db, 'users'),
        where('employeeCode', '==', cleanCode)
      );
      const qSnap = await getDocs(q);
      for (const d of qSnap.docs) {
        const s = d.data()?.signatureUrl;
        if (s) {
          cacheSignatureLocal(uid, s, cleanCode);
          return s;
        }
      }
      // Recover from any past request submitted by this employeeCode
      const reqByCodeSnap = await getDocs(
        query(
          collection(db, 'requests'),
          where('requesterEmployeeCode', '==', cleanCode),
          limit(5)
        )
      );
      for (const d of reqByCodeSnap.docs) {
        const s = d.data()?.requesterSignatureUrl;
        if (s) {
          cacheSignatureLocal(uid, s, cleanCode);
          return s;
        }
      }
    } catch {
      // ignore fallback lookup errors
    }
  }
  if (uid) {
    try {
      const reqByUidSnap = await getDocs(
        query(
          collection(db, 'requests'),
          where('requesterUid', '==', uid),
          limit(5)
        )
      );
      for (const d of reqByUidSnap.docs) {
        const s = d.data()?.requesterSignatureUrl;
        if (s) {
          cacheSignatureLocal(uid, s, cleanCode);
          return s;
        }
      }
    } catch {
      // ignore fallback lookup errors
    }
  }
  return readCachedSignatureLocal(uid, cleanCode);
}

export async function getUserProfile(uid: string): Promise<AppUser | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const user = docToAppUser(snap.data(), snap.id);
    const hydratedSig = await resolveHydratedSignature(
      user.uid,
      user.employeeCode,
      user.signatureUrl
    );
    if (hydratedSig && !user.signatureUrl) {
      user.signatureUrl = hydratedSig;
      void setDoc(
        doc(db, 'users', user.uid),
        { ...snap.data(), signatureUrl: hydratedSig },
        { merge: true }
      ).catch(() => {});
    }
    // Sync super admin vs manager identities (e.g. only SAT0417 / admin.it@suminoaapico.com is admin)
    const expectedRole = resolveRoleFromPosition(
      user.position,
      user.role,
      user.department,
      { uid: user.uid, employeeCode: user.employeeCode, email: user.email }
    );
    if (
      (expectedRole === 'admin' && user.role !== 'admin') ||
      (user.role === 'admin' && expectedRole !== 'admin')
    ) {
      user.role = expectedRole;
      const preferredEmail = resolvePreferredCorporateEmail(
        null,
        user.email,
        user.employeeCode
      );
      if (preferredEmail && preferredEmail !== user.email) {
        user.email = preferredEmail;
      }
      void setDoc(
        doc(db, 'users', user.uid),
        { ...snap.data(), role: expectedRole, email: user.email },
        { merge: true }
      ).catch(() => {});
    }
    // Hydrate LINE fields from employee record if user doc lacks them
    if (!user.lineUserId && user.employeeCode) {
      try {
        const emp = await findEmployeeByCode(user.employeeCode);
        if (emp?.lineUserId) {
          user.lineUserId = emp.lineUserId;
          user.lineDisplayName = emp.lineDisplayName ?? null;
          user.linePictureUrl = emp.linePictureUrl ?? null;
          user.lineLinkedAt = emp.lineLinkedAt ?? null;
        }
      } catch {
        // ignore
      }
    }
    return user;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function loginOrSyncEmployeeUser(
  emp: EmployeeDirectoryRecord
): Promise<AppUser> {
  const normalizedCode = emp.empNo.trim().toUpperCase();
  const empUid = `emp:${normalizedCode}`;
  const deptLabel = emp.division
    ? `${emp.department} (${emp.division})`
    : emp.department || 'ทั่วไป';
  const resolvedRole = resolveRoleFromPosition(
    emp.position,
    emp.role,
    deptLabel,
    { employeeCode: normalizedCode, empNo: normalizedCode, email: emp.email }
  );

  try {
    const userRef = doc(db, 'users', empUid);
    const existingSnap = await getDoc(userRef);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    const nowIso = new Date().toISOString();

    const recoveredSig = await resolveHydratedSignature(
      empUid,
      normalizedCode,
      existingData?.signatureUrl ?? null
    );

    const payload: Record<string, any> = {
      uid: empUid,
      name: clampString(emp.nameTh, 200),
      email: clampString(
        resolvePreferredCorporateEmail(
          emp.email,
          existingData?.email,
          normalizedCode
        ),
        200
      ),
      employeeCode: clampString(normalizedCode, 32),
      position: clampString(emp.position, 120),
      department: clampString(deptLabel, 120),
      role: resolvedRole,
      createdAt: String(existingData?.createdAt || nowIso),
    };
    if (recoveredSig) {
      payload.signatureUrl = recoveredSig;
    }
    const lineUserId = existingData?.lineUserId || emp.lineUserId || null;
    const lineDisplayName =
      existingData?.lineDisplayName || emp.lineDisplayName || null;
    const linePictureUrl =
      existingData?.linePictureUrl || emp.linePictureUrl || null;
    const lineLinkedAt = existingData?.lineLinkedAt || emp.lineLinkedAt || null;

    if (lineUserId) {
      payload.lineUserId = lineUserId;
      payload.lineDisplayName = lineDisplayName;
      payload.linePictureUrl = linePictureUrl;
      payload.lineLinkedAt = lineLinkedAt;
    }

    await setDoc(userRef, payload);
    return docToAppUser(payload, empUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${empUid}`);
  }
}

export async function getOrCreateFirebaseUser(
  fbUser: FirebaseUser
): Promise<AppUser> {
  const uid = fbUser.uid;
  const email = clampString(fbUser.email || '', 200);
  const displayName = clampString(
    fbUser.displayName || email.split('@')[0] || 'พนักงาน',
    200
  );
  const emailLower = normalizeLookupEmail(email);
  const isSat0417Email = emailLower === 'admin.it@suminoaapico.com';
  const isAdminEmail =
    emailLower === 'it.sumino.apico@gmail.com' ||
    isSat0417Email ||
    /^admin(\.|_|-|$)/i.test(email.split('@')[0] || '');

  const matchedCorporateList = emailLower
    ? await findEmployeesByEmail(emailLower).catch(() => [])
    : [];
  const matchedCorporate =
    matchedCorporateList.find((m) => m.empNo === 'SAT0394') ||
    matchedCorporateList[0] ||
    null;

  try {
    const userRef = doc(db, 'users', uid);
    const existingSnap = await getDoc(userRef);
    const nowIso = new Date().toISOString();

    if (existingSnap.exists()) {
      const current = existingSnap.data();
      const empCode = clampString(
        current.employeeCode ||
          matchedCorporate?.empNo ||
          (isSat0417Email ? 'SAT0417' : ''),
        32
      );
      const deptFromCorporate = matchedCorporate
        ? matchedCorporate.division
          ? `${matchedCorporate.department} (${matchedCorporate.division})`
          : matchedCorporate.department
        : '';
      const resolvedPos = clampString(
        current.position ||
          matchedCorporate?.position ||
          (isSat0417Email ? 'IT Officer' : 'พนักงาน'),
        120
      );
      const resolvedDept = clampString(
        current.department ||
          deptFromCorporate ||
          (isSat0417Email
            ? 'Administration (HR/GA)'
            : 'ฝ่ายทรัพยากรบุคคลและธุรการ'),
        120
      );
      const posRole = resolveRoleFromPosition(
        resolvedPos,
        current.role || matchedCorporate?.role,
        resolvedDept,
        { uid, employeeCode: empCode, email }
      );
      const nextRole: UserRole =
        posRole === 'admin' || isAdminEmail ? 'admin' : posRole;
      const recoveredSig = await resolveHydratedSignature(
        uid,
        empCode,
        current.signatureUrl ?? null
      );

      const payload: Record<string, any> = {
        uid,
        name: clampString(
          current.name ||
            matchedCorporate?.nameTh ||
            (isSat0417Email ? 'นายกิตติ์ธนา คำมูล' : displayName),
          200
        ),
        email,
        employeeCode: empCode,
        position: resolvedPos,
        department: resolvedDept,
        role:
          posRole === 'admin' ||
          posRole === 'dept_head' ||
          posRole === 'hr' ||
          posRole === 'manager' ||
          isAdminEmail
            ? nextRole
            : (current.role as UserRole) || 'employee',
        createdAt: String(current.createdAt || nowIso),
      };
      if (recoveredSig) {
        payload.signatureUrl = recoveredSig;
      }
      const lineUserId = current.lineUserId || matchedCorporate?.lineUserId || null;
      if (lineUserId) {
        payload.lineUserId = lineUserId;
        payload.lineDisplayName =
          current.lineDisplayName ?? matchedCorporate?.lineDisplayName ?? null;
        payload.linePictureUrl =
          current.linePictureUrl ?? matchedCorporate?.linePictureUrl ?? null;
        payload.lineLinkedAt =
          current.lineLinkedAt ?? matchedCorporate?.lineLinkedAt ?? null;
      }

      await setDoc(userRef, payload);
      return docToAppUser(payload, uid);
    }

    const usersSnap = await getDocs(collection(db, 'users'));
    const isFirstUser = usersSnap.empty;
    const seedEmp =
      matchedCorporate ||
      (isSat0417Email
        ? await findEmployeeByCode('SAT0417').catch(() => null)
        : null);
    const defaultEmpCode = seedEmp?.empNo || (isSat0417Email ? 'SAT0417' : '');
    const defaultDept = seedEmp
      ? seedEmp.division
        ? `${seedEmp.department} (${seedEmp.division})`
        : seedEmp.department
      : isSat0417Email
      ? 'Administration (HR/GA)'
      : 'ฝ่ายทรัพยากรบุคคลและธุรการ';
    const defaultPosition =
      seedEmp?.position ||
      (isSat0417Email
        ? 'IT Officer'
        : isFirstUser || isAdminEmail
        ? 'Administrator'
        : 'พนักงาน');
    const defaultRole: UserRole =
      isFirstUser || isAdminEmail
        ? 'admin'
        : resolveRoleFromPosition(defaultPosition, seedEmp?.role, defaultDept, {
            uid,
            employeeCode: defaultEmpCode,
            email,
          });
    const recoveredSig =
      (await resolveHydratedSignature(uid, defaultEmpCode, null)) ||
      readCachedSignatureLocal(uid, defaultEmpCode);

    const payload: Record<string, any> = {
      uid,
      name: clampString(
        seedEmp?.nameTh ||
          (isSat0417Email ? 'นายกิตติ์ธนา คำมูล' : displayName),
        200
      ),
      email,
      employeeCode: defaultEmpCode,
      position: clampString(defaultPosition, 120),
      department: clampString(defaultDept, 120),
      role: defaultRole,
      createdAt: nowIso,
    };
    if (recoveredSig) {
      payload.signatureUrl = recoveredSig;
    }
    if (seedEmp?.lineUserId) {
      payload.lineUserId = seedEmp.lineUserId;
      payload.lineDisplayName = seedEmp.lineDisplayName ?? null;
      payload.linePictureUrl = seedEmp.linePictureUrl ?? null;
      payload.lineLinkedAt = seedEmp.lineLinkedAt ?? null;
    }

    await setDoc(userRef, payload);
    return docToAppUser(payload, uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  data: {
    name?: string;
    employeeCode?: string;
    position?: string;
    department?: string;
    signatureUrl?: string | null;
    role?: UserRole;
    lineUserId?: string | null;
    lineDisplayName?: string | null;
    linePictureUrl?: string | null;
    lineLinkedAt?: string | null;
  }
): Promise<AppUser> {
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      throw new Error('ไม่พบข้อมูลผู้ใช้งาน');
    }
    const existing = snap.data();

    let nextName =
      typeof data.name === 'string' && data.name.trim()
        ? clampString(data.name, 200)
        : String(existing.name || 'พนักงาน');
    let nextCode =
      typeof data.employeeCode === 'string'
        ? data.employeeCode.trim().toUpperCase().slice(0, 32)
        : String(existing.employeeCode || '');
    let nextPosition =
      typeof data.position === 'string'
        ? clampString(data.position, 120)
        : String(existing.position || '');
    let nextDepartment =
      typeof data.department === 'string' && data.department.trim()
        ? clampString(data.department, 120)
        : String(existing.department || '');
    let nextRole: UserRole = (existing.role as UserRole) || 'employee';

    let empLineData: {
      lineUserId?: string | null;
      lineDisplayName?: string | null;
      linePictureUrl?: string | null;
      lineLinkedAt?: string | null;
    } | null = null;

    if (typeof data.employeeCode === 'string' && nextCode) {
      const emp = await findEmployeeByCode(nextCode);
      if (emp) {
        const deptLabel = emp.division
          ? `${emp.department} (${emp.division})`
          : emp.department;
        if (!data.name?.trim()) nextName = clampString(emp.nameTh, 200);
        if (!data.position?.trim())
          nextPosition = clampString(emp.position, 120);
        if (!data.department?.trim())
          nextDepartment = clampString(deptLabel, 120);
        if (!data.role) {
          nextRole = resolveRoleFromPosition(emp.position, emp.role, deptLabel, {
            empNo: emp.empNo,
            employeeCode: emp.empNo,
            email: emp.email,
          });
        }
        if (emp.lineUserId) {
          empLineData = {
            lineUserId: emp.lineUserId,
            lineDisplayName: emp.lineDisplayName ?? null,
            linePictureUrl: emp.linePictureUrl ?? null,
            lineLinkedAt: emp.lineLinkedAt ?? null,
          };
        }
      }
    }

    if (data.position || data.department || nextCode) {
      const posRole = resolveRoleFromPosition(
        nextPosition,
        undefined,
        nextDepartment,
        { uid, employeeCode: nextCode, email: existing.email }
      );
      if (posRole === 'admin') {
        nextRole = 'admin';
      } else if ((posRole === 'dept_head' || posRole === 'hr') && !data.role) {
        nextRole = posRole;
      }
    }

    if (data.role) {
      nextRole = data.role;
    }

    const nextSig =
      data.signatureUrl !== undefined
        ? validateSignatureSize(data.signatureUrl)
        : (existing.signatureUrl ?? null);

    const payload: Record<string, any> = {
      uid: String(existing.uid || uid),
      name: nextName,
      email: clampString(
        resolvePreferredCorporateEmail(null, existing.email, nextCode),
        200
      ),
      employeeCode: nextCode,
      position: nextPosition,
      department: nextDepartment,
      role: nextRole,
      createdAt: String(existing.createdAt || new Date().toISOString()),
    };
    if (nextSig) {
      payload.signatureUrl = nextSig;
    } else {
      payload.signatureUrl = null;
    }

    const resolvedLineUserId =
      data.lineUserId !== undefined
        ? data.lineUserId
          ? clampString(data.lineUserId, 64)
          : null
        : existing.lineUserId || empLineData?.lineUserId || null;

    if (resolvedLineUserId) {
      payload.lineUserId = resolvedLineUserId;
      payload.lineDisplayName = clampString(
        data.lineDisplayName ??
          existing.lineDisplayName ??
          empLineData?.lineDisplayName ??
          'LINE User',
        120
      );
      payload.linePictureUrl =
        data.linePictureUrl ??
        existing.linePictureUrl ??
        empLineData?.linePictureUrl ??
        null;
      payload.lineLinkedAt =
        data.lineLinkedAt ??
        existing.lineLinkedAt ??
        empLineData?.lineLinkedAt ??
        new Date().toISOString();
    } else if (data.lineUserId === null) {
      payload.lineUserId = null;
      payload.lineDisplayName = null;
      payload.linePictureUrl = null;
      payload.lineLinkedAt = null;
    }

    await setDoc(userRef, payload);
    cacheSignatureLocal(uid, nextSig, nextCode);

    // Sync LINE ID to employees/{nextCode} & users/emp:{nextCode} if bound
    if (nextCode && payload.lineUserId) {
      try {
        await adminUpdateEmployeeLineId(
          nextCode,
          String(payload.lineUserId),
          payload.lineDisplayName || undefined
        );
      } catch {
        // non-fatal sync warning
      }
    }

    // Cross-sync signature across all profile docs for the same employeeCode
    if (data.signatureUrl !== undefined && nextCode) {
      try {
        const empUid = `emp:${nextCode}`;
        if (uid !== empUid) {
          const empUserRef = doc(db, 'users', empUid);
          const empUserSnap = await getDoc(empUserRef);
          if (empUserSnap.exists()) {
            await setDoc(empUserRef, {
              ...empUserSnap.data(),
              signatureUrl: nextSig,
            });
          } else if (nextSig) {
            const emp = await findEmployeeByCode(nextCode);
            if (emp) {
              const deptLabel = emp.division
                ? `${emp.department} (${emp.division})`
                : emp.department || 'ทั่วไป';
              await setDoc(empUserRef, {
                uid: empUid,
                name: clampString(emp.nameTh || nextName, 200),
                email: clampString(
                  resolvePreferredCorporateEmail(emp.email, payload.email, nextCode),
                  200
                ),
                employeeCode: nextCode,
                position: clampString(emp.position || nextPosition, 120),
                department: clampString(deptLabel, 120),
                role: resolveRoleFromPosition(emp.position, emp.role, deptLabel, {
                  empNo: nextCode,
                  employeeCode: nextCode,
                  email: emp.email,
                }),
                signatureUrl: nextSig,
                createdAt: new Date().toISOString(),
              });
            }
          }
        }
        const linkedSnap = await getDocs(
          query(collection(db, 'users'), where('employeeCode', '==', nextCode))
        );
        for (const linkedDoc of linkedSnap.docs) {
          if (linkedDoc.id !== uid) {
            await setDoc(doc(db, 'users', linkedDoc.id), {
              ...linkedDoc.data(),
              signatureUrl: nextSig,
            });
          }
        }
      } catch {
        // non-fatal cross-sync warning
      }
    }

    return docToAppUser(payload, uid);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('ขนาดไฟล์')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function saveUserSignature(
  uid: string,
  signatureUrl: string | null
): Promise<AppUser> {
  return updateUserProfile(uid, { signatureUrl });
}

export interface LineProfilePayload {
  lineUserId: string;
  displayName: string;
  pictureUrl?: string | null;
}

export async function findByLineUserId(lineUserId: string): Promise<{
  employee: EmployeeDirectoryRecord | null;
  user: AppUser | null;
}> {
  const cleanLineId = clampString(lineUserId, 64);
  if (!cleanLineId) return { employee: null, user: null };

  await ensureInitialEmployeesSeeded();

  let matchedEmployee: EmployeeDirectoryRecord | null = null;
  let matchedUser: AppUser | null = null;

  try {
    const empSnap = await getDocs(
      query(collection(db, 'employees'), where('lineUserId', '==', cleanLineId))
    );
    if (!empSnap.empty) {
      const first = empSnap.docs[0];
      matchedEmployee = docToEmployee(first.id, first.data());
    }
  } catch {
    // ignore
  }

  try {
    const userSnap = await getDocs(
      query(collection(db, 'users'), where('lineUserId', '==', cleanLineId))
    );
    if (!userSnap.empty) {
      const first = userSnap.docs[0];
      matchedUser = docToAppUser(first.data(), first.id);
    }
  } catch {
    // ignore
  }

  if (!matchedEmployee && matchedUser?.employeeCode) {
    matchedEmployee = await findEmployeeByCode(matchedUser.employeeCode);
  }

  if (matchedEmployee && !matchedUser) {
    matchedUser = await getUserProfile(`emp:${matchedEmployee.empNo}`);
  }

  return { employee: matchedEmployee, user: matchedUser };
}

export async function linkLineAccountToEmployee(
  empNo: string,
  lineProfile: LineProfilePayload,
  alsoSyncUid?: string | null
): Promise<{ employee: EmployeeDirectoryRecord; user: AppUser }> {
  const code = empNo.trim().toUpperCase().replace(/[^A-Z0-9_:-]/g, '');
  const cleanLineId = clampString(lineProfile.lineUserId, 64);
  if (!code || !cleanLineId) {
    throw new Error('ข้อมูลรหัสพนักงานหรือ LINE ID ไม่ครบถ้วน');
  }

  const emp = await findEmployeeByCode(code);
  if (!emp) {
    throw new Error(
      `ไม่พบรหัสพนักงาน ${code} ในฐานข้อมูล กรุณาตรวจสอบรหัสพนักงานให้ถูกต้อง`
    );
  }

  const nowIso = new Date().toISOString();
  const lineFields = {
    lineUserId: cleanLineId,
    lineDisplayName: clampString(lineProfile.displayName || 'LINE User', 120),
    linePictureUrl: lineProfile.pictureUrl
      ? clampString(lineProfile.pictureUrl, 500)
      : null,
    lineLinkedAt: nowIso,
  };

  try {
    const empRef = doc(db, 'employees', emp.empNo);
    const empSnap = await getDoc(empRef);
    const empRaw = empSnap.exists() ? empSnap.data() : {};
    const updatedEmpPayload: Record<string, any> = {
      empNo: emp.empNo,
      nameTh: clampString(empRaw.nameTh || emp.nameTh, 200),
      department: clampString(empRaw.department || emp.department, 120),
      division: clampString(empRaw.division || emp.division, 120),
      position: clampString(empRaw.position || emp.position, 120),
      role: String(empRaw.role || emp.role || 'employee'),
      createdAt: String(empRaw.createdAt || emp.createdAt || nowIso),
      ...lineFields,
    };
    const empCorporateEmail =
      emp.email || empRaw.email || CORPORATE_EMAIL_BY_EMP.get(emp.empNo) || null;
    if (empCorporateEmail) {
      updatedEmpPayload.email = clampString(empCorporateEmail, 200);
    }
    await setDoc(empRef, updatedEmpPayload);

    const updatedEmp = docToEmployee(emp.empNo, updatedEmpPayload);

    const empUid = `emp:${emp.empNo}`;
    const userRef = doc(db, 'users', empUid);
    const existingUserSnap = await getDoc(userRef);
    const existingUserRaw = existingUserSnap.exists()
      ? existingUserSnap.data()
      : null;
    const deptLabel = updatedEmp.division
      ? `${updatedEmp.department} (${updatedEmp.division})`
      : updatedEmp.department || 'ทั่วไป';
    const resolvedRole = resolveRoleFromPosition(
      updatedEmp.position,
      updatedEmp.role,
      deptLabel,
      {
        employeeCode: emp.empNo,
        empNo: emp.empNo,
        email: updatedEmp.email,
      }
    );
    const recoveredSig = await resolveHydratedSignature(
      empUid,
      emp.empNo,
      existingUserRaw?.signatureUrl ?? null
    );

    const empUserPayload: Record<string, any> = {
      uid: empUid,
      name: clampString(updatedEmp.nameTh, 200),
      email: clampString(
        resolvePreferredCorporateEmail(
          updatedEmp.email,
          existingUserRaw?.email,
          emp.empNo
        ),
        200
      ),
      employeeCode: emp.empNo,
      position: clampString(updatedEmp.position, 120),
      department: clampString(deptLabel, 120),
      role: resolvedRole,
      createdAt: String(existingUserRaw?.createdAt || nowIso),
      ...lineFields,
    };
    if (recoveredSig) {
      empUserPayload.signatureUrl = recoveredSig;
    }

    await setDoc(userRef, empUserPayload);

    let activeUser = docToAppUser(empUserPayload, empUid);

    if (alsoSyncUid && alsoSyncUid !== empUid) {
      const altRef = doc(db, 'users', alsoSyncUid);
      const altSnap = await getDoc(altRef);
      if (altSnap.exists()) {
        const altRaw = altSnap.data();
        const altSig =
          altRaw.signatureUrl ?? recoveredSig ?? null;
        const altPayload: Record<string, any> = {
          uid: String(altRaw.uid || alsoSyncUid),
          name: clampString(altRaw.name || updatedEmp.nameTh, 200),
          email: clampString(altRaw.email || '', 200),
          employeeCode: emp.empNo,
          position: clampString(updatedEmp.position, 120),
          department: clampString(deptLabel, 120),
          role:
            isSuperAdminIdentity({
              uid: altRaw.uid || alsoSyncUid,
              employeeCode: emp.empNo,
              email: altRaw.email,
              position: updatedEmp.position,
            })
              ? 'admin'
              : resolvedRole,
          createdAt: String(altRaw.createdAt || nowIso),
          ...lineFields,
        };
        if (altSig) {
          altPayload.signatureUrl = altSig;
        }
        await setDoc(altRef, altPayload);
        activeUser = docToAppUser(altPayload, alsoSyncUid);
      }
    }

    return { employee: updatedEmp, user: activeUser };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `employees/${code}`);
  }
}

export async function unlinkLineAccount(
  uid: string,
  employeeCode?: string | null
): Promise<void> {
  const clearLine = {
    lineUserId: null,
    lineDisplayName: null,
    linePictureUrl: null,
    lineLinkedAt: null,
  };
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await setDoc(userRef, { ...snap.data(), ...clearLine });
    }
    const code = String(employeeCode || '').trim().toUpperCase();
    if (code) {
      const empUid = `emp:${code}`;
      if (empUid !== uid) {
        const empUserSnap = await getDoc(doc(db, 'users', empUid));
        if (empUserSnap.exists()) {
          await setDoc(doc(db, 'users', empUid), {
            ...empUserSnap.data(),
            ...clearLine,
          });
        }
      }
      const empRef = doc(db, 'employees', code);
      const empSnap = await getDoc(empRef);
      if (empSnap.exists()) {
        await setDoc(empRef, { ...empSnap.data(), ...clearLine });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminUpdateEmployeeLineId(
  empNo: string,
  lineUserId: string | null,
  lineDisplayName?: string | null
): Promise<EmployeeDirectoryRecord> {
  const code = empNo.trim().toUpperCase().replace(/[^A-Z0-9_:-]/g, '');
  if (!code) {
    throw new Error('กรุณาระบุรหัสพนักงาน');
  }
  const cleanLineId = lineUserId ? clampString(lineUserId.trim(), 64) : null;
  if (cleanLineId && !/^U[0-9a-f]{32}$/i.test(cleanLineId)) {
    throw new Error(
      'รูปแบบ LINE User ID ไม่ถูกต้อง (ต้องขึ้นต้นด้วย U ตามด้วยตัวอักษร/ตัวเลข 32 ตัว เช่น Ucfd062f...)'
    );
  }

  const emp = await findEmployeeByCode(code);
  if (!emp) {
    throw new Error(`ไม่พบรหัสพนักงาน ${code} ในฐานข้อมูล`);
  }

  const nowIso = new Date().toISOString();
  const linePatch = cleanLineId
    ? {
        lineUserId: cleanLineId,
        lineDisplayName: clampString(
          lineDisplayName?.trim() || emp.lineDisplayName || emp.nameTh,
          120
        ),
        linePictureUrl: emp.linePictureUrl ?? null,
        lineLinkedAt: emp.lineLinkedAt || nowIso,
      }
    : {
        lineUserId: null,
        lineDisplayName: null,
        linePictureUrl: null,
        lineLinkedAt: null,
      };

  try {
    const empRef = doc(db, 'employees', emp.empNo);
    const empSnap = await getDoc(empRef);
    const empRaw = empSnap.exists() ? empSnap.data() : {};
    const deptLabel = emp.division
      ? `${emp.department} (${emp.division})`
      : emp.department || 'ทั่วไป';
    const resolvedRole = resolveRoleFromPosition(
      emp.position,
      empRaw.role || emp.role,
      deptLabel,
      { employeeCode: emp.empNo, empNo: emp.empNo, email: emp.email }
    );
    const resolvedEmail = resolvePreferredCorporateEmail(
      emp.email || empRaw.email,
      null,
      emp.empNo
    );

    const empPayload: Record<string, any> = {
      empNo: emp.empNo,
      nameTh: clampString(empRaw.nameTh || emp.nameTh, 200),
      department: clampString(empRaw.department || emp.department, 120),
      division: clampString(empRaw.division || emp.division, 120),
      position: clampString(empRaw.position || emp.position, 120),
      role: resolvedRole,
      createdAt: String(empRaw.createdAt || emp.createdAt || nowIso),
      ...linePatch,
    };
    if (resolvedEmail && !resolvedEmail.endsWith('.local')) {
      empPayload.email = clampString(resolvedEmail, 200);
    }
    await setDoc(empRef, empPayload);

    const empUid = `emp:${emp.empNo}`;
    const userRef = doc(db, 'users', empUid);
    const userSnap = await getDoc(userRef);
    const existingUser = userSnap.exists() ? userSnap.data() : null;
    const userPayload: Record<string, any> = {
      uid: empUid,
      name: clampString(existingUser?.name || emp.nameTh, 200),
      email: clampString(
        resolvePreferredCorporateEmail(
          resolvedEmail,
          existingUser?.email,
          emp.empNo
        ),
        200
      ),
      employeeCode: emp.empNo,
      position: clampString(emp.position, 120),
      department: clampString(deptLabel, 120),
      role: resolvedRole,
      createdAt: String(existingUser?.createdAt || nowIso),
      ...linePatch,
    };
    if (existingUser?.signatureUrl) {
      userPayload.signatureUrl = existingUser.signatureUrl;
    }
    await setDoc(userRef, userPayload);

    // Sync any other Firebase Auth user doc sharing the same employeeCode
    const linkedSnap = await getDocs(
      query(collection(db, 'users'), where('employeeCode', '==', emp.empNo))
    ).catch(() => null);
    if (linkedSnap) {
      for (const d of linkedSnap.docs) {
        if (d.id === empUid) continue;
        const raw = d.data();
        await setDoc(doc(db, 'users', d.id), {
          ...raw,
          role: isSuperAdminIdentity({
            uid: d.id,
            employeeCode: emp.empNo,
            email: raw.email,
            position: emp.position,
          })
            ? 'admin'
            : resolvedRole,
          ...linePatch,
        }).catch(() => {});
      }
    }

    return docToEmployee(emp.empNo, empPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `employees/${emp.empNo}`);
  }
}

export async function getAllUsers(): Promise<AppUser[]> {
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => docToAppUser(d.data(), d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

function docToRequest(id: string, data: Record<string, any>): DocumentRequest {
  return {
    id,
    docNumber: String(data.docNumber || ''),
    formType: data.formType as FormCode,
    requesterUid: String(data.requesterUid || ''),
    requesterEmployeeCode: data.requesterEmployeeCode ?? null,
    requesterName: String(data.requesterName || ''),
    requesterEmail: String(data.requesterEmail || ''),
    requesterDepartment: String(data.requesterDepartment || ''),
    formData: (data.formData as Record<string, any>) || {},
    deliveryMethod: (data.deliveryMethod as DeliveryMethod) || 'pdf',
    status: (data.status as RequestStatus) || 'pending_dept_head',
    requesterSignatureUrl: data.requesterSignatureUrl ?? null,
    deptHeadUid: data.deptHeadUid ?? null,
    deptHeadName: data.deptHeadName ?? null,
    deptHeadSignatureUrl: data.deptHeadSignatureUrl ?? null,
    deptHeadApprovedAt: data.deptHeadApprovedAt ?? null,
    hrUid: data.hrUid ?? null,
    hrName: data.hrName ?? null,
    hrSignatureUrl: data.hrSignatureUrl ?? null,
    hrApprovedAt: data.hrApprovedAt ?? null,
    managerUid: data.managerUid ?? null,
    managerName: data.managerName ?? null,
    managerSignatureUrl: data.managerSignatureUrl ?? null,
    managerApprovedAt: data.managerApprovedAt ?? null,
    receiptSignatureUrl: data.receiptSignatureUrl ?? null,
    receivedAt: data.receivedAt ?? null,
    rejectedBy: data.rejectedBy ?? null,
    rejectedReason: data.rejectedReason ?? null,
    rejectedAt: data.rejectedAt ?? null,
    itComment: data.itComment ?? null,
    itCommentBy: data.itCommentBy ?? null,
    itCommentAt: data.itCommentAt ?? null,
    createdAt: String(data.createdAt || ''),
    updatedAt: String(data.updatedAt || ''),
  };
}

export function subscribeRequestsForUser(
  user: AppUser,
  onData: (requests: DocumentRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'requests'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const visible = snapshot.docs
        .map((d) => docToRequest(d.id, d.data()))
        .filter((req) => canUserViewRequest(user, req));
      onData(visible);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'requests');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function listRequestsForUser(
  user: AppUser
): Promise<DocumentRequest[]> {
  try {
    const q = query(collection(db, 'requests'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToRequest(d.id, d.data()))
      .filter((req) => canUserViewRequest(user, req));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'requests');
  }
}

export async function getRequestDetail(
  id: string,
  user: AppUser
): Promise<{
  request: DocumentRequest;
  logs: ApprovalLog[];
  notifications: EmailNotification[];
} | null> {
  try {
    const reqSnap = await getDoc(doc(db, 'requests', id));
    if (!reqSnap.exists()) {
      return null;
    }

    const reqDoc = docToRequest(reqSnap.id, reqSnap.data());
    if (!canUserViewRequest(user, reqDoc)) {
      throw new Error('ไม่มีสิทธิ์เข้าถึงเอกสารนี้');
    }

    const logsQ = query(
      collection(db, 'requests', id, 'logs'),
      orderBy('createdAt', 'asc')
    );
    const logsSnap = await getDocs(logsQ);
    const logs: ApprovalLog[] = logsSnap.docs.map((d) => {
      const l = d.data();
      return {
        id: d.id,
        requestId: String(l.requestId || id),
        actorUid: String(l.actorUid || ''),
        actorName: String(l.actorName || ''),
        actorRole: String(l.actorRole || ''),
        action: String(l.action || ''),
        comment: l.comment ?? null,
        signatureUrl: l.signatureUrl ?? null,
        createdAt: String(l.createdAt || ''),
      };
    });

    const notifQ = query(
      collection(db, 'email_notifications'),
      where('requestId', '==', id)
    );
    const notifSnap = await getDocs(notifQ);
    const notifications: EmailNotification[] = notifSnap.docs
      .map((d) => {
        const n = d.data();
        return {
          id: d.id,
          requestId: String(n.requestId || id),
          docNumber: n.docNumber ?? null,
          requesterUid: n.requesterUid ?? null,
          requesterDepartment: n.requesterDepartment ?? null,
          recipientEmail: n.recipientEmail ?? null,
          recipientName: n.recipientName ?? null,
          actionUrl: n.actionUrl ?? null,
          stage: n.stage ?? null,
          subject: String(n.subject || ''),
          body: String(n.body || ''),
          status: String(n.status || 'sent'),
          sentAt: String(n.sentAt || ''),
        };
      })
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt));

    return {
      request: reqDoc,
      logs,
      notifications,
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'ไม่มีสิทธิ์เข้าถึงเอกสารนี้') {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `requests/${id}`);
  }
}

export interface EmailSubmitDispatchResult {
  attempted: boolean;
  sent: boolean;
  deliveryStatus: 'sent' | 'partial' | 'mailto_fallback' | 'failed';
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  acceptedEmails: string[];
  failedEmails: string[];
  recipientEmails: string[];
  message: string;
  errorCode?: string;
  mailtoHref?: string;
}

export async function createDocumentRequest(
  user: AppUser,
  payload: {
    formType: FormCode;
    formData: Record<string, any>;
    deliveryMethod: DeliveryMethod;
    signatureUrl: string;
    sendRequesterCopy?: boolean;
    requesterCopyEmail?: string;
  }
): Promise<DocumentRequest & { emailDispatchResult?: EmailSubmitDispatchResult }> {
  const sigUrl = validateSignatureSize(payload.signatureUrl);
  if (!sigUrl) {
    throw new Error('กรุณาลงลายมือชื่ออิเล็กทรอนิกส์ก่อนส่งคำร้อง');
  }

  const requestId = createId('req');
  const docNumber = generateDocNumber();
  const nowIso = new Date().toISOString();

  const rawFormName =
    payload.formType === 'F-HR-029'
      ? `${String(payload.formData.firstName || '').trim()} ${String(
          payload.formData.lastName || ''
        ).trim()}`.trim() || String(payload.formData.fullName || '').trim()
      : payload.formType === 'ADV-PCV'
      ? String(payload.formData.payTo || payload.formData.fullName || '').trim()
      : String(payload.formData.fullName || '').trim();
  const preferredEnglishName =
    extractEnglishName(rawFormName) ||
    rawFormName ||
    extractEnglishName(user.name) ||
    user.name;
  const resolvedName = clampString(preferredEnglishName, 200);
  const resolvedDept =
    typeof payload.formData.department === 'string' &&
    payload.formData.department.trim()
      ? clampString(payload.formData.department, 120)
      : clampString(user.department, 120);
  const resolvedEmpCode =
    typeof payload.formData.employeeCode === 'string' &&
    payload.formData.employeeCode.trim()
      ? payload.formData.employeeCode.trim().toUpperCase().slice(0, 32)
      : clampString(user.employeeCode, 32);
  const resolvedRequesterEmail = clampString(
    resolvePreferredCorporateEmail(
      typeof payload.formData.email === 'string' ? payload.formData.email : null,
      user.email,
      resolvedEmpCode
    ),
    200
  );

  const sanitizedFormData: Record<string, any> = sanitizeForFirestore({
    ...payload.formData,
    fullName: resolvedName,
    ...(payload.formType === 'ADV-PCV' ? { payTo: resolvedName } : {}),
    employeeCode: resolvedEmpCode,
    email: resolvedRequesterEmail,
  });

  const reqDocData = {
    docNumber,
    formType: payload.formType,
    requesterUid: clampString(user.uid, 128),
    requesterEmployeeCode: resolvedEmpCode || null,
    requesterName: resolvedName,
    requesterEmail: resolvedRequesterEmail,
    requesterDepartment: resolvedDept,
    formData: sanitizedFormData,
    deliveryMethod: payload.deliveryMethod || 'pdf',
    status: 'pending_dept_head' as const,
    requesterSignatureUrl: sigUrl,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'requests', requestId), reqDocData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `requests/${requestId}`);
  }

  const logId = createId('log');
  const logData = {
    requestId,
    actorUid: clampString(user.uid, 128),
    actorName: clampString(user.name, 200),
    actorRole: clampString(user.role, 40),
    action: 'submitted',
    comment: 'พนักงานยื่นคำร้องเอกสารเข้าสู่ระบบ',
    signatureUrl: sigUrl,
    createdAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'requests', requestId, 'logs', logId), logData);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `requests/${requestId}/logs/${logId}`
    );
  }

  const reqObj = docToRequest(requestId, reqDocData);

  const runSubmitEmails = async (): Promise<EmailSubmitDispatchResult> => {
    const tickedRecipients = Array.isArray(sanitizedFormData.notifyRecipients)
      ? (sanitizedFormData.notifyRecipients as Array<{
          email?: string;
          name?: string;
        }>)
      : [];
    const tickedEmails = Array.isArray(sanitizedFormData.notifyRecipientEmails)
      ? (sanitizedFormData.notifyRecipientEmails as string[])
      : [];
    const userCustomNote =
      typeof sanitizedFormData.notifyCustomNote === 'string' &&
      sanitizedFormData.notifyCustomNote.trim()
        ? sanitizedFormData.notifyCustomNote.trim()
        : undefined;

    const acceptedSet = new Set<string>();
    const failedSet = new Set<string>();
    const intendedSet = new Set<string>();
    let configured = false;
    let provider: 'resend' | 'smtp' | 'none' = 'none';
    let lastErrorMessage = '';
    let lastErrorCode: string | undefined;
    let fallbackMailtoHref: string | undefined;

    const stageNotif = await createFormalStageEmailNotification({
      req: reqObj,
      stage: 'pending_dept_head',
      nowIso,
      excludeUid: user.uid,
    });

    const stageEmails = String(stageNotif?.recipientEmail || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e && !e.endsWith('@suminoaapico.local'));

    const stageDispatch = stageNotif?._dispatchResult;
    if (stageDispatch) {
      configured = configured || stageDispatch.configured;
      if (stageDispatch.provider !== 'none') provider = stageDispatch.provider;
      stageEmails.forEach((e) => intendedSet.add(e));
      if (stageDispatch.sent) {
        stageDispatch.acceptedEmails.forEach((e) =>
          acceptedSet.add(e.trim().toLowerCase())
        );
      } else {
        stageEmails.forEach((e) => failedSet.add(e));
        if (stageDispatch.message) lastErrorMessage = stageDispatch.message;
        if (stageDispatch.errorCode) lastErrorCode = stageDispatch.errorCode;
      }
      if (!fallbackMailtoHref && stageDispatch.mailtoHref) {
        fallbackMailtoHref = stageDispatch.mailtoHref;
      }
    }

    const alreadySentEmails = new Set(stageEmails);
    const extraRecipients: Array<{ email: string; name: string }> = [];
    const seenExtra = new Set<string>();

    for (const r of tickedRecipients) {
      const mail = String(r?.email || '').trim().toLowerCase();
      if (!mail || mail.endsWith('@suminoaapico.local')) continue;
      if (alreadySentEmails.has(mail) || seenExtra.has(mail)) continue;
      seenExtra.add(mail);
      extraRecipients.push({
        email: mail,
        name: String(r?.name || mail).trim(),
      });
    }
    for (const rawMail of tickedEmails) {
      const mail = String(rawMail || '').trim().toLowerCase();
      if (!mail || mail.endsWith('@suminoaapico.local')) continue;
      if (alreadySentEmails.has(mail) || seenExtra.has(mail)) continue;
      seenExtra.add(mail);
      extraRecipients.push({ email: mail, name: mail });
    }

    if (extraRecipients.length > 0) {
      try {
        const extraRes = await sendCustomBilingualEmailNotification({
          req: reqObj,
          recipients: extraRecipients,
          sender: user,
          stageMode: 'notify',
          customNote: userCustomNote,
        });
        configured = configured || extraRes.configured;
        if (extraRes.provider !== 'none') provider = extraRes.provider;
        extraRecipients.forEach((r) => intendedSet.add(r.email.toLowerCase()));
        if (extraRes.serverSent) {
          extraRes.acceptedEmails.forEach((e) =>
            acceptedSet.add(e.trim().toLowerCase())
          );
        } else {
          extraRecipients.forEach((r) => failedSet.add(r.email.toLowerCase()));
          if (extraRes.message) lastErrorMessage = extraRes.message;
          if (extraRes.errorCode) lastErrorCode = extraRes.errorCode;
        }
        fallbackMailtoHref = extraRes.mailtoHref || fallbackMailtoHref;
      } catch (err: any) {
        console.error('Failed to notify extra ticked email recipients:', err);
        extraRecipients.forEach((r) => {
          intendedSet.add(r.email.toLowerCase());
          failedSet.add(r.email.toLowerCase());
        });
        lastErrorMessage = err?.message || lastErrorMessage;
      }
    }

    const wantRequesterCopy = payload.sendRequesterCopy !== false;
    const rawCopyMail = String(
      payload.requesterCopyEmail ||
        sanitizedFormData.notifyRequesterEmail ||
        resolvedRequesterEmail ||
        ''
    )
      .trim()
      .toLowerCase();
    const validCopyMail =
      rawCopyMail &&
      rawCopyMail.includes('@') &&
      !rawCopyMail.endsWith('@suminoaapico.local')
        ? rawCopyMail
        : '';

    if (
      wantRequesterCopy &&
      validCopyMail &&
      !alreadySentEmails.has(validCopyMail) &&
      !seenExtra.has(validCopyMail)
    ) {
      intendedSet.add(validCopyMail);
      try {
        const copyNote = userCustomNote
          ? `สำเนาอีเมลยืนยันการยื่นคำร้องสำหรับผู้ยื่นเอกสาร (Requester Confirmation Copy) · ${userCustomNote}`
          : 'สำเนาอีเมลยืนยันการยื่นคำร้องสำหรับผู้ยื่นเอกสาร (Requester Confirmation Copy)';
        const copyRes = await sendCustomBilingualEmailNotification({
          req: reqObj,
          recipients: [{ email: validCopyMail, name: resolvedName }],
          sender: user,
          stageMode: 'notify',
          customNote: copyNote,
        });
        configured = configured || copyRes.configured;
        if (copyRes.provider !== 'none') provider = copyRes.provider;
        if (copyRes.serverSent) {
          copyRes.acceptedEmails.forEach((e) =>
            acceptedSet.add(e.trim().toLowerCase())
          );
        } else {
          failedSet.add(validCopyMail);
          if (copyRes.message) lastErrorMessage = copyRes.message;
          if (copyRes.errorCode) lastErrorCode = copyRes.errorCode;
        }
        fallbackMailtoHref = fallbackMailtoHref || copyRes.mailtoHref;
      } catch (err: any) {
        console.error('Failed to send requester confirmation email:', err);
        failedSet.add(validCopyMail);
        lastErrorMessage = err?.message || lastErrorMessage;
      }
    }

    const acceptedEmails = Array.from(acceptedSet);
    const recipientEmails = Array.from(intendedSet);
    const failedEmails = Array.from(failedSet).filter(
      (e) => !acceptedSet.has(e)
    );

    if (recipientEmails.length === 0) {
      return {
        attempted: false,
        sent: false,
        deliveryStatus: 'mailto_fallback',
        configured,
        provider,
        acceptedEmails: [],
        failedEmails: [],
        recipientEmails: [],
        message: 'ไม่พบอีเมลองค์กรผู้รับที่สามารถจัดส่งได้',
        mailtoHref: fallbackMailtoHref,
      };
    }

    if (acceptedEmails.length > 0 && failedEmails.length === 0) {
      return {
        attempted: true,
        sent: true,
        deliveryStatus: 'sent',
        configured: true,
        provider,
        acceptedEmails,
        failedEmails: [],
        recipientEmails,
        message: `ส่งการ์ด Flex อีเมลเรียบร้อยแล้วไปยัง: ${acceptedEmails.join(', ')}`,
        mailtoHref: fallbackMailtoHref,
      };
    }

    if (acceptedEmails.length > 0 && failedEmails.length > 0) {
      return {
        attempted: true,
        sent: true,
        deliveryStatus: 'partial',
        configured,
        provider,
        acceptedEmails,
        failedEmails,
        recipientEmails,
        message: `ส่งสำเร็จไปยัง ${acceptedEmails.join(', ')} (ไม่สำเร็จ: ${failedEmails.join(', ')} — ${lastErrorMessage || 'โปรดลองส่งซ้ำ'})`,
        errorCode: lastErrorCode,
        mailtoHref: fallbackMailtoHref,
      };
    }

    const allRecipientsDraft = buildFormalEmailOutput({
      requestId: reqObj.id,
      docNumber: reqObj.docNumber,
      formType: reqObj.formType,
      requesterName: reqObj.requesterName,
      requesterEmployeeCode: reqObj.requesterEmployeeCode,
      requesterDepartment: reqObj.requesterDepartment,
      deliveryMethod: reqObj.deliveryMethod,
      formData: reqObj.formData,
      stage: 'notify',
      currentStatus: reqObj.status,
      recipientName: 'ผู้เกี่ยวข้องทุกท่าน / Related Recipients',
      recipientEmail: recipientEmails.join(','),
      customNote: userCustomNote,
      createdAt: nowIso,
    });

    return {
      attempted: true,
      sent: false,
      deliveryStatus: configured ? 'failed' : 'mailto_fallback',
      configured,
      provider,
      acceptedEmails: [],
      failedEmails,
      recipientEmails,
      message:
        lastErrorMessage ||
        'ยังไม่สามารถส่งอีเมลผ่านเซิร์ฟเวอร์อัตโนมัติได้ สามารถกดเปิดส่งผ่าน Outlook / แอปเมลได้ทันที',
      errorCode: lastErrorCode,
      mailtoHref: allRecipientsDraft.mailtoHref,
    };
  };

  // Trigger targeted private LINE Flex notification non-blocking
  void dispatchTargetedWorkflowLine({
    req: reqObj,
    eventType: 'submitted',
    nextStatus: 'pending_dept_head',
    statusLabel: STATUS_TH_SHORT.pending_dept_head,
    timestampIso: nowIso,
    extraText: JSON.stringify(sanitizedFormData),
  });

  let emailDispatchResult: EmailSubmitDispatchResult | undefined;
  try {
    emailDispatchResult = await Promise.race<EmailSubmitDispatchResult>([
      runSubmitEmails(),
      new Promise<EmailSubmitDispatchResult>((resolve) =>
        window.setTimeout(
          () =>
            resolve({
              attempted: true,
              sent: false,
              deliveryStatus: 'failed',
              configured: true,
              provider: 'smtp',
              acceptedEmails: [],
              failedEmails: [],
              recipientEmails: [],
              message:
                'การเชื่อมต่อเซิร์ฟเวอร์อีเมลใช้เวลานานกว่าปกติ — สามารถตรวจสอบประวัติหรือกดส่งซ้ำในหน้ารายละเอียดเอกสารได้',
            }),
          10000
        )
      ),
    ]);
  } catch (err: any) {
    emailDispatchResult = {
      attempted: true,
      sent: false,
      deliveryStatus: 'failed',
      configured: true,
      provider: 'none',
      acceptedEmails: [],
      failedEmails: [],
      recipientEmails: [],
      message: err?.message || 'เกิดข้อผิดพลาดในการส่งอีเมลอัตโนมัติ',
    };
  }

  return Object.assign(reqObj, { emailDispatchResult });
}

export async function processApprovalAction(
  id: string,
  actor: AppUser,
  payload: {
    action: 'approve' | 'reject' | 'receive';
    comment?: string;
    signatureUrl?: string;
  }
): Promise<void> {
  const reqRef = doc(db, 'requests', id);
  let current: DocumentRequest;
  try {
    const snap = await getDoc(reqRef);
    if (!snap.exists()) {
      throw new Error('ไม่พบเอกสารคำร้อง');
    }
    current = docToRequest(snap.id, snap.data());
  } catch (error) {
    if (error instanceof Error && error.message === 'ไม่พบเอกสารคำร้อง') {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `requests/${id}`);
  }

  const nowIso = new Date().toISOString();
  const formTitle = FORM_TITLE_TH[current.formType] || current.formType;
  const actorIsHr = isHrApproverUser(actor);
  const actorIsIt = isItOfficerUser(actor);
  const actorIsAdmin = isSuperAdminIdentity(actor);
  const isItRequest = current.formType === 'F-GA-007';
  const isFingerScanRequest = current.formType === 'F-HR-011';
  const canActItStep = isItRequest && actorIsIt;
  const inActorScope =
    actorIsAdmin ||
    actorIsHr ||
    canActItStep ||
    canUserViewRequest(actor, current);

  const actorSig = validateSignatureSize(
    payload.signatureUrl || actor.signatureUrl || null
  );

  let patch: Record<string, any>;
  let logAction: string;
  let logRole: string = actor.role;
  let logComment: string;
  let notificationToCreate: Record<string, any> | null = null;

  if (payload.action === 'receive') {
    if (current.status !== 'approved') {
      throw new Error('สถานะปัจจุบันของเอกสารไม่สามารถยืนยันรับเอกสารได้');
    }
    if (current.requesterUid !== actor.uid && !actorIsAdmin) {
      throw new Error('เฉพาะผู้ยื่นคำร้องหรือผู้ดูแลระบบเท่านั้นที่ยืนยันรับเอกสารได้');
    }
    const receiptSig = validateSignatureSize(
      payload.signatureUrl ||
        actor.signatureUrl ||
        current.requesterSignatureUrl ||
        null
    );
    patch = {
      status: 'completed',
      receiptSignatureUrl: receiptSig,
      receivedAt: nowIso,
      updatedAt: nowIso,
    };
    logAction = 'received';
    logComment = clampString(
      payload.comment || 'พนักงานลงนามยืนยันรับเอกสารเรียบร้อยแล้ว',
      1000
    );
  } else if (payload.action === 'reject') {
    const canReject =
      actorIsAdmin ||
      (current.status === 'pending_dept_head' &&
        canSupervisorActAsDeptHead(actor, current.requesterDepartment) &&
        inActorScope) ||
      (current.status === 'pending_hr' && (actorIsHr || canActItStep)) ||
      (current.status === 'pending_manager' &&
        actor.role === 'manager' &&
        inActorScope);

    if (!canReject) {
      throw new Error('บทบาทของคุณไม่มีสิทธิ์ปฏิเสธเอกสารในขั้นตอนนี้');
    }

    const reason = clampString(
      payload.comment?.trim() || 'ไม่ผ่านเกณฑ์การพิจารณา',
      1000
    );
    patch = {
      status: 'rejected',
      rejectedBy: clampString(actor.name, 200),
      rejectedReason: reason,
      rejectedAt: nowIso,
      updatedAt: nowIso,
      ...(isItRequest && (actorIsIt || actorIsHr || actorIsAdmin)
        ? {
            itComment: reason,
            itCommentBy: clampString(actor.name, 200),
            itCommentAt: nowIso,
          }
        : {}),
    };
    logAction = 'rejected';
    logComment = reason;
  } else if (current.status === 'pending_dept_head') {
    if (
      !(
        actorIsAdmin ||
        (canSupervisorActAsDeptHead(actor, current.requesterDepartment) &&
          inActorScope)
      )
    ) {
      throw new Error('บทบาทของคุณไม่มีสิทธิ์อนุมัติในขั้นตอนหัวหน้าแผนก');
    }
    if (isFingerScanRequest) {
      patch = {
        status: 'approved',
        deptHeadUid: clampString(actor.uid, 128),
        deptHeadName: clampString(actor.name, 200),
        deptHeadSignatureUrl: actorSig,
        deptHeadApprovedAt: nowIso,
        updatedAt: nowIso,
      };
      logRole = actor.role === 'manager' ? 'manager' : 'dept_head';
      logAction = 'approved_dept_head';
      logComment = clampString(
        payload.comment ||
          'หัวหน้าแผนกอนุมัติขั้นสุดท้ายเรียบร้อยแล้ว (ใบไม่ได้สแกนนิ้ว 2 ขั้นตอน)',
        1000
      );
    } else {
      patch = {
        status: 'pending_hr',
        deptHeadUid: clampString(actor.uid, 128),
        deptHeadName: clampString(actor.name, 200),
        deptHeadSignatureUrl: actorSig,
        deptHeadApprovedAt: nowIso,
        updatedAt: nowIso,
      };
      logRole = actor.role === 'manager' ? 'manager' : 'dept_head';
      logAction = 'approved_dept_head';
      logComment = clampString(
        payload.comment ||
          (isItRequest
            ? 'หัวหน้าแผนกอนุมัติคำร้อง ส่งต่อฝ่ายบุคคล / เจ้าหน้าที่ IT (SAT0417)'
            : 'หัวหน้าแผนกอนุมัติคำร้อง ส่งต่อฝ่ายบุคคล/บัญชี'),
        1000
      );
    }
  } else if (current.status === 'pending_hr') {
    if (!(actorIsAdmin || actorIsHr || canActItStep)) {
      throw new Error(
        isItRequest
          ? 'เฉพาะฝ่ายบุคคล / เจ้าหน้าที่ IT (SAT0417) เท่านั้นที่อนุมัติในขั้นตอนนี้ได้'
          : 'บทบาทของคุณไม่มีสิทธิ์อนุมัติในขั้นตอนฝ่ายบุคคล/บัญชี'
      );
    }

    if (isItRequest) {
      const trimmedComment = payload.comment?.trim();
      patch = {
        status: 'approved',
        hrUid: clampString(actor.uid, 128),
        hrName: clampString(actor.name, 200),
        hrSignatureUrl: actorSig,
        hrApprovedAt: nowIso,
        updatedAt: nowIso,
        ...(trimmedComment
          ? {
              itComment: clampString(trimmedComment, 1000),
              itCommentBy: clampString(actor.name, 200),
              itCommentAt: nowIso,
            }
          : {}),
      };
      logRole =
        actorIsIt && !actorIsHr
          ? 'เจ้าหน้าที่ IT (SAT0417)'
          : actorIsAdmin
          ? 'admin'
          : 'hr';
      logAction = 'approved_hr';
      logComment = clampString(
        trimmedComment ||
          'ฝ่ายบุคคล / เจ้าหน้าที่ IT (SAT0417) อนุมัติขั้นสุดท้ายเรียบร้อยแล้ว',
        1000
      );
    } else {
      patch = {
        status: 'pending_manager',
        hrUid: clampString(actor.uid, 128),
        hrName: clampString(actor.name, 200),
        hrSignatureUrl: actorSig,
        hrApprovedAt: nowIso,
        updatedAt: nowIso,
      };
      logRole = 'hr';
      logAction = 'approved_hr';
      logComment = clampString(
        payload.comment || 'ฝ่ายบุคคล/บัญชีตรวจสอบและอนุมัติ ส่งต่อผู้บริหาร',
        1000
      );
    }
  } else if (current.status === 'pending_manager') {
    if (!(actorIsAdmin || (actor.role === 'manager' && inActorScope))) {
      throw new Error('บทบาทของคุณไม่มีสิทธิ์อนุมัติในขั้นตอนผู้บริหาร');
    }
    patch = {
      status: 'approved',
      managerUid: clampString(actor.uid, 128),
      managerName: clampString(actor.name, 200),
      managerSignatureUrl: actorSig,
      managerApprovedAt: nowIso,
      updatedAt: nowIso,
    };
    logRole = 'manager';
    logAction = 'approved_manager';
    logComment = clampString(
      payload.comment || 'ผู้บริหารอนุมัติขั้นสุดท้ายเรียบร้อยแล้ว',
      1000
    );
  } else {
    throw new Error('สถานะปัจจุบันของเอกสารไม่สามารถดำเนินการนี้ได้');
  }

  try {
    await updateDoc(reqRef, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requests/${id}`);
  }

  const logId = createId('log');
  try {
    await setDoc(doc(db, 'requests', id, 'logs', logId), {
      requestId: id,
      actorUid: clampString(actor.uid, 128),
      actorName: clampString(actor.name, 200),
      actorRole: clampString(logRole, 40),
      action: logAction,
      comment: logComment,
      signatureUrl: actorSig,
      createdAt: nowIso,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `requests/${id}/logs/${logId}`
    );
  }

  const nextStatus = String(patch.status || current.status);
  if (
    nextStatus === 'pending_hr' ||
    nextStatus === 'pending_manager' ||
    nextStatus === 'approved' ||
    nextStatus === 'rejected'
  ) {
    const updatedSnapshot: DocumentRequest = {
      ...current,
      ...patch,
      status: nextStatus as RequestStatus,
    };
    await createFormalStageEmailNotification({
      req: updatedSnapshot,
      stage: nextStatus,
      actorName: actor.name,
      comment: payload.action === 'reject' ? logComment : payload.comment?.trim(),
      nowIso,
      excludeUid: actor.uid,
    });
  }
  const lineEventType: LineFlexEventType =
    payload.action === 'receive'
      ? 'completed'
      : payload.action === 'reject'
      ? 'rejected'
      : nextStatus === 'approved'
      ? 'approved'
      : logAction === 'approved_dept_head'
      ? 'approved_dept_head'
      : logAction === 'approved_hr'
      ? 'approved_hr'
      : 'approved_manager';

  const statusLabel =
    nextStatus === 'completed'
      ? 'พนักงานยืนยันรับเอกสารเรียบร้อยแล้ว'
      : isFingerScanRequest && nextStatus === 'approved'
      ? 'อนุมัติเรียบร้อยแล้ว (ครบ 2 ขั้นตอน)'
      : isItRequest && nextStatus === 'pending_hr'
      ? 'รอฝ่ายบุคคล / เจ้าหน้าที่ IT (SAT0417) อนุมัติ'
      : STATUS_TH_SHORT[nextStatus] || nextStatus;

  void dispatchTargetedWorkflowLine({
    req: current,
    eventType: lineEventType,
    nextStatus,
    statusLabel,
    actorName: actor.name,
    comment: payload.comment?.trim() || undefined,
    timestampIso: nowIso,
    excludeUid: actor.uid,
  });
}

export async function updateItRequestComment(
  id: string,
  actor: AppUser,
  commentText: string
): Promise<void> {
  const actorIsIt = isItOfficerUser(actor);
  const actorIsHr = isHrApproverUser(actor);
  const actorIsAdmin = isSuperAdminIdentity(actor);
  if (!(actorIsIt || actorIsHr || actorIsAdmin)) {
    throw new Error('เฉพาะเจ้าหน้าที่ IT / ฝ่ายบุคคล / Admin เท่านั้นที่บันทึกความเห็น IT ได้');
  }

  const reqRef = doc(db, 'requests', id);
  let current: DocumentRequest;
  try {
    const snap = await getDoc(reqRef);
    if (!snap.exists()) {
      throw new Error('ไม่พบเอกสารคำร้อง');
    }
    current = docToRequest(snap.id, snap.data());
  } catch (error) {
    if (error instanceof Error && error.message === 'ไม่พบเอกสารคำร้อง') {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `requests/${id}`);
  }

  if (current.formType !== 'F-GA-007') {
    throw new Error('ฟีเจอร์ความเห็นเจ้าหน้าที่ IT ใช้สำหรับแบบฟอร์ม F-GA-007 เท่านั้น');
  }

  const trimmed = clampString(commentText, 1000);
  if (!trimmed) {
    throw new Error('กรุณากรอกข้อความความคิดเห็นก่อนบันทึก');
  }

  const nowIso = new Date().toISOString();
  try {
    await updateDoc(reqRef, {
      itComment: trimmed,
      itCommentBy: clampString(actor.name, 200),
      itCommentAt: nowIso,
      updatedAt: nowIso,
    });

    const formTitle = FORM_TITLE_TH[current.formType] || current.formType;
    void dispatchTargetedWorkflowLine({
      req: current,
      eventType: 'it_comment',
      nextStatus: 'approved', // target requester + any @mentioned staff
      statusLabel: `ความเห็น IT: ${trimmed.slice(0, 60)}`,
      actorName: actor.name,
      comment: trimmed,
      timestampIso: nowIso,
      extraText: trimmed,
      excludeUid: actor.uid,
      forceTitle: formTitle,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requests/${id}`);
  }
}

export async function updateDocumentRequestAsAdmin(
  id: string,
  actor: AppUser,
  payload: {
    formData: Record<string, any>;
    deliveryMethod: DeliveryMethod;
    requesterName?: string;
    requesterEmployeeCode?: string | null;
    requesterDepartment?: string;
    requesterEmail?: string;
    status?: RequestStatus;
    editNote?: string;
  }
): Promise<void> {
  if (!isSuperAdminIdentity(actor)) {
    throw new Error(
      'เฉพาะ Super Admin (SAT0417) เท่านั้นที่สามารถแก้ไขรายการคำร้องได้'
    );
  }

  const reqRef = doc(db, 'requests', id);
  let current: DocumentRequest;
  try {
    const snap = await getDoc(reqRef);
    if (!snap.exists()) {
      throw new Error('ไม่พบเอกสารคำร้อง');
    }
    current = docToRequest(snap.id, snap.data());
  } catch (error) {
    if (error instanceof Error && error.message === 'ไม่พบเอกสารคำร้อง') {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `requests/${id}`);
  }

  const nowIso = new Date().toISOString();
  const nextDept = clampString(
    payload.requesterDepartment ??
      payload.formData?.department ??
      current.requesterDepartment,
    120
  );
  const nextEmpCodeRaw =
    payload.requesterEmployeeCode !== undefined
      ? payload.requesterEmployeeCode
      : typeof payload.formData?.employeeCode === 'string'
      ? payload.formData.employeeCode
      : current.requesterEmployeeCode;
  const nextEmpCode = nextEmpCodeRaw
    ? String(nextEmpCodeRaw).trim().toUpperCase().slice(0, 32)
    : null;
  const rawNameInput = String(
    payload.requesterName ??
      (current.formType === 'F-HR-029'
        ? `${payload.formData?.firstName || ''} ${payload.formData?.lastName || ''}`.trim() ||
          payload.formData?.fullName
        : current.formType === 'ADV-PCV'
        ? payload.formData?.payTo || payload.formData?.fullName
        : payload.formData?.fullName) ??
      current.requesterName
  ).trim();
  const nextName = clampString(
    extractEnglishName(rawNameInput) || rawNameInput || current.requesterName,
    200
  );
  const nextEmail = clampString(
    payload.requesterEmail ??
      payload.formData?.email ??
      current.requesterEmail,
    200
  );

  const sanitizedFormData = sanitizeForFirestore({
    ...payload.formData,
    fullName: nextName,
    ...(current.formType === 'ADV-PCV' ? { payTo: nextName } : {}),
    ...(nextEmpCode ? { employeeCode: nextEmpCode } : {}),
    department: nextDept,
    email: nextEmail,
  });

  const nextStatus: RequestStatus = payload.status || current.status;

  try {
    await updateDoc(reqRef, {
      formData: sanitizedFormData,
      deliveryMethod: payload.deliveryMethod || current.deliveryMethod,
      requesterName: nextName,
      requesterEmployeeCode: nextEmpCode,
      requesterDepartment: nextDept,
      requesterEmail: nextEmail,
      status: nextStatus,
      updatedAt: nowIso,
    });

    const logId = createId('log');
    await setDoc(doc(db, 'requests', id, 'logs', logId), {
      requestId: id,
      actorUid: clampString(actor.uid, 128),
      actorName: clampString(actor.name, 200),
      actorRole: clampString(actor.role, 40),
      action: 'edited',
      comment: clampString(
        payload.editNote?.trim() ||
          `แก้ไขข้อมูลเอกสารคำร้องโดย Super Admin (${actor.employeeCode || actor.name})`,
        1000
      ),
      createdAt: nowIso,
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requests/${id}`);
  }
}

export async function deleteDocumentRequestAsAdmin(
  id: string,
  actor: AppUser
): Promise<void> {
  if (!isSuperAdminIdentity(actor)) {
    throw new Error(
      'เฉพาะ Super Admin (SAT0417) เท่านั้นที่สามารถลบรายการคำร้องได้'
    );
  }

  const reqRef = doc(db, 'requests', id);
  try {
    const [logsSnap, emailSnap, lineSnap] = await Promise.all([
      getDocs(collection(db, 'requests', id, 'logs')).catch(() => null),
      getDocs(
        query(collection(db, 'email_notifications'), where('requestId', '==', id))
      ).catch(() => null),
      getDocs(
        query(collection(db, 'line_notifications'), where('requestId', '==', id))
      ).catch(() => null),
    ]);

    const deleteTasks: Promise<void>[] = [];
    logsSnap?.docs.forEach((d) => deleteTasks.push(deleteDoc(d.ref)));
    emailSnap?.docs.forEach((d) => deleteTasks.push(deleteDoc(d.ref)));
    lineSnap?.docs.forEach((d) => deleteTasks.push(deleteDoc(d.ref)));
    if (deleteTasks.length > 0) {
      await Promise.all(deleteTasks);
    }

    await deleteDoc(reqRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `requests/${id}`);
  }
}

export async function listEmailNotifications(
  user: AppUser
): Promise<EmailNotification[]> {
  try {
    const visibleRequests = await listRequestsForUser(user);
    const visibleIds = new Set(visibleRequests.map((r) => r.id));
    if (visibleIds.size === 0) return [];

    const q = query(
      collection(db, 'email_notifications'),
      orderBy('sentAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const n = d.data();
        return {
          id: d.id,
          requestId: String(n.requestId || ''),
          docNumber: n.docNumber ?? null,
          requesterUid: n.requesterUid ?? null,
          requesterDepartment: n.requesterDepartment ?? null,
          recipientEmail: n.recipientEmail ?? null,
          recipientName: n.recipientName ?? null,
          actionUrl: n.actionUrl ?? null,
          stage: n.stage ?? null,
          subject: String(n.subject || ''),
          body: String(n.body || ''),
          status: String(n.status || 'sent'),
          sentAt: String(n.sentAt || ''),
        };
      })
      .filter((n) => visibleIds.has(n.requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'email_notifications');
  }
}

export interface EmailRecipientCandidate {
  uid: string;
  empNo: string;
  name: string;
  role: UserRole;
  position: string;
  department: string;
  division: string;
  email: string;
}

export async function listDirectoryEmailCandidates(): Promise<
  EmailRecipientCandidate[]
> {
  const [empSnap, usersSnap] = await Promise.all([
    getDocs(collection(db, 'employees')).catch(() => null),
    getDocs(collection(db, 'users')).catch(() => null),
  ]);

  const byKey = new Map<string, EmailRecipientCandidate>();

  for (const seed of CORPORATE_EMPLOYEES) {
    if (!seed.email) continue;
    const dept = seed.division
      ? `${seed.department} (${seed.division})`
      : seed.department;
    byKey.set(`emp:${seed.empNo}`, {
      uid: `emp:${seed.empNo}`,
      empNo: seed.empNo,
      name: seed.nameTh,
      role: resolveRoleFromPosition(seed.position, seed.role, dept, {
        empNo: seed.empNo,
        email: seed.email,
      }),
      position: seed.position,
      department: dept,
      division: seed.division.toLowerCase(),
      email: seed.email,
    });
  }

  if (empSnap) {
    empSnap.docs.forEach((d) => {
      const data = d.data();
      const empNo = String(data.empNo || d.id).trim().toUpperCase();
      const seedEmail = CORPORATE_EMAIL_BY_EMP.get(empNo) || '';
      const email = String(data.email || seedEmail || '').trim();
      if (!email || email.endsWith('@suminoaapico.local')) return;
      const division = String(data.division || '').trim();
      const dept = division
        ? `${data.department} (${division})`
        : String(data.department || '');
      byKey.set(`emp:${empNo}`, {
        uid: `emp:${empNo}`,
        empNo,
        name: String(data.nameTh || empNo),
        role: resolveRoleFromPosition(data.position, data.role, dept, {
          empNo,
          employeeCode: empNo,
          email,
        }),
        position: String(data.position || ''),
        department: dept,
        division: division.toLowerCase(),
        email,
      });
    });
  }

  if (usersSnap) {
    usersSnap.docs.forEach((d) => {
      const data = d.data();
      const empNo = String(data.employeeCode || '').trim().toUpperCase();
      const seedEmail = empNo ? CORPORATE_EMAIL_BY_EMP.get(empNo) || '' : '';
      const email = String(data.email || seedEmail || '').trim();
      if (!email || email.endsWith('@suminoaapico.local')) return;
      const uid = String(data.uid || d.id);
      const key = empNo ? `emp:${empNo}` : uid;
      const existing = byKey.get(key);
      const dept = String(data.department || existing?.department || '');
      byKey.set(key, {
        uid,
        empNo: empNo || existing?.empNo || '',
        name: String(data.name || existing?.name || empNo || uid),
        role: resolveRoleFromPosition(
          String(data.position || existing?.position || ''),
          String(data.role || existing?.role || 'employee'),
          dept,
          { uid, employeeCode: empNo || existing?.empNo, email }
        ),
        position: String(data.position || existing?.position || ''),
        department: dept,
        division:
          extractDivisionFromDepartment(dept) || existing?.division || '',
        email,
      });
    });
  }

  return Array.from(byKey.values()).sort((a, b) =>
    `${a.department} ${a.empNo}`.localeCompare(`${b.department} ${b.empNo}`)
  );
}

export interface EmailBridgeStatus {
  ok: boolean;
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  fromAddress: string | null;
  smtpHost?: string | null;
  smtpPort?: number | null;
}

export async function fetchEmailBridgeStatus(): Promise<EmailBridgeStatus> {
  const tryGet = async (url: string) => {
    const res = await fetch(url, { method: 'GET' });
    const ct = String(res.headers.get('content-type') || '').toLowerCase();
    const raw = await res.text().catch(() => '');
    if (!ct.includes('application/json') && !raw.trim().startsWith('{')) {
      return null;
    }
    try {
      return JSON.parse(raw) as EmailBridgeStatus;
    } catch {
      return null;
    }
  };
  try {
    const primary = await tryGet('/api/email/status');
    if (primary) return primary;
    const netlify = await tryGet('/.netlify/functions/email-send');
    if (netlify) return netlify;
  } catch {
    // ignore
  }
  return {
    ok: false,
    configured: false,
    provider: 'none',
    fromAddress: null,
    smtpHost: null,
    smtpPort: null,
  };
}

export async function dispatchEmailToServerEndpoint(payload: {
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{
  ok: boolean;
  configured: boolean;
  sent: boolean;
  provider: 'resend' | 'smtp' | 'none';
  deliveryStatus: 'sent' | 'mailto_fallback' | 'failed';
  acceptedEmails: string[];
  message: string;
  errorCode?: string;
}> {
  const tryPost = async (url: string) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const ct = String(res.headers.get('content-type') || '').toLowerCase();
    const raw = await res.text().catch(() => '');
    let json: Record<string, any> | null = null;
    if (ct.includes('application/json') || raw.trim().startsWith('{')) {
      try {
        json = JSON.parse(raw);
      } catch {
        json = null;
      }
    }
    return { status: res.status, ok: res.ok, json };
  };

  try {
    let result = await tryPost('/api/email/send');
    if (!result.json || result.status === 404 || result.status === 405) {
      const fnResult = await tryPost('/.netlify/functions/email-send').catch(
        () => null
      );
      if (fnResult && fnResult.json) {
        result = fnResult;
      }
    }
    if (result.json) {
      return {
        ok: Boolean(result.json.ok),
        configured: Boolean(result.json.configured),
        sent: Boolean(result.json.sent),
        provider: result.json.provider || 'none',
        deliveryStatus:
          result.json.deliveryStatus ||
          (result.json.sent ? 'sent' : 'mailto_fallback'),
        acceptedEmails: Array.isArray(result.json.acceptedEmails)
          ? result.json.acceptedEmails
          : [],
        message: String(result.json.message || ''),
        errorCode:
          typeof result.json.errorCode === 'string'
            ? result.json.errorCode
            : undefined,
      };
    }
  } catch {
    // ignore network failure and fall back to mailto
  }

  return {
    ok: true,
    configured: false,
    sent: false,
    provider: 'none',
    deliveryStatus: 'mailto_fallback',
    acceptedEmails: [],
    message:
      'บันทึกประวัติอีเมลเรียบร้อย สามารถกดเปิดส่งผ่าน Outlook/Mailto ได้ทันที',
  };
}

function chunkRecipientPairs(
  recipients: Array<{ email: string; name: string }>,
  maxFieldLen = 190
): Array<{ emailsText: string; namesText: string }> {
  const chunks: Array<{ emailsText: string; namesText: string }> = [];
  let curEmails: string[] = [];
  let curNames: string[] = [];

  for (const r of recipients) {
    const email = clampString(r.email, 180);
    const name = clampString(r.name || email, 120);
    if (!email) continue;

    const nextEmails = [...curEmails, email].join(', ');
    const nextNames = [...curNames, name].join(', ');
    if (
      curEmails.length > 0 &&
      (nextEmails.length > maxFieldLen || nextNames.length > maxFieldLen)
    ) {
      chunks.push({
        emailsText: curEmails.join(', '),
        namesText: curNames.join(', '),
      });
      curEmails = [email];
      curNames = [name];
    } else {
      curEmails.push(email);
      curNames.push(name);
    }
  }

  if (curEmails.length > 0) {
    chunks.push({
      emailsText: curEmails.join(', '),
      namesText: curNames.join(', '),
    });
  }

  return chunks;
}

export async function resolveEmailRecipientsForStage(params: {
  req: Pick<
    DocumentRequest,
    | 'formType'
    | 'requesterUid'
    | 'requesterEmployeeCode'
    | 'requesterName'
    | 'requesterEmail'
    | 'requesterDepartment'
    | 'formData'
  >;
  stage:
    | 'pending_dept_head'
    | 'pending_hr'
    | 'pending_manager'
    | 'approved'
    | 'rejected';
  excludeUid?: string;
}): Promise<{
  emails: string[];
  names: string[];
  positionLabel: string;
}> {
  const candidates = await listDirectoryEmailCandidates();
  const reqEmpCode = String(
    params.req.requesterEmployeeCode ||
      params.req.formData?.employeeCode ||
      ''
  )
    .trim()
    .toUpperCase();
  const reqDivision = extractDivisionFromDepartment(
    params.req.requesterDepartment
  );

  let matched: EmailRecipientCandidate[] = [];
  let positionLabel = 'ผู้อนุมัติที่เกี่ยวข้อง';

  if (params.stage === 'pending_dept_head') {
    positionLabel = 'หัวหน้าแผนก / ผู้บังคับบัญชา';
    const sameDeptSupervisors = candidates.filter(
      (c) =>
        samePrimaryDepartment(c.department, params.req.requesterDepartment) &&
        (c.role === 'dept_head' || c.role === 'manager') &&
        c.uid !== params.excludeUid &&
        !(reqEmpCode && c.empNo === reqEmpCode)
    );

    const deptHeads = sameDeptSupervisors.filter((c) => c.role === 'dept_head');
    if (deptHeads.length > 0) {
      const divMatched = reqDivision
        ? deptHeads.filter((c) => c.division === reqDivision)
        : [];
      matched = divMatched.length > 0 ? divMatched : deptHeads;
    } else if (sameDeptSupervisors.length > 0) {
      const divMatched = reqDivision
        ? sameDeptSupervisors.filter(
            (c) =>
              c.division === reqDivision ||
              (reqDivision === 'qms' && c.division === 'qa')
          )
        : [];
      matched = divMatched.length > 0 ? divMatched : sameDeptSupervisors;
    }
  } else if (params.stage === 'pending_hr') {
    positionLabel =
      params.req.formType === 'F-GA-007'
        ? 'เจ้าหน้าที่ฝ่ายบุคคล / สารสนเทศ (IT)'
        : 'เจ้าหน้าที่ฝ่ายบุคคล';
    matched = candidates.filter(
      (c) =>
        (isHrApproverUser(c) ||
          (params.req.formType === 'F-GA-007' &&
            isItOfficerUser({
              uid: c.uid,
              employeeCode: c.empNo,
              position: c.position,
            }))) &&
        c.uid !== params.excludeUid
    );
    if (matched.length === 0) {
      matched = candidates.filter((c) => isHrApproverUser(c));
    }
  } else if (params.stage === 'pending_manager') {
    positionLabel = 'ผู้บริหาร / ผู้บังคับบัญชา';
    const deptManagers = candidates.filter(
      (c) =>
        c.role === 'manager' &&
        samePrimaryDepartment(c.department, params.req.requesterDepartment) &&
        c.uid !== params.excludeUid
    );
    if (deptManagers.length > 0) {
      const divMatched = reqDivision
        ? deptManagers.filter(
            (c) =>
              c.division === reqDivision ||
              (reqDivision === 'qms' && c.division === 'qa')
          )
        : [];
      matched = divMatched.length > 0 ? divMatched : deptManagers;
    } else {
      const deptHeadFallback = candidates.filter(
        (c) =>
          (c.role === 'dept_head' || c.role === 'manager') &&
          samePrimaryDepartment(c.department, params.req.requesterDepartment)
      );
      matched =
        deptHeadFallback.length > 0
          ? deptHeadFallback
          : candidates.filter((c) => c.role === 'manager' || c.role === 'admin');
    }
  } else {
    positionLabel = 'พนักงานผู้ยื่นคำร้อง';
    const requesterCandidate = candidates.find(
      (c) =>
        c.uid === params.req.requesterUid ||
        (reqEmpCode && c.empNo === reqEmpCode)
    );
    if (requesterCandidate) {
      matched = [requesterCandidate];
    }
  }

  const emails = Array.from(
    new Set(matched.map((c) => c.email).filter(Boolean))
  );
  const names = Array.from(
    new Set(
      matched.map((c) => (c.empNo ? `${c.name} (${c.empNo})` : c.name))
    )
  );

  if (
    emails.length === 0 &&
    (params.stage === 'approved' || params.stage === 'rejected')
  ) {
    const reqMail = String(params.req.requesterEmail || '').trim();
    if (reqMail) emails.push(reqMail);
    if (params.req.requesterName) names.push(params.req.requesterName);
  }

  return { emails, names, positionLabel };
}

export async function createFormalStageEmailNotification(params: {
  req: DocumentRequest;
  stage:
    | 'pending_dept_head'
    | 'pending_hr'
    | 'pending_manager'
    | 'approved'
    | 'rejected';
  actorName?: string;
  comment?: string;
  nowIso?: string;
  excludeUid?: string;
}): Promise<
  | (EmailNotification & {
      _dispatchResult?: {
        sent: boolean;
        configured: boolean;
        deliveryStatus: 'sent' | 'mailto_fallback' | 'failed';
        provider: 'resend' | 'smtp' | 'none';
        acceptedEmails: string[];
        message: string;
        errorCode?: string;
        mailtoHref: string;
      };
    })
  | null
> {
  const sentAt = params.nowIso || new Date().toISOString();
  const recipients = await resolveEmailRecipientsForStage({
    req: params.req,
    stage: params.stage,
    excludeUid: params.excludeUid,
  });

  const emailList =
    recipients.emails.length > 0
      ? recipients.emails
      : [
          params.req.requesterEmail &&
          !params.req.requesterEmail.endsWith('@suminoaapico.local')
            ? params.req.requesterEmail
            : 'duangrat.t@suminoaapico.com',
        ];
  const recipientEmail = clampString(emailList.join(', '), 200);
  const recipientName = clampString(
    recipients.names.join(', ') ||
      (params.stage === 'pending_dept_head'
        ? `หัวหน้าแผนก ${params.req.requesterDepartment}`
        : params.stage === 'pending_hr'
        ? 'นางสาวดวงรัตน์ ธนชัยวงศ์นาถ (SAT0009)'
        : params.req.requesterName),
    200
  );

  const draft = buildFormalEmailOutput({
    requestId: params.req.id,
    docNumber: params.req.docNumber,
    formType: params.req.formType,
    requesterName: params.req.requesterName,
    requesterEmployeeCode: params.req.requesterEmployeeCode,
    requesterDepartment: params.req.requesterDepartment,
    deliveryMethod: params.req.deliveryMethod,
    formData: params.req.formData,
    stage: params.stage,
    currentStatus: params.req.status,
    recipientName,
    recipientEmail,
    recipientPositionLabel: recipients.positionLabel,
    actorName: params.actorName,
    comment: params.comment,
    createdAt: sentAt,
  });

  const serverRes = await dispatchEmailToServerEndpoint({
    to: emailList,
    replyTo:
      params.req.requesterEmail &&
      !params.req.requesterEmail.endsWith('@suminoaapico.local')
        ? params.req.requesterEmail
        : undefined,
    subject: draft.subject,
    text: draft.body,
    html: draft.htmlBody,
  });

  const notifId = createId('notif');
  const recordData = {
    requestId: clampString(params.req.id, 128),
    docNumber: clampString(params.req.docNumber, 40),
    requesterUid: clampString(params.req.requesterUid, 128),
    requesterDepartment: clampString(params.req.requesterDepartment, 120),
    recipientEmail,
    recipientName,
    actionUrl: clampString(draft.actionUrl, 300),
    stage: clampString(params.stage, 40),
    subject: clampString(draft.subject, 300),
    body: clampString(draft.body, 5000),
    status: (serverRes.sent ? 'sent' : 'pending') as 'sent' | 'pending',
    sentAt,
  };

  try {
    await setDoc(doc(db, 'email_notifications', notifId), recordData);
    return {
      id: notifId,
      ...recordData,
      _dispatchResult: {
        sent: serverRes.sent,
        configured: serverRes.configured,
        deliveryStatus: serverRes.deliveryStatus,
        provider: serverRes.provider,
        acceptedEmails: serverRes.acceptedEmails,
        message: serverRes.message,
        errorCode: serverRes.errorCode,
        mailtoHref: draft.mailtoHref,
      },
    };
  } catch (error) {
    console.error('Failed to persist formal email notification:', error);
    return null;
  }
}

export async function sendCustomBilingualEmailNotification(params: {
  req: DocumentRequest;
  recipients: Array<{ email: string; name: string }>;
  sender?: AppUser | null;
  stageMode?: EmailTemplateStage;
  customNote?: string;
}): Promise<{
  serverSent: boolean;
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  deliveryStatus: 'sent' | 'mailto_fallback' | 'failed';
  errorCode?: string;
  message: string;
  acceptedEmails: string[];
  loggedCount: number;
  mailtoHref: string;
  draft: ReturnType<typeof buildFormalEmailOutput>;
}> {
  const cleanPairs: Array<{ email: string; name: string }> = [];
  const seenEmails = new Set<string>();
  for (const item of params.recipients) {
    const cleanEmail = String(item.email || '').trim();
    const key = cleanEmail.toLowerCase();
    if (!cleanEmail || cleanEmail.endsWith('@suminoaapico.local')) continue;
    if (seenEmails.has(key)) continue;
    seenEmails.add(key);
    cleanPairs.push({
      email: cleanEmail,
      name: String(item.name || cleanEmail).trim(),
    });
  }

  if (cleanPairs.length === 0) {
    throw new Error('กรุณาติ๊กเลือกผู้รับอีเมลอย่างน้อย 1 ท่าน');
  }

  const nowIso = new Date().toISOString();
  const stage: EmailTemplateStage = params.stageMode || 'notify';
  const allEmails = cleanPairs.map((p) => p.email);
  const allNamesSummary = cleanPairs.map((p) => p.name).join(', ');

  const draft = buildFormalEmailOutput({
    requestId: params.req.id,
    docNumber: params.req.docNumber,
    formType: params.req.formType,
    requesterName: params.req.requesterName,
    requesterEmployeeCode: params.req.requesterEmployeeCode,
    requesterDepartment: params.req.requesterDepartment,
    deliveryMethod: params.req.deliveryMethod,
    formData: params.req.formData,
    stage,
    currentStatus: params.req.status,
    recipientName:
      cleanPairs.length === 1
        ? cleanPairs[0].name
        : 'ผู้เกี่ยวข้องทุกท่าน / Related Recipients',
    recipientEmail: allEmails.join(','),
    actorName: params.sender?.name,
    customNote: params.customNote?.trim() || undefined,
    relatedRecipientsText:
      allNamesSummary.length > 250
        ? `${cleanPairs.slice(0, 4).map((p) => p.name).join(', ')} (+${cleanPairs.length - 4})`
        : allNamesSummary,
    createdAt: nowIso,
  });

  const replyToEmail =
    params.sender?.email && !params.sender.email.endsWith('@suminoaapico.local')
      ? params.sender.email
      : params.req.requesterEmail &&
        !params.req.requesterEmail.endsWith('@suminoaapico.local')
      ? params.req.requesterEmail
      : undefined;

  const serverRes = await dispatchEmailToServerEndpoint({
    to: allEmails,
    replyTo: replyToEmail,
    subject: draft.subject,
    text: draft.body,
    html: draft.htmlBody,
  });

  const chunks = chunkRecipientPairs(cleanPairs, 190);
  let loggedCount = 0;
  for (const chunk of chunks) {
    const notifId = createId('notif');
    const recordData = {
      requestId: clampString(params.req.id, 128),
      docNumber: clampString(params.req.docNumber, 40),
      requesterUid: clampString(params.req.requesterUid, 128),
      requesterDepartment: clampString(params.req.requesterDepartment, 120),
      recipientEmail: clampString(chunk.emailsText, 200),
      recipientName: clampString(chunk.namesText, 200),
      actionUrl: clampString(draft.actionUrl, 300),
      stage: clampString(stage, 40),
      subject: clampString(draft.subject, 300),
      body: clampString(draft.body, 5000),
      status: (serverRes.sent ? 'sent' : 'pending') as 'sent' | 'pending',
      sentAt: nowIso,
    };
    try {
      await setDoc(doc(db, 'email_notifications', notifId), recordData);
      loggedCount += 1;
    } catch (error) {
      console.error('Failed to persist custom email notification log:', error);
    }
  }

  return {
    serverSent: serverRes.sent,
    configured: serverRes.configured,
    provider: serverRes.provider,
    deliveryStatus: serverRes.deliveryStatus,
    errorCode: serverRes.errorCode,
    message: serverRes.message,
    acceptedEmails: serverRes.acceptedEmails,
    loggedCount,
    mailtoHref: draft.mailtoHref,
    draft,
  };
}

interface LineStaffCandidate {
  uid: string;
  empNo: string;
  name: string;
  role: UserRole;
  position: string;
  department: string;
  lineUserId: string;
}

async function listLineLinkedCandidates(): Promise<LineStaffCandidate[]> {
  const [empSnap, usersSnap] = await Promise.all([
    getDocs(collection(db, 'employees')).catch(() => null),
    getDocs(collection(db, 'users')).catch(() => null),
  ]);

  const byKey = new Map<string, LineStaffCandidate>();

  if (empSnap) {
    empSnap.docs.forEach((d) => {
      const data = d.data();
      const lineId = String(data.lineUserId || '').trim();
      if (!lineId) return;
      const empNo = String(data.empNo || d.id).trim().toUpperCase();
      const dept = data.division
        ? `${data.department} (${data.division})`
        : String(data.department || '');
      const role = resolveRoleFromPosition(data.position, data.role, dept, {
        empNo,
        employeeCode: empNo,
        email: data.email,
      });
      byKey.set(`emp:${empNo}`, {
        uid: `emp:${empNo}`,
        empNo,
        name: String(data.nameTh || empNo),
        role,
        position: String(data.position || ''),
        department: dept,
        lineUserId: lineId,
      });
    });
  }

  if (usersSnap) {
    usersSnap.docs.forEach((d) => {
      const data = d.data();
      const lineId = String(data.lineUserId || '').trim();
      if (!lineId) return;
      const uid = String(data.uid || d.id);
      const empNo = String(data.employeeCode || '').trim().toUpperCase();
      const dept = String(data.department || '');
      const resolvedRole = resolveRoleFromPosition(
        data.position,
        data.role,
        dept,
        { uid, employeeCode: empNo, empNo, email: data.email }
      );
      const key = empNo ? `emp:${empNo}` : uid;
      byKey.set(key, {
        uid,
        empNo,
        name: String(data.name || empNo || uid),
        role: resolvedRole,
        position: String(data.position || ''),
        department: dept,
        lineUserId: lineId,
      });
    });
  }

  return Array.from(byKey.values());
}

export async function resolveLineRecipientsForStage(params: {
  req: Pick<
    DocumentRequest,
    | 'formType'
    | 'requesterUid'
    | 'requesterEmployeeCode'
    | 'requesterName'
    | 'requesterDepartment'
    | 'formData'
  >;
  nextStatus: string;
  extraText?: string;
  excludeUid?: string;
}): Promise<{
  stepUserIds: string[];
  stepNames: string[];
  mentionUserIds: string[];
  mentionNames: string[];
}> {
  const candidates = await listLineLinkedCandidates();
  if (candidates.length === 0) {
    return {
      stepUserIds: [],
      stepNames: [],
      mentionUserIds: [],
      mentionNames: [],
    };
  }

  const reqEmpCode = String(
    params.req.requesterEmployeeCode ||
      params.req.formData?.employeeCode ||
      ''
  )
    .trim()
    .toUpperCase();

  const stepMatches: LineStaffCandidate[] = [];
  const nextStatus = params.nextStatus;
  const reqDivision = extractDivisionFromDepartment(
    params.req.requesterDepartment
  );

  if (nextStatus === 'pending_dept_head') {
    const sameDeptSupervisors = candidates.filter(
      (c) =>
        (c.role === 'dept_head' || c.role === 'manager') &&
        samePrimaryDepartment(c.department, params.req.requesterDepartment)
    );
    const deptHeads = sameDeptSupervisors.filter((c) => c.role === 'dept_head');
    const divMatched = reqDivision
      ? sameDeptSupervisors.filter((c) => {
          const cDiv = extractDivisionFromDepartment(c.department);
          return cDiv === reqDivision || (reqDivision === 'qms' && cDiv === 'qa');
        })
      : [];

    if (divMatched.length > 0) {
      stepMatches.push(...divMatched, ...deptHeads);
    } else {
      stepMatches.push(...sameDeptSupervisors);
    }
  } else if (nextStatus === 'pending_hr') {
    for (const c of candidates) {
      const hrMatch = isHrApproverUser(c);
      const itMatch =
        params.req.formType === 'F-GA-007' &&
        isItOfficerUser({
          uid: c.uid,
          employeeCode: c.empNo,
          position: c.position,
        });
      if (hrMatch || itMatch) {
        stepMatches.push(c);
      }
    }
  } else if (nextStatus === 'pending_manager') {
    const sameDeptManagers = candidates.filter(
      (c) =>
        c.role === 'manager' &&
        samePrimaryDepartment(c.department, params.req.requesterDepartment)
    );
    const mgmtExecs = candidates.filter((c) =>
      samePrimaryDepartment(c.department, 'Management') &&
      (c.role === 'admin' || c.role === 'manager')
    );
    if (sameDeptManagers.length > 0) {
      stepMatches.push(...sameDeptManagers, ...mgmtExecs);
    } else {
      const sameDeptHeads = candidates.filter(
        (c) =>
          c.role === 'dept_head' &&
          samePrimaryDepartment(c.department, params.req.requesterDepartment)
      );
      stepMatches.push(...sameDeptHeads, ...mgmtExecs);
    }
  } else if (nextStatus === 'completed') {
    for (const c of candidates) {
      const hrMatch = isHrApproverUser(c);
      const itMatch =
        params.req.formType === 'F-GA-007' &&
        isItOfficerUser({
          uid: c.uid,
          employeeCode: c.empNo,
          position: c.position,
        });
      const deptHeadMatch =
        (c.role === 'dept_head' || c.role === 'manager') &&
        samePrimaryDepartment(c.department, params.req.requesterDepartment);
      if (hrMatch || itMatch || deptHeadMatch) {
        stepMatches.push(c);
      }
    }
  } else if (nextStatus === 'approved' || nextStatus === 'rejected') {
    for (const c of candidates) {
      if (
        c.uid === params.req.requesterUid ||
        (reqEmpCode && c.empNo === reqEmpCode)
      ) {
        stepMatches.push(c);
      }
    }
  }

  if (stepMatches.length === 0 && nextStatus.startsWith('pending_')) {
    for (const c of candidates) {
      if (c.role === 'admin') {
        stepMatches.push(c);
      }
    }
  }

  const filteredStep = stepMatches.filter((c) => c.uid !== params.excludeUid);
  const stepUserIds = Array.from(new Set(filteredStep.map((c) => c.lineUserId)));
  const stepNames = Array.from(
    new Set(
      filteredStep.map((c) => (c.empNo ? `${c.name} (${c.empNo})` : c.name))
    )
  );

  // Detect @mentions or employee codes/names in comments or form text
  const combinedMentionSource = [
    params.extraText || '',
    typeof params.req.formData?.details === 'string'
      ? params.req.formData.details
      : '',
    typeof params.req.formData?.reason === 'string'
      ? params.req.formData.reason
      : '',
    typeof params.req.formData?.purpose === 'string'
      ? params.req.formData.purpose
      : '',
  ]
    .join(' ')
    .trim();

  const mentionMatches: LineStaffCandidate[] = [];
  if (combinedMentionSource) {
    const upperText = combinedMentionSource.toUpperCase();
    for (const c of candidates) {
      if (c.uid === params.excludeUid || stepUserIds.includes(c.lineUserId)) {
        continue;
      }
      const codeHit = c.empNo && upperText.includes(c.empNo);
      const shortName = c.name
        .replace(/^(นาย|นางสาว|นาง|ว่าที่\s*ร\.ต\.)\s*/i, '')
        .trim();
      const atNameHit =
        (shortName && combinedMentionSource.includes(`@${shortName}`)) ||
        (c.name && combinedMentionSource.includes(`@${c.name}`));
      if (codeHit || atNameHit) {
        mentionMatches.push(c);
      }
    }
  }

  const mentionUserIds = Array.from(
    new Set(mentionMatches.map((c) => c.lineUserId))
  );
  const mentionNames = Array.from(
    new Set(
      mentionMatches.map((c) => (c.empNo ? `${c.name} (${c.empNo})` : c.name))
    )
  );

  return {
    stepUserIds,
    stepNames,
    mentionUserIds,
    mentionNames,
  };
}

async function dispatchTargetedWorkflowLine(params: {
  req: DocumentRequest;
  eventType: LineFlexEventType;
  nextStatus: string;
  statusLabel: string;
  actorName?: string;
  comment?: string;
  timestampIso?: string;
  extraText?: string;
  excludeUid?: string;
  forceTitle?: string;
}): Promise<void> {
  const formTitle =
    params.forceTitle || FORM_TITLE_TH[params.req.formType] || params.req.formType;
  const resolved = await resolveLineRecipientsForStage({
    req: params.req,
    nextStatus: params.nextStatus,
    extraText: [params.comment || '', params.extraText || ''].join(' '),
    excludeUid: params.excludeUid,
  });

  const canApproveFromLine =
    params.nextStatus.startsWith('pending_') &&
    ['submitted', 'approved_dept_head', 'approved_hr'].includes(params.eventType);

  const groupTag = `กลุ่ม LINE (${DEFAULT_LINE_GROUP_ID.slice(0, 10)}...)`;
  const stepRecipientLabel =
    resolved.stepNames.length > 0
      ? `${resolved.stepNames.slice(0, 3).join(', ')} + ${groupTag}`
      : groupTag;

  await sendAndLogLineFlex({
    eventType: params.eventType,
    requestId: params.req.id,
    docNumber: params.req.docNumber,
    formType: params.req.formType,
    formTitle,
    requesterUid: params.req.requesterUid,
    requesterName: params.req.requesterName,
    requesterDepartment: params.req.requesterDepartment,
    statusLabel: params.statusLabel,
    expectedStep: params.nextStatus,
    includeApprovalActions: canApproveFromLine,
    recipientLabel: stepRecipientLabel,
    recipientNames: stepRecipientLabel,
    toUserIds: resolved.stepUserIds,
    sendToDefaultTargetAlso: true,
    actorName: params.actorName,
    comment: params.comment,
    timestampIso: params.timestampIso,
  });

  if (resolved.mentionUserIds.length > 0) {
    const mentionLabel = resolved.mentionNames.slice(0, 3).join(', ');
    await sendAndLogLineFlex({
      eventType: 'mentioned',
      requestId: params.req.id,
      docNumber: params.req.docNumber,
      formType: params.req.formType,
      formTitle,
      requesterUid: params.req.requesterUid,
      requesterName: params.req.requesterName,
      requesterDepartment: params.req.requesterDepartment,
      statusLabel: params.statusLabel,
      recipientLabel: mentionLabel,
      recipientNames: mentionLabel,
      toUserIds: resolved.mentionUserIds,
      sendToDefaultTargetAlso: false,
      actorName: params.actorName,
      comment: params.comment,
      timestampIso: params.timestampIso,
    });
  }
}

export async function sendAndLogLineFlex(params: {
  eventType: LineFlexEventType;
  requestId: string;
  docNumber: string;
  formType: string;
  formTitle?: string;
  requesterUid?: string;
  requesterName: string;
  requesterDepartment: string;
  statusLabel: string;
  expectedStep?: string;
  includeApprovalActions?: boolean;
  recipientLabel?: string;
  recipientNames?: string;
  toUserIds?: string[];
  sendToDefaultTargetAlso?: boolean;
  actorName?: string;
  comment?: string;
  timestampIso?: string;
}): Promise<LineNotificationRecord> {
  const flexPayload = buildDocFlowLineFlexPayload(params);
  const hasPrivateTargets = Boolean(params.toUserIds && params.toUserIds.length > 0);
  const sendGroup = params.sendToDefaultTargetAlso ?? true;
  const delivery = await dispatchLineFlexToServer(flexPayload, {
    toUserIds: params.toUserIds,
    sendToDefaultTargetAlso: sendGroup,
  });
  const lineId = createId('line');
  const sentAt = new Date().toISOString();

  const recordData = {
    requestId: clampString(params.requestId, 128) || 'test-preview',
    docNumber: clampString(params.docNumber, 40) || null,
    formType: clampString(params.formType, 32) || null,
    eventTitle: clampString(flexPayload.altText, 200),
    requesterUid: params.requesterUid
      ? clampString(params.requesterUid, 128)
      : null,
    requesterName: clampString(params.requesterName, 200) || null,
    requesterDepartment: clampString(params.requesterDepartment, 120) || null,
    recipientNames: params.recipientNames
      ? clampString(params.recipientNames, 500)
      : null,
    deliveryMode: clampString(
      delivery.mode || (hasPrivateTargets ? 'private_push' : 'broadcast'),
      40
    ),
    targetUrl: clampString(buildRequestDeepLink(params.requestId), 300) || APP_PUBLIC_URL,
    flexJson: JSON.stringify(flexPayload, null, 2).slice(0, 19500),
    deliveryStatus: delivery.deliveryStatus,
    statusMessage: clampString(delivery.statusMessage, 500),
    sentAt,
  };

  try {
    await setDoc(doc(db, 'line_notifications', lineId), recordData);
  } catch (error) {
    console.error('Failed to persist LINE Flex log:', error);
  }

  return {
    id: lineId,
    ...recordData,
  };
}

export async function listLineNotifications(
  user: AppUser
): Promise<LineNotificationRecord[]> {
  try {
    const visibleRequests = await listRequestsForUser(user);
    const visibleIds = new Set(visibleRequests.map((r) => r.id));

    const q = query(
      collection(db, 'line_notifications'),
      orderBy('sentAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const n = d.data();
        return {
          id: d.id,
          requestId: String(n.requestId || ''),
          docNumber: n.docNumber ?? null,
          formType: n.formType ?? null,
          eventTitle: String(n.eventTitle || ''),
          requesterUid: n.requesterUid ?? null,
          requesterName: n.requesterName ?? null,
          requesterDepartment: n.requesterDepartment ?? null,
          recipientNames: n.recipientNames ?? null,
          deliveryMode: n.deliveryMode ?? null,
          targetUrl: String(n.targetUrl || APP_PUBLIC_URL),
          flexJson: String(n.flexJson || ''),
          deliveryStatus:
            (n.deliveryStatus as LineNotificationRecord['deliveryStatus']) ||
            'queued_no_token',
          statusMessage: n.statusMessage ?? null,
          sentAt: String(n.sentAt || ''),
        };
      })
      .filter(
        (n) =>
          isSuperAdminIdentity(user) ||
          (n.requestId !== 'test-preview' && visibleIds.has(n.requestId))
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'line_notifications');
  }
}

export function buildBellNotificationsForUser(
  user: AppUser,
  visibleRequests: DocumentRequest[]
): BellNotificationItem[] {
  const level = getUserAccessLevel(user);
  const userIsIt = isItOfficerUser(user);
  const items: BellNotificationItem[] = [];

  for (const req of visibleRequests.slice(0, 40)) {
    const formTitle = FORM_TITLE_TH[req.formType] || req.formType;
    const isOwn = isOwnRequest(user, req);
    const isItRequest = req.formType === 'F-GA-007';
    const isFingerScanRequest = req.formType === 'F-HR-011';
    const statusLabel =
      isFingerScanRequest && req.status === 'approved'
        ? 'อนุมัติเรียบร้อยแล้ว (ครบ 2 ขั้นตอน)'
        : isItRequest && req.status === 'pending_hr'
        ? 'รอฝ่ายบุคคล / เจ้าหน้าที่ IT (SAT0417) อนุมัติ'
        : STATUS_TH_SHORT[req.status] || req.status;

    let category: BellNotificationItem['category'] = 'status_update';
    let title = statusLabel;
    let message = `${req.docNumber} · ${formTitle}`;

    if (level === 'admin') {
      if (
        ['pending_dept_head', 'pending_hr', 'pending_manager'].includes(
          req.status
        )
      ) {
        category = 'action_required';
        title = `รอดำเนินการ: ${statusLabel}`;
      } else {
        category = 'department';
      }
      message = `${req.docNumber} (${formTitle}) · ${req.requesterName} [${req.requesterDepartment}]`;
    } else if (level === 'hr' && req.status === 'pending_hr') {
      category = 'action_required';
      title = isItRequest
        ? 'รอฝ่ายบุคคล / เจ้าหน้าที่ IT อนุมัติ (F-GA-007)'
        : 'รอฝ่ายบุคคล/บัญชีตรวจสอบ';
      message = `${req.docNumber} (${formTitle}) · ${req.requesterName} [${req.requesterDepartment}]`;
    } else if (userIsIt && isItRequest && req.status === 'pending_hr') {
      category = 'action_required';
      title = 'รอเจ้าหน้าที่ IT (SAT0417) อนุมัติโดยตรง';
      message = `${req.docNumber} (${formTitle}) · ${req.requesterName} [${req.requesterDepartment}]`;
    } else if (level === 'supervisor' && !isOwn) {
      const isSupLed = isSupervisorLedDepartment(req.requesterDepartment);
      const needsMyAction =
        (user.role === 'dept_head' && req.status === 'pending_dept_head') ||
        (user.role === 'manager' &&
          (req.status === 'pending_manager' ||
            (isSupLed && req.status === 'pending_dept_head')));

      if (needsMyAction) {
        category = 'action_required';
        title = 'คำร้องผู้ใต้บังคับบัญชารอคุณอนุมัติ';
      } else {
        category = 'status_update';
        title = statusLabel;
      }
      message = `${req.docNumber} (${formTitle}) · ${req.requesterName}`;
    } else {
      if (req.status === 'approved' && !isFingerScanRequest) {
        category = 'action_required';
        title = 'อนุมัติแล้ว! รอคุณยืนยันรับเอกสาร';
      } else if (req.status === 'rejected') {
        category = 'status_update';
        title = 'เอกสารถูกปฏิเสธ / ส่งกลับแก้ไข';
        message = `${req.docNumber} (${formTitle}) · เหตุผล: ${req.rejectedReason || '-'}`;
      } else {
        category = 'status_update';
        title = `คำร้องของคุณ: ${statusLabel}`;
      }
    }

    items.push({
      id: `req-${req.id}-${req.status}-${new Date(req.updatedAt || req.createdAt).getTime()}`,
      requestId: req.id,
      docNumber: req.docNumber,
      formType: req.formType,
      title,
      message,
      category,
      requesterName: req.requesterName,
      requesterDepartment: req.requesterDepartment,
      status: req.status,
      createdAt: new Date(req.updatedAt || req.createdAt).toISOString(),
    });
  }

  return items;
}

export async function repairAndSyncDatabase(): Promise<{
  employeesSynced: number;
  usersRestored: number;
  logsRestored: number;
  emailsRestored: number;
  lineGroupConfigured: string;
}> {
  const nowIso = new Date().toISOString();
  const employeesSynced = await syncCorporateDirectoryToFirestore();

  await setDoc(doc(db, 'test', 'connection'), {
    ok: true,
    updatedAt: nowIso,
  }).catch(() => {});

  await setDoc(doc(db, 'app_settings', 'line'), {
    defaultGroupId: DEFAULT_LINE_GROUP_ID,
    groupIds: [DEFAULT_LINE_GROUP_ID],
    notifyGroupOnEvents: true,
    updatedAt: nowIso,
  }).catch(() => {});

  const [empSnap, userSnap, reqSnap, emailSnap] = await Promise.all([
    getDocs(collection(db, 'employees')),
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'requests')),
    getDocs(collection(db, 'email_notifications')),
  ]);

  const empMap = new Map<string, Record<string, any>>();
  empSnap.forEach((d) => empMap.set(d.id, d.data() || {}));

  const existingUsers = new Set<string>();
  for (const uDoc of userSnap.docs) {
    existingUsers.add(uDoc.id);
    const uData = uDoc.data() || {};
    const empCode = String(uData.employeeCode || '').trim().toUpperCase();
    const preferredEmail = empCode
      ? CORPORATE_EMAIL_BY_EMP.get(empCode) || empMap.get(empCode)?.email
      : null;
    if (
      preferredEmail &&
      (!uData.email || String(uData.email).endsWith('@suminoaapico.local'))
    ) {
      await setDoc(doc(db, 'users', uDoc.id), {
        ...uData,
        email: clampString(preferredEmail, 200),
      }).catch(() => {});
    }
  }

  const existingEmailReqIds = new Set<string>();
  emailSnap.forEach((d) => {
    const rid = String(d.data()?.requestId || '');
    if (rid) existingEmailReqIds.add(rid);
  });

  let usersRestored = 0;
  let logsRestored = 0;
  let emailsRestored = 0;

  for (const rDoc of reqSnap.docs) {
    const r = docToRequest(rDoc.id, rDoc.data());
    const reqCode = String(r.requesterEmployeeCode || '').trim().toUpperCase();
    if (r.requesterUid && !existingUsers.has(r.requesterUid) && reqCode && empMap.has(reqCode)) {
      const e = empMap.get(reqCode)!;
      const dept = e.division ? `${e.department} (${e.division})` : String(e.department || r.requesterDepartment);
      await setDoc(doc(db, 'users', r.requesterUid), {
        uid: r.requesterUid,
        name: String(e.nameTh || r.requesterName),
        email: resolvePreferredCorporateEmail(e.email, r.requesterEmail, reqCode),
        employeeCode: reqCode,
        position: String(e.position || ''),
        department: dept,
        role: resolveRoleFromPosition(e.position, e.role, dept),
        createdAt: r.createdAt || nowIso,
      }).catch(() => {});
      existingUsers.add(r.requesterUid);
      usersRestored += 1;
    }

    const logsSnap = await getDocs(collection(db, 'requests', r.id, 'logs'));
    if (logsSnap.empty) {
      await setDoc(doc(db, 'requests', r.id, 'logs', `log_restore_${Date.now()}`), {
        requestId: r.id,
        actorUid: r.requesterUid || 'system',
        actorName: r.requesterName || 'ผู้ยื่นคำร้อง',
        actorRole: 'employee',
        action: 'submitted',
        comment: 'กู้คืนบันทึกการยื่นคำร้องเอกสาร',
        signatureUrl: r.requesterSignatureUrl || null,
        createdAt: r.createdAt || nowIso,
      }).catch(() => {});
      logsRestored += 1;
    }

    if (
      ['pending_dept_head', 'pending_hr', 'pending_manager', 'approved', 'completed', 'rejected'].includes(r.status) &&
      !existingEmailReqIds.has(r.id)
    ) {
      const stageForRestore =
        r.status === 'completed' ? 'approved' : (r.status as 'pending_dept_head' | 'pending_hr' | 'pending_manager' | 'approved' | 'rejected');
      const restoredNotif = await createFormalStageEmailNotification({
        req: r,
        stage: stageForRestore,
        nowIso: r.updatedAt || r.createdAt || nowIso,
      });
      if (restoredNotif) {
        existingEmailReqIds.add(r.id);
        emailsRestored += 1;
      }
    }
  }

  return {
    employeesSynced,
    usersRestored,
    logsRestored,
    emailsRestored,
    lineGroupConfigured: DEFAULT_LINE_GROUP_ID,
  };
}

export interface LineGroupSettingsDoc {
  defaultGroupId: string;
  groupIds: string[];
  notifyGroupOnEvents: boolean;
  updatedAt: string;
}

export async function getLineSettingsFromFirestore(): Promise<LineGroupSettingsDoc> {
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'line'));
    if (snap.exists()) {
      const d = snap.data() || {};
      const defaultGroupId = clampString(
        d.defaultGroupId || DEFAULT_LINE_GROUP_ID,
        64
      );
      const rawGroupIds = Array.isArray(d.groupIds)
        ? d.groupIds.map((x: unknown) => clampString(x, 64)).filter(Boolean)
        : [];
      const groupIds = Array.from(
        new Set([defaultGroupId, ...rawGroupIds])
      ).slice(0, 10);
      return {
        defaultGroupId: defaultGroupId || DEFAULT_LINE_GROUP_ID,
        groupIds: groupIds.length > 0 ? groupIds : [DEFAULT_LINE_GROUP_ID],
        notifyGroupOnEvents:
          typeof d.notifyGroupOnEvents === 'boolean'
            ? d.notifyGroupOnEvents
            : true,
        updatedAt: String(d.updatedAt || ''),
      };
    }
  } catch {
    // fallback below
  }
  return {
    defaultGroupId: DEFAULT_LINE_GROUP_ID,
    groupIds: [DEFAULT_LINE_GROUP_ID],
    notifyGroupOnEvents: true,
    updatedAt: '',
  };
}

export async function saveLineSettingsToFirestore(params: {
  defaultGroupId: string;
  groupIds?: string[];
  notifyGroupOnEvents: boolean;
}): Promise<LineGroupSettingsDoc> {
  const defaultGroupId =
    clampString(params.defaultGroupId, 64) || DEFAULT_LINE_GROUP_ID;
  const extraIds = (params.groupIds || [])
    .map((x) => clampString(x, 64))
    .filter(Boolean);
  const groupIds = Array.from(new Set([defaultGroupId, ...extraIds])).slice(
    0,
    10
  );
  const payload: LineGroupSettingsDoc = {
    defaultGroupId,
    groupIds,
    notifyGroupOnEvents: Boolean(params.notifyGroupOnEvents),
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'app_settings', 'line'), payload);
  return payload;
}

