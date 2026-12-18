export type SystemRole = 'employee' | 'dept_head' | 'hr' | 'manager' | 'admin';

export type AccessLevel = 'admin' | 'hr' | 'supervisor' | 'staff' | 'employee';

export function isHrDepartment(department?: string | null): boolean {
  const dept = String(department || '').trim();
  return /\bhr\b|hr\/ga|ฝ่ายบุคคล|ทรัพยากรบุคคล/i.test(dept);
}

export function isStaffPosition(position?: string | null): boolean {
  return /\b(?:staff|satff)\b/i.test(String(position || '').trim());
}

export function extractPrimaryDepartment(department?: string | null): string {
  const raw = String(department || '').trim();
  if (!raw) return '';
  return raw.split('(')[0].trim().toLowerCase();
}

export function extractDivisionFromDepartment(department?: string | null): string {
  const raw = String(department || '').trim();
  const match = raw.match(/\(([^)]+)\)/);
  return match ? match[1].trim().toLowerCase() : '';
}

export function samePrimaryDepartment(
  deptA?: string | null,
  deptB?: string | null
): boolean {
  const a = extractPrimaryDepartment(deptA);
  const b = extractPrimaryDepartment(deptB);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.startsWith(`${b} /`) || b.startsWith(`${a} /`)) return true;
  if (
    (a === 'sales / purchasing / pe' && b === 'production engineering') ||
    (b === 'sales / purchasing / pe' && a === 'production engineering')
  ) {
    return true;
  }
  if (
    (isHrDepartment(deptA) || a === 'administration') &&
    (isHrDepartment(deptB) || b === 'administration')
  ) {
    return true;
  }
  if (
    (a === 'qa/qc' && b === 'qms') ||
    (b === 'qa/qc' && a === 'qms')
  ) {
    return true;
  }
  if (
    (a.startsWith('accounting') && b.startsWith('accounting'))
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether a department is headed by Supervisor (role: 'manager') without a separate Assistant Manager,
 * so its department Supervisor can approve step 1 (pending_dept_head) as well as receive step-1 routing.
 */
export function isSupervisorLedDepartment(department?: string | null): boolean {
  const primary = extractPrimaryDepartment(department);
  return (
    primary === 'qa/qc' ||
    primary === 'qms' ||
    primary === 'accounting' ||
    primary === 'accounting/finance'
  );
}

export function canSupervisorActAsDeptHead(
  user: {
    role?: string | null;
    department?: string | null;
  } | null | undefined,
  targetDepartment?: string | null
): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'dept_head') return true;
  if (
    user.role === 'manager' &&
    isSupervisorLedDepartment(targetDepartment) &&
    samePrimaryDepartment(user.department, targetDepartment)
  ) {
    return true;
  }
  return false;
}

export function isSuperAdminIdentity(
  user?: {
    uid?: string | null;
    employeeCode?: string | null;
    empNo?: string | null;
    email?: string | null;
    role?: string | null;
    position?: string | null;
  } | null
): boolean {
  if (!user) return false;
  const code = String(user.employeeCode || user.empNo || '')
    .trim()
    .toUpperCase();
  const uid = String(user.uid || '').trim().toUpperCase();
  const email = String(user.email || '').trim().toLowerCase();
  const pos = String(user.position || '').trim();
  if (
    code === 'SAT0417' ||
    uid === 'EMP:SAT0417' ||
    email === 'admin.it@suminoaapico.com' ||
    email === 'it.sumino.apico@gmail.com' ||
    /administrator/i.test(pos)
  ) {
    return true;
  }
  if (/\b(?:plant\s*manager|managing\s*director)\b/i.test(pos)) {
    return false;
  }
  return user.role === 'admin' && (!code || code === 'SAT0417');
}

/**
 * Automatically maps corporate job positions & departments to system roles:
 * - Super admins (SAT0417 / admin.it@suminoaapico.com / it.sumino.apico@gmail.com) -> 'admin'
 * - Position containing "Administrator" -> 'admin'
 * - Position containing "Assistant Manager" / "Assistmanager" / "Asst. Manager" -> 'dept_head'
 * - Managing Director / Plant Manager / Supervisor -> 'manager'
 * - HR / HR/GA officers (excluding Driver) -> 'hr'
 */
export function resolveRoleFromPosition(
  position?: string | null,
  fallbackRole?: string | null,
  department?: string | null,
  identity?: {
    employeeCode?: string | null;
    empNo?: string | null;
    uid?: string | null;
    email?: string | null;
  }
): SystemRole {
  const pos = String(position || '').trim();
  const normalized = String(fallbackRole || '')
    .trim()
    .toLowerCase();

  if (
    /administrator/i.test(pos) ||
    isSuperAdminIdentity(identity) ||
    (normalized === 'admin' &&
      !/\b(?:plant\s*manager|managing\s*director)\b/i.test(pos) &&
      !String(identity?.employeeCode || identity?.empNo || '').trim())
  ) {
    return 'admin';
  }

  if (/\b(?:plant\s*manager|managing\s*director)\b/i.test(pos)) {
    return 'manager';
  }

  if (/assist(?:ant)?\s*\.?\s*manager|asst\.?\s*manager/i.test(pos)) {
    return 'dept_head';
  }

  const identityCode = String(identity?.employeeCode || identity?.empNo || '')
    .trim()
    .toUpperCase();
  const identityUid = String(identity?.uid || '').trim().toUpperCase();
  const identityEmail = String(identity?.email || '').trim().toLowerCase();

  if (
    identityCode === 'SAT0009' ||
    identityCode === 'SAT0406' ||
    identityUid === 'EMP:SAT0009' ||
    identityUid === 'EMP:SAT0406' ||
    identityEmail === 'duangrat.t@suminoaapico.com' ||
    identityEmail === 'jariya.p@suminoaapico.com' ||
    (isHrDepartment(department) &&
      !/\bdriver\b|\boperator\b|\btechnician\b|\binterpreter\b|\bsafety\b/i.test(
        pos
      ) &&
      (/\b(?:hr|general affairs|senior officer)\b/i.test(pos) ||
        normalized === 'hr'))
  ) {
    return 'hr';
  }

  if (
    normalized === 'dept_head' ||
    normalized === 'hr' ||
    normalized === 'manager' ||
    normalized === 'employee'
  ) {
    return normalized as SystemRole;
  }

  return 'employee';
}

