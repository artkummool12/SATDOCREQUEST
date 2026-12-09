import type { LineProfilePayload } from './firestore-db';

export const LINE_CALLBACK_URLS = {
  dev: 'https://ais-dev-bjxn3ytslakrb3iv6chgcg-272762608383.asia-southeast1.run.app/api/line/callback',
  shared:
    'https://ais-pre-bjxn3ytslakrb3iv6chgcg-272762608383.asia-southeast1.run.app/api/line/callback',
  netlify: 'https://sat-docummentrequest.netlify.app/api/line/callback',
};

export function getDisplayCallbackUrls(serverRedirectUri?: string | null): string[] {
  const originUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/api/line/callback`
      : null;
  return Array.from(
    new Set(
      [
        serverRedirectUri || null,
        originUrl,
        LINE_CALLBACK_URLS.netlify,
        LINE_CALLBACK_URLS.dev,
        LINE_CALLBACK_URLS.shared,
      ].filter((v): v is string => Boolean(v))
    )
  );
}

export interface LineAuthUrlResponse {
  ok: boolean;
  configured: boolean;
  url?: string;
  redirectUri?: string;
  message?: string;
}

export async function fetchLineLoginAuthUrl(): Promise<LineAuthUrlResponse> {
  try {
    const originParam =
      typeof window !== 'undefined'
        ? `?origin=${encodeURIComponent(window.location.origin)}`
        : '';
    const res = await fetch(`/api/line/auth-url${originParam}`, {
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    return {
      ok: Boolean(res.ok && json?.ok),
      configured: Boolean(json?.configured),
      url: typeof json?.url === 'string' ? json.url : undefined,
      redirectUri:
        typeof json?.redirectUri === 'string' ? json.redirectUri : undefined,
      message: typeof json?.message === 'string' ? json.message : undefined,
    };
  } catch {
    return {
      ok: false,
      configured: false,
      message: 'ไม่สามารถเชื่อมต่อ Endpoint LINE Login ได้',
    };
  }
}

export function isAllowedOAuthOrigin(origin: string): boolean {
  if (!origin) return false;
  if (typeof window !== 'undefined' && origin === window.location.origin) {
    return true;
  }
  return (
    origin.endsWith('.run.app') ||
    origin.endsWith('.netlify.app') ||
    origin.includes('localhost')
  );
}

export function openLineOAuthPopup(providerUrl: string): Window | null {
  return window.open(
    providerUrl,
    'line_oauth_popup',
    'width=520,height=680,menubar=no,toolbar=no,status=no'
  );
}

export type LineOAuthMessageEvent =
  | { type: 'LINE_OAUTH_SUCCESS'; lineProfile: LineProfilePayload }
  | { type: 'LINE_OAUTH_ERROR'; message: string };
