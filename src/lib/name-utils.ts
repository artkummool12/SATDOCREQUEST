const EN_NAME_CACHE_PREFIX = 'docflow_name_en_';

export function containsThaiChars(text?: string | null): boolean {
  return /[\u0E00-\u0E7F]/.test(String(text || ''));
}

export function stripThaiChars(text: string): string {
  return text
    .replace(/[\u0E00-\u0E7F]+/g, '')
    .replace(/\s{2,}/g, ' ');
}

export function normalizeEnglishTitleSpacing(text: string): string {
  return text
    .replace(/\b(Mr|Mrs|Miss|Ms)\.(?=[A-Za-z])/gi, '$1. ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Extracts only the English name from bilingual strings such as:
 * - "นางสาวดวงรัตน์ ธนชัยวงศ์นาถ (Miss Duangrat Thanachaiwongnart)" -> "Miss Duangrat Thanachaiwongnart"
 * - "Mr. Takanori Nakazawa (ทาคาโนริ นากาซาวะ)" -> "Mr. Takanori Nakazawa"
 * - "QC Center (แผนก QA/QC)" -> "QC Center"
 * - "นายอัฐพล สดกลาง" -> ""
 */
export function extractEnglishName(rawName?: string | null): string {
  const raw = String(rawName || '').trim();
  if (!raw) return '';

  // 1. Check parenthetical segments containing English letters and no Thai characters
  const parenMatches = Array.from(raw.matchAll(/\(([^)]+)\)/g));
  for (const m of parenMatches) {
    const inner = m[1].trim();
    if (/[A-Za-z]/.test(inner) && !containsThaiChars(inner)) {
      return normalizeEnglishTitleSpacing(inner);
    }
  }

  // 2. Strip any parenthetical segments that contain Thai, then strip Thai characters
  const withoutThaiParens = raw.replace(/\([^)]*[\u0E00-\u0E7F][^)]*\)/g, ' ');
  const cleaned = withoutThaiParens
    .replace(/[\u0E00-\u0E7F]+/g, ' ')
    .replace(/[()]/g, ' ')
    .replace(/^\s*[/\-·|]+\s*|\s*[/\-·|]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (/[A-Za-z]/.test(cleaned)) {
    return normalizeEnglishTitleSpacing(cleaned);
  }

  return '';
}

export function splitEnglishNameParts(englishName?: string | null): {
  firstName: string;
  lastName: string;
} {
  const clean = normalizeEnglishTitleSpacing(String(englishName || ''));
  if (!clean) return { firstName: '', lastName: '' };
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }
  return {
    firstName: parts.slice(0, -1).join(' '),
    lastName: parts[parts.length - 1],
  };
}

export function cacheEmployeeEnglishName(
  uid?: string | null,
  employeeCode?: string | null,
  englishName?: string | null
): void {
  if (typeof window === 'undefined') return;
  const clean = normalizeEnglishTitleSpacing(String(englishName || ''));
  if (!clean || containsThaiChars(clean) || !/[A-Za-z]/.test(clean)) return;
  try {
    if (uid) {
      window.localStorage.setItem(`${EN_NAME_CACHE_PREFIX}${uid}`, clean);
    }
    const code = String(employeeCode || '').trim().toUpperCase();
    if (code) {
      window.localStorage.setItem(`${EN_NAME_CACHE_PREFIX}emp:${code}`, clean);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function readCachedEmployeeEnglishName(
  uid?: string | null,
  employeeCode?: string | null
): string {
  if (typeof window === 'undefined') return '';
  try {
    if (uid) {
      const byUid = window.localStorage.getItem(`${EN_NAME_CACHE_PREFIX}${uid}`);
      if (byUid && !containsThaiChars(byUid)) return byUid;
    }
    const code = String(employeeCode || '').trim().toUpperCase();
    if (code) {
      const byCode = window.localStorage.getItem(
        `${EN_NAME_CACHE_PREFIX}emp:${code}`
      );
      if (byCode && !containsThaiChars(byCode)) return byCode;
    }
    return '';
  } catch {
    return '';
  }
}

export function resolveUserEnglishName(
  user?: {
    uid?: string | null;
    name?: string | null;
    employeeCode?: string | null;
  } | null
): string {
  if (!user) return '';
  const extracted = extractEnglishName(user.name);
  if (extracted) return extracted;
  return readCachedEmployeeEnglishName(user.uid, user.employeeCode);
}