export function isItOfficerUser(
  user?: {
    uid?: string | null;
    employeeCode?: string | null;
    position?: string | null;
  } | null
): boolean {
  if (!user) return false;
  const empCode = String(user.employeeCode || '').trim().toUpperCase();
  const uid = String(user.uid || '').trim().toUpperCase();
  const pos = String(user.position || '').trim();
  return (
    empCode === 'SAT0417' ||
    uid === 'EMP:SAT0417' ||
    /\bIT\s*Officer\b/i.test(pos)
  );
}

export function isHrApproverUser(
  user?: {
    uid?: string | null;
    employeeCode?: string | null;
    empNo?: string | null;
    email?: string | null;
    role?: string | null;
    position?: string | null;
    department?: string | null;
  } | null
): boolean {
  if (!user) return false;
  if (user.role === 'hr') return true;
  const code = String(user.employeeCode || user.empNo || '').trim().toUpperCase();
  const uid = String(user.uid || '').trim().toUpperCase();
  const email = String(user.email || '').trim().toLowerCase();
  if (
    code === 'SAT0009' ||
    code === 'SAT0406' ||
    uid === 'EMP:SAT0009' ||
    uid === 'EMP:SAT0406' ||
    email === 'duangrat.t@suminoaapico.com' ||
    email === 'jariya.p@suminoaapico.com'
  ) {
    return true;
  }
  if (
    isHrDepartment(user.department) &&
    !/\bdriver\b|\boperator\b|\btechnician\b|\binterpreter\b|\bsafety\b/i.test(
      String(user.position || '')
    ) &&
    user.role !== 'dept_head' &&
    user.role !== 'manager'
  ) {
    return /\b(?:hr|general affairs|senior officer)\b/i.test(
      String(user.position || '')
    );
  }
  return false;
}

export function canAccessEmployeeDatabaseMenu(
  user?: {
    uid?: string | null;
    employeeCode?: string | null;
    email?: string | null;
    role?: string | null;
    position?: string | null;
    department?: string | null;
  } | null
): boolean {
  if (!user) return false;
  const dept = String(user.department || '').trim();
  return isSuperAdminIdentity(user) || /administrator/i.test(dept);
}

export function getUserAccessLevel(user: {
  uid?: string | null;
  employeeCode?: string | null;
  email?: string | null;
  role?: string | null;
  position?: string | null;
  department?: string | null;
}): AccessLevel {
  if (isSuperAdminIdentity(user)) return 'admin';
  if (isHrApproverUser(user)) return 'hr';
  if (user.role === 'dept_head' || user.role === 'manager') return 'supervisor';
  if (isStaffPosition(user.position)) return 'staff';
  return 'employee';
}

export function isOwnRequest(
  user?: {
    uid: string;
    employeeCode?: string | null;
  } | null,
  req?: {
    requesterUid: string;
    requesterEmployeeCode?: string | null;
    formData?: Record<string, unknown> | null;
  } | null
): boolean {
  if (!user || !req) return false;
  if (req.requesterUid === user.uid) return true;

  const userEmpCode = String(user.employeeCode || '').trim().toUpperCase();
  if (!userEmpCode) return false;

  const reqMetaEmpCode = String(req.requesterEmployeeCode || '')
    .trim()
    .toUpperCase();
  const reqFormEmpCode = String(
    (req.formData as Record<string, unknown> | undefined)?.employeeCode || ''
  )
    .trim()
    .toUpperCase();

  return reqMetaEmpCode === userEmpCode || reqFormEmpCode === userEmpCode;
}

export function canUserViewRequest(
  user: {
    uid: string;
    employeeCode?: string | null;
    email?: string | null;
    role?: string | null;
    position?: string | null;
    department?: string | null;
  },
  req: {
    formType?: string | null;
    status?: string | null;
    requesterUid: string;
    requesterEmployeeCode?: string | null;
    requesterDepartment: string;
    formData?: Record<string, unknown> | null;
  }
): boolean {
  // Super Admin (SAT0417) sees all requests across the organization
  if (isSuperAdminIdentity(user)) {
    return true;
  }

  // Every user always sees their own submitted requests
  if (isOwnRequest(user, req)) {
    return true;
  }

  // Approvers can access a request ONLY while it is currently waiting at their exact approval stage
  if (
    req.status === 'pending_dept_head' &&
    canSupervisorActAsDeptHead(user, req.requesterDepartment)
  ) {
    return true;
  }

  if (
    req.status === 'pending_hr' &&
    (isHrApproverUser(user) ||
      (req.formType === 'F-GA-007' && isItOfficerUser(user)))
  ) {
    return true;
  }

  if (req.status === 'pending_manager' && user.role === 'manager') {
    return true;
  }

  return false;
}
