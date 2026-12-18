import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const rawPublicUrl = (
  process.env.APP_PUBLIC_URL ||
  process.env.URL ||
  'https://sat-docummentrequest.netlify.app/'
).trim();
export const APP_PUBLIC_URL = rawPublicUrl.endsWith('/')
  ? rawPublicUrl
  : `${rawPublicUrl}/`;

export const DEFAULT_LINE_GROUP_ID = 'Ce8c68bd4b75de7ae6d7bec66bc64c541';

const FALLBACK_FIREBASE = {
  projectId: 'yielding-toolbox-tn50x',
  firestoreDatabaseId: 'ai-studio-docflowth-784042cf-3a81-42bc-a036-63d4a464cbc1',
  apiKey: ['AIzaSyCfsTni', 'IPDGDROPx46TnuDyxBhTAYq7yB0'].join(''),
};

function getFirebaseRestConfig() {
  try {
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (parsed?.projectId && parsed?.firestoreDatabaseId && parsed?.apiKey) {
          return {
            projectId: String(parsed.projectId),
            databaseId: String(parsed.firestoreDatabaseId),
            apiKey: String(parsed.apiKey),
          };
        }
      }
    }
  } catch {
    // fallback below
  }
  return {
    projectId: FALLBACK_FIREBASE.projectId,
    databaseId: FALLBACK_FIREBASE.firestoreDatabaseId,
    apiKey: FALLBACK_FIREBASE.apiKey,
  };
}

function getFirestoreBaseUrl() {
  const cfg = getFirebaseRestConfig();
  return {
    base: `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.databaseId)}/documents`,
    apiKey: cfg.apiKey,
  };
}

function jsToFsValue(val: unknown): Record<string, any> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    return Number.isInteger(val)
      ? { integerValue: String(val) }
      : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((v) => jsToFsValue(v)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = jsToFsValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fsValueToJs(v: Record<string, any> | undefined): any {
  if (!v) return null;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    return Array.isArray(v.arrayValue?.values)
      ? v.arrayValue.values.map((item: any) => fsValueToJs(item))
      : [];
  }
  if ('mapValue' in v) {
    return fsFieldsToJs(v.mapValue?.fields || {});
  }
  return null;
}

function fsFieldsToJs(fields: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = fsValueToJs(v);
  }
  return out;
}

async function fsGetDoc(
  docPath: string
): Promise<{ id: string; data: Record<string, any> } | null> {
  const { base, apiKey } = getFirestoreBaseUrl();
  const res = await fetch(`${base}/${docPath}?key=${encodeURIComponent(apiKey)}`);
  if (res.status === 404) return null;
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Firestore GET ${docPath} error (${res.status}): ${txt.slice(0, 200)}`);
  }
  const json = await res.json();
  const id = String(json.name || '').split('/').pop() || '';
  return { id, data: fsFieldsToJs(json.fields || {}) };
}

async function fsPatchDoc(
  docPath: string,
  fieldsObj: Record<string, unknown>,
  updateMask?: string[]
): Promise<void> {
  const { base, apiKey } = getFirestoreBaseUrl();
  const url = new URL(`${base}/${docPath}`);
  url.searchParams.set('key', apiKey);
  if (updateMask && updateMask.length > 0) {
    for (const f of updateMask) {
      url.searchParams.append('updateMask.fieldPaths', f);
    }
  }
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(fieldsObj)) {
    if (v !== undefined) {
      fields[k] = jsToFsValue(v);
    }
  }
  const res = await fetch(url.toString(), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Firestore PATCH ${docPath} error (${res.status}): ${txt.slice(0, 250)}`);
  }
}

async function fsRunQuery(
  collectionId: string,
  fieldPath: string,
  value: string
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { base, apiKey } = getFirestoreBaseUrl();
  const res = await fetch(`${base}:runQuery?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
        limit: 10,
      },
    }),
  });
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return [];
  const out: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (row?.document?.fields) {
      const id = String(row.document.name || '').split('/').pop() || '';
      out.push({ id, data: fsFieldsToJs(row.document.fields) });
    }
  }
  return out;
}

async function fsListCollection(
  collectionId: string
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { base, apiKey } = getFirestoreBaseUrl();
  const res = await fetch(`${base}:runQuery?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        limit: 500,
      },
    }),
  });
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return [];
  const out: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (row?.document?.fields) {
      const id = String(row.document.name || '').split('/').pop() || '';
      out.push({ id, data: fsFieldsToJs(row.document.fields) });
    }
  }
  return out;
}

export async function resolveDefaultLineTargets(): Promise<{
  targets: string[];
  notifyGroupOnEvents: boolean;
}> {
  const targetRaw = (process.env.LINE_TARGET_ID || '').trim();
  const envTargets = targetRaw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== 'broadcast');

  let firestoreTargets: string[] = [];
  let notifyGroupOnEvents = true;
  try {
    const lineSettings = await fsGetDoc('app_settings/line');
    if (lineSettings?.data) {
      if (typeof lineSettings.data.notifyGroupOnEvents === 'boolean') {
        notifyGroupOnEvents = lineSettings.data.notifyGroupOnEvents;
      }
      if (typeof lineSettings.data.defaultGroupId === 'string' && lineSettings.data.defaultGroupId.trim()) {
        firestoreTargets.push(lineSettings.data.defaultGroupId.trim());
      }
      if (Array.isArray(lineSettings.data.groupIds)) {
        for (const gid of lineSettings.data.groupIds) {
          const clean = String(gid || '').trim();
          if (clean) firestoreTargets.push(clean);
        }
      }
    }
  } catch {
    // ignore settings read errors and fall back to default group ID
  }

  const allTargets = Array.from(
    new Set([...envTargets, ...firestoreTargets])
  ).filter(Boolean);

  const validGroupTargets = allTargets.filter((t) => /^C[0-9a-f]{32}$/i.test(t));
  const targets =
    validGroupTargets.length > 0
      ? validGroupTargets
      : allTargets.length > 0
      ? allTargets
      : [DEFAULT_LINE_GROUP_ID];

  return { targets, notifyGroupOnEvents };
}

export async function getLineStatusSummary() {
  const token = (process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();
  const loginConfigured = Boolean(
    (process.env.LINE_LOGIN_CHANNEL_ID || '').trim() &&
      (process.env.LINE_LOGIN_CHANNEL_SECRET || '').trim()
  );
  const { targets, notifyGroupOnEvents } = await resolveDefaultLineTargets();
  const mode = !token
    ? 'unconfigured'
    : targets.length > 0 && notifyGroupOnEvents
    ? 'push'
    : 'broadcast';

  let botInfo: { userId?: string; basicId?: string; displayName?: string; error?: string } | null = null;
  let groupChecks: Array<{
    groupId: string;
    length: number;
    validFormat: boolean;
    ok: boolean;
    status: number;
    groupName?: string;
    error?: string;
  }> = [];
  let quota: { type?: string; value?: number; totalUsage?: number; error?: string } | null = null;

  if (token) {
    try {
      const [infoRes, quotaRes, usageRes] = await Promise.all([
        fetch('https://api.line.me/v2/bot/info', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('https://api.line.me/v2/bot/message/quota', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('https://api.line.me/v2/bot/message/quota/consumption', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (infoRes.ok) {
        const infoJson = await infoRes.json().catch(() => ({}));
        botInfo = {
          userId: infoJson?.userId,
          basicId: infoJson?.basicId,
          displayName: infoJson?.displayName,
        };
      } else {
        botInfo = { error: `HTTP ${infoRes.status}: ${(await infoRes.text().catch(() => '')).slice(0, 160)}` };
      }

      const quotaJson = quotaRes.ok ? await quotaRes.json().catch(() => ({})) : {};
      const usageJson = usageRes.ok ? await usageRes.json().catch(() => ({})) : {};
      quota = quotaRes.ok
        ? {
            type: quotaJson?.type,
            value: quotaJson?.value,
            totalUsage: usageJson?.totalUsage,
          }
        : { error: `HTTP ${quotaRes.status}` };
    } catch (err: any) {
      botInfo = { error: err?.message || 'LINE bot/info fetch error' };
    }

    groupChecks = await Promise.all(
      targets.map(async (groupId) => {
        const validFormat = /^C[0-9a-f]{32}$/i.test(groupId);
        try {
          const gRes = await fetch(
            `https://api.line.me/v2/bot/group/${encodeURIComponent(groupId)}/summary`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (gRes.ok) {
            const gJson = await gRes.json().catch(() => ({}));
            return {
              groupId,
              length: groupId.length,
              validFormat,
              ok: true,
              status: gRes.status,
              groupName: gJson?.groupName ? String(gJson.groupName) : undefined,
            };
          }
          const gErr = await gRes.text().catch(() => '');
          return {
            groupId,
            length: groupId.length,
            validFormat,
            ok: false,
            status: gRes.status,
            error: gErr.slice(0, 200),
          };
        } catch (err: any) {
          return {
            groupId,
            length: groupId.length,
            validFormat,
            ok: false,
            status: 0,
            error: err?.message || 'fetch error',
          };
        }
      })
    );
  }

  return {
    ok: true,
    configured: Boolean(token),
    loginConfigured,
    mode,
    groupTargets: targets,
    defaultGroupId: DEFAULT_LINE_GROUP_ID,
    notifyGroupOnEvents,
    botInfo,
    quota,
    groupChecks,
  };
}

export function resolveLineCallbackRedirectUri(originParam?: string | null): string {
  const envAppUrl = (process.env.APP_URL || '').trim();
  if (envAppUrl) {
    return `${envAppUrl.replace(/\/+$/, '')}/api/line/callback`;
  }
  if (originParam) {
    try {
      const parsed = new URL(originParam);
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'sat-docummentrequest.netlify.app' ||
          parsed.hostname === 'satdocrequest.netlify.app' ||
          parsed.hostname.endsWith('.netlify.app') ||
          parsed.hostname.endsWith('.run.app'))
      ) {
        return `${parsed.origin}/api/line/callback`;
      }
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        return `${parsed.origin}/api/line/callback`;
      }
    } catch {
      // ignore invalid origin
    }
  }
  const fallbackBase = (
    process.env.URL ||
    process.env.APP_PUBLIC_URL ||
    'https://sat-docummentrequest.netlify.app'
  ).replace(/\/+$/, '');
  return `${fallbackBase}/api/line/callback`;
}

function signOAuthState(redirectUri: string, secret: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      nonce: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + 15 * 60 * 1000,
      redirectUri,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyOAuthState(
  state: string,
  secret: string
): { redirectUri: string } | null {
  const parts = String(state || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data?.exp || Date.now() > Number(data.exp) || !data?.redirectUri) {
      return null;
    }
    return { redirectUri: String(data.redirectUri) };
  } catch {
    return null;
  }
}

export function buildLineAuthUrlResponse(originParam?: string | null) {
  const clientId = (process.env.LINE_LOGIN_CHANNEL_ID || '').trim();
  const clientSecret = (process.env.LINE_LOGIN_CHANNEL_SECRET || '').trim();
  const redirectUri = resolveLineCallbackRedirectUri(originParam);

  if (!clientId || !clientSecret) {
    return {
      ok: false,
      configured: false,
      redirectUri,
      message:
        'ยังไม่ได้ตั้งค่า LINE_LOGIN_CHANNEL_ID และ LINE_LOGIN_CHANNEL_SECRET บนเซิร์ฟเวอร์',
    };
  }

  const state = signOAuthState(redirectUri, clientSecret);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: 'profile openid',
  });

  return {
    ok: true,
    configured: true,
    redirectUri,
    url: `https://access.line.me/oauth2/v2.1/authorize?${params.toString()}`,
  };
}

function renderOAuthPopupHtml(payload: Record<string, any>, fallbackText: string): string {
  const serialized = JSON.stringify(payload).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="th">
<head><meta charset="utf-8"><title>LINE Login</title></head>
<body style="font-family:sans-serif;padding:24px;text-align:center;color:#0f172a;">
  <p>${fallbackText}</p>
  <script>
    if (window.opener) {
      window.opener.postMessage(${serialized}, '*');
      window.close();
    } else {
      window.location.href = '/';
    }
  </script>
</body>
</html>`;
}

export async function processLineOAuthCallback(query: {
  code?: string;
  state?: string;
  error?: string;
  error_description?: string;
}): Promise<{ statusCode: number; html: string }> {
  const clientId = (process.env.LINE_LOGIN_CHANNEL_ID || '').trim();
  const clientSecret = (process.env.LINE_LOGIN_CHANNEL_SECRET || '').trim();

  if (query.error) {
    return {
      statusCode: 400,
      html: renderOAuthPopupHtml(
        {
          type: 'LINE_OAUTH_ERROR',
          message: query.error_description || query.error || 'ยกเลิกการเข้าสู่ระบบ LINE',
        },
        'การเข้าสู่ระบบด้วย LINE ถูกยกเลิก สามารถปิดหน้าต่างนี้ได้'
      ),
    };
  }

  if (!clientId || !clientSecret) {
    return {
      statusCode: 500,
      html: renderOAuthPopupHtml(
        {
          type: 'LINE_OAUTH_ERROR',
          message: 'เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า LINE_LOGIN_CHANNEL_ID / SECRET',
        },
        'ยังไม่ได้ตั้งค่า LINE Login Channel บนเซิร์ฟเวอร์'
      ),
    };
  }

  const verifiedState = verifyOAuthState(String(query.state || ''), clientSecret);
  if (!verifiedState || !query.code) {
    return {
      statusCode: 400,
      html: renderOAuthPopupHtml(
        {
          type: 'LINE_OAUTH_ERROR',
          message: 'OAuth state ไม่ถูกต้องหรือหมดอายุ กรุณาลองใหม่อีกครั้ง',
        },
        'ข้อมูลยืนยันตัวตน LINE หมดอายุ กรุณาปิดหน้าต่างแล้วลองใหม่'
      ),
    };
  }

  try {
    const tokenRes = await fetch('https://api.line.me/oauth2/v2.1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: String(query.code),
        redirect_uri: verifiedState.redirectUri,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson?.access_token) {
      throw new Error(
        tokenJson?.error_description || `LINE Token Exchange Error (${tokenRes.status})`
      );
    }

    const profileRes = await fetch('https://api.line.me/v2/profile', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profileJson = await profileRes.json().catch(() => ({}));
    if (!profileRes.ok || !profileJson?.userId) {
      throw new Error('ไม่สามารถอ่านโปรไฟล์ผู้ใช้ LINE ได้');
    }

    return {
      statusCode: 200,
      html: renderOAuthPopupHtml(
        {
          type: 'LINE_OAUTH_SUCCESS',
          lineProfile: {
            lineUserId: String(profileJson.userId),
            displayName: String(profileJson.displayName || 'LINE User'),
            pictureUrl: profileJson.pictureUrl
              ? String(profileJson.pictureUrl)
              : null,
          },
        },
        'เข้าสู่ระบบด้วย LINE สำเร็จ หน้าต่างนี้จะปิดลงอัตโนมัติ'
      ),
    };
  } catch (err: any) {
    return {
      statusCode: 400,
      html: renderOAuthPopupHtml(
        {
          type: 'LINE_OAUTH_ERROR',
          message: err?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ LINE Login',
        },
        'เกิดข้อผิดพลาดในการเข้าสู่ระบบ LINE'
      ),
    };
  }
}

export async function dispatchLineFlexMessages(params: {
  altText: string;
  contents: Record<string, any>;
  toUserIds?: string[];
  sendToDefaultTargetAlso?: boolean;
}) {
  const token = (process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();

  if (!token) {
    return {
      statusCode: 200,
      body: {
        ok: true,
        sent: false,
        configured: false,
        mode: 'unconfigured',
        message:
          'สร้าง LINE Flex Payload สำเร็จ (รอตั้งค่า LINE_CHANNEL_ACCESS_TOKEN เพื่อส่งเข้า LINE OA อัตโนมัติ)',
      },
    };
  }

  const flexMessage = {
    type: 'flex',
    altText: String(params.altText || 'แจ้งเตือนเอกสาร DocFlow').slice(0, 400),
    contents: params.contents,
  };

  const privateIds = Array.from(
    new Set(
      (Array.isArray(params.toUserIds) ? params.toUserIds : [])
        .map((s) => String(s || '').trim())
        .filter(Boolean)
    )
  );
  const { targets: defaultTargets, notifyGroupOnEvents } =
    await resolveDefaultLineTargets();
  const includeGroupTargets =
    notifyGroupOnEvents &&
    (privateIds.length === 0 || params.sendToDefaultTargetAlso !== false);

  const combinedTargets = Array.from(
    new Set([
      ...privateIds,
      ...(includeGroupTargets ? defaultTargets : []),
    ])
  );

  if (combinedTargets.length > 0) {
    let sentCount = 0;
    let groupSentCount = 0;
    let privateSentCount = 0;
    let lastError = '';
    const groupErrors: string[] = [];
    const privateErrors: string[] = [];
    const defaultSet = new Set(defaultTargets);

    for (const to of combinedTargets) {
      const response = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ to, messages: [flexMessage] }),
      });
      if (response.ok) {
        sentCount += 1;
        if (defaultSet.has(to)) {
          groupSentCount += 1;
        } else {
          privateSentCount += 1;
        }
      } else {
        const errBody = await response.text().catch(() => '');
        const entry = `[${to.slice(0, 10)}... HTTP ${response.status}] ${errBody}`;
        lastError = entry;
        if (defaultSet.has(to)) {
          groupErrors.push(entry);
        } else {
          privateErrors.push(entry);
        }
      }
    }

    const fetchBotIdentityText = async (): Promise<string> => {
      try {
        const infoRes = await fetch('https://api.line.me/v2/bot/info', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!infoRes.ok) return '';
        const info = await infoRes.json().catch(() => ({}));
        if (info?.displayName || info?.basicId) {
          return `บอท "${info.displayName || 'LINE OA'}" (${info.basicId || ''}) `;
        }
      } catch {
        // ignore
      }
      return '';
    };

    const botIdentity =
      sentCount === 0 || (includeGroupTargets && groupSentCount === 0 && groupErrors.length > 0)
        ? await fetchBotIdentityText()
        : '';

    const explainPushFailure = (rawErr: string): string => {
      if (rawErr.includes('Failed to send messages')) {
        return `ไม่สามารถส่งเข้ากลุ่ม LINE ได้ (${rawErr.slice(0, 180)}) — ${botIdentity}ยังไม่ได้อยู่ในกลุ่มหรือ Group ID ไม่ตรงกับ LINE OA นี้ (กรุณาเชิญบอทเข้ากลุ่ม, เปิด Allow bot to join group chats, และตั้ง Webhook URL เพื่อรับ Group ID อัตโนมัติ)`;
      }
      if (rawErr.includes('monthly limit') || rawErr.includes('429')) {
        return `เกินโควต้าส่งข้อความ LINE ประจำเดือนแล้ว (${rawErr.slice(0, 180)})`;
      }
      return `LINE Push API Error: ${rawErr.slice(0, 220)}`;
    };

    if (sentCount === 0) {
      return {
        statusCode: 502,
        body: {
          ok: false,
          sent: false,
          configured: true,
          mode: privateIds.length > 0 ? 'private_push' : 'push',
          groupSentCount: 0,
          privateSentCount: 0,
          groupErrors,
          privateErrors,
          message: explainPushFailure(lastError),
        },
      };
    }

    const mode =
      privateSentCount > 0 && groupSentCount > 0
        ? 'group_and_private_push'
        : privateSentCount > 0
        ? 'private_push'
        : 'push';
    const groupWarning =
      includeGroupTargets && groupSentCount === 0 && groupErrors.length > 0
        ? ` (แต่ส่งเข้ากลุ่มไม่สำเร็จ: ${explainPushFailure(groupErrors[0])})`
        : '';
    return {
      statusCode: 200,
      body: {
        ok: true,
        sent: true,
        configured: true,
        mode,
        groupSentCount,
        privateSentCount,
        groupErrors,
        privateErrors,
        message:
          (groupSentCount > 0 && privateSentCount > 0
            ? `ส่งแจ้งเตือนเข้ากลุ่ม LINE (${groupSentCount}) และส่วนตัว (${privateSentCount}) สำเร็จแล้ว`
            : groupSentCount > 0
            ? `ส่ง LINE Flex เข้ากลุ่ม LINE สำเร็จแล้ว (${groupSentCount} กลุ่ม)`
            : `ส่งแจ้งเตือนส่วนตัวเข้า LINE สำเร็จ ${privateSentCount} รายการ`) +
          groupWarning,
      },
    };
  }

  const response = await fetch('https://api.line.me/v2/bot/message/broadcast', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ messages: [flexMessage] }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    return {
      statusCode: 502,
      body: {
        ok: false,
        sent: false,
        configured: true,
        mode: 'broadcast',
        message: `LINE Broadcast API Error (${response.status}): ${errText.slice(0, 200)}`,
      },
    };
  }

  return {
    statusCode: 200,
    body: {
      ok: true,
      sent: true,
      configured: true,
      mode: 'broadcast',
      message: 'ส่ง LINE Flex Notification (Broadcast) สำเร็จแล้ว',
    },
  };
}

async function replyLineMessage(replyToken: string, messages: Array<Record<string, any>>) {
  const token = (process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();
  if (!token || !replyToken) return;
  await fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ replyToken, messages }),
  }).catch(() => {});
}

async function fetchBotUserProfile(userId: string): Promise<{
  displayName: string;
  pictureUrl: string | null;
}> {
  const token = (process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();
  if (!token || !userId) return { displayName: 'LINE User', pictureUrl: null };
  try {
    const res = await fetch(
      `https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return { displayName: 'LINE User', pictureUrl: null };
    const json = await res.json();
    return {
      displayName: String(json.displayName || 'LINE User'),
      pictureUrl: json.pictureUrl ? String(json.pictureUrl) : null,
    };
  } catch {
    return { displayName: 'LINE User', pictureUrl: null };
  }
}

function samePrimaryDepartmentServer(deptA?: string | null, deptB?: string | null): boolean {
  const a = String(deptA || '').split('(')[0].trim().toLowerCase();
  const b = String(deptB || '').split('(')[0].trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b || a.startsWith(`${b} /`) || b.startsWith(`${a} /`)) return true;
  if (
    (a === 'sales / purchasing / pe' && b === 'production engineering') ||
    (b === 'sales / purchasing / pe' && a === 'production engineering')
  ) {
    return true;
  }
  return false;
}

const SERVER_CORPORATE_EMAILS: Record<string, string> = {
  SAT0009: 'duangrat.t@suminoaapico.com',
  SAT0011: 'thitaporn.j@suminoaapico.com',
  SAT0015: 'sat_production@suminoaapico.com',
  SAT0016: 'akkerin.s@suminoaapico.com',
  SAT0047: 'nattawan.suminoaapico@gmail.com',
  SAT0079: 'pclcenter@hotmail.com',
  SAT0085: 'ekkaphop.p@suminoaapico.com',
  SAT0106: 'supachai.suminoaapico@gmail.com',
  SAT0107: 'jirawan.i@suminoaapico.com',
  SAT0163: 'spring.suminoaapico@hotmail.com',
  SAT0164: 'wassana.f@suminoaapico.com',
  SAT0214: 'benjawan.t@suminoaapico.com',
  SAT0217: 'sat_qaqc@suminoaapico.com',
  SAT0247: 'thanawuth.p@suminoaapico.com',
  SAT0257: 'qaqc-sat@outlook.com',
  SAT0260: 'chualadda_M@hotmail.com',
  SAT0288: 'pcl3.sat@suminoaapico.com',
  SAT0312: 'kitsana.a@suminoaapico.com',
  SAT0325: 'yenrude.b@suminoaapico.com',
  SAT0394: 'satpcl@suminoaapico.com',
  SAT0403: 'sasiwimol.c@suminoaapico.com',
  SAT0406: 'jariya.p@suminoaapico.com',
  SAT0413: 'sat_production@suminoaapico.com',
  SAT0416: 'satsales@suminoaapico.com',
  SAT0417: 'admin.it@suminoaapico.com',
  SAT0418: 'calibation@suminoaapico.com',
  SAT0433: 'satpur@suminoaapico.com',
  SAT0448: 'pcl2.sat@suminoaapico.com',
  SAT0451: 'sat_interpreter@suminoaapico.com',
  SAT0458: 'thanaporn.k@suminoaapico.com',
  SAT0490: 'pe@suminoaapico.com',
  SAT0492: 'nakazawa.t@suminoaapico.com',
  SAT0502: 'satpcl@suminoaapico.com',
  SAT0505: 'lalana.k@suminoaapico.com',
  SAT0513: 'sat_production@suminoaapico.com',
  SAT0595: 'satpcl@suminoaapico.com',
  SAT0608: 'liutom66@suminoaapico.com',
  SAT0615: 'konishi.y@suminoaapico.com',
  SAT0618: 'sat_production2@suminoaapico.com',
  SAT0627: 'sat_interpreter@suminoaapico.com',
};

function resolveRoleServer(
  position?: string | null,
  fallbackRole?: string | null,
  department?: string | null,
  empNo?: string | null,
  email?: string | null
): string {
  const pos = String(position || '').trim();
  const normalized = String(fallbackRole || '').trim().toLowerCase();
  const code = String(empNo || '').trim().toUpperCase();
  const mail = String(email || '').trim().toLowerCase();

  if (
    /administrator/i.test(pos) ||
    normalized === 'admin' ||
    code === 'SAT0417' ||
    mail === 'admin.it@suminoaapico.com' ||
    mail === 'it.sumino.apico@gmail.com'
  ) {
    return 'admin';
  }
  if (/assist(?:ant)?\s*\.?\s*manager|asst\.?\s*manager/i.test(pos)) {
    return 'dept_head';
  }
  if (
    code === 'SAT0009' ||
    code === 'SAT0406' ||
    mail === 'duangrat.t@suminoaapico.com' ||
    mail === 'jariya.p@suminoaapico.com' ||
    (/\bhr\b|hr\/ga|ฝ่ายบุคคล|ทรัพยากรบุคคล/i.test(String(department || '')) &&
      !/\bdriver\b|\boperator\b|\btechnician\b|\binterpreter\b|\bsafety\b/i.test(pos) &&
      (/\b(?:hr|general affairs|senior officer)\b/i.test(pos) || normalized === 'hr'))
  ) {
    return 'hr';
  }
  if (['dept_head', 'hr', 'manager', 'employee'].includes(normalized)) {
    return normalized;
  }
  return 'employee';
}

function isHrUserServer(user: Record<string, any>): boolean {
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
  const dept = String(user.department || '');
  const pos = String(user.position || '');
  return (
    (/\bhr\b|hr\/ga|ฝ่ายบุคคล|ทรัพยากรบุคคล/i.test(dept)) &&
    user.role !== 'dept_head' &&
    user.role !== 'manager' &&
    !/\bdriver\b|\boperator\b|\btechnician\b|\binterpreter\b|\bsafety\b/i.test(pos) &&
    /\b(?:hr|general affairs|senior officer)\b/i.test(pos)
  );
}

function isItUserServer(user: Record<string, any>): boolean {
  const empCode = String(user.employeeCode || user.empNo || '').trim().toUpperCase();
  const uid = String(user.uid || '').trim().toUpperCase();
  const pos = String(user.position || '');
  return empCode === 'SAT0417' || uid === 'EMP:SAT0417' || /\bIT\s*Officer\b/i.test(pos);
}

const DOC_THEME_SERVER: Record<
  string,
  { headerBg: string; accent: string; softBg: string; subtextColor: string; tagLabel: string }
> = {
  'F-HR-011': { headerBg: '#3730A3', accent: '#4F46E5', softBg: '#EEF2FF', subtextColor: '#C7D2FE', tagLabel: 'HR · บันทึกเวลา' },
  'F-HR-012': { headerBg: '#B45309', accent: '#D97706', softBg: '#FEF3C7', subtextColor: '#FDE68A', tagLabel: 'HR · ออกนอกบริษัท' },
  'F-HR-029': { headerBg: '#0369A1', accent: '#0284C7', softBg: '#E0F2FE', subtextColor: '#BAE6FD', tagLabel: 'HR · หนังสือรับรอง' },
  'F-HR-032': { headerBg: '#BE123C', accent: '#E11D48', softBg: '#FFE4E6', subtextColor: '#FECDD3', tagLabel: 'HR/GA · ค่าพาหนะ' },
  'F-HR-036': { headerBg: '#0F766E', accent: '#0D9488', softBg: '#CCFBF1', subtextColor: '#99F6E4', tagLabel: 'GA · ขอใช้รถบริษัท' },
  'F-HR-051': { headerBg: '#A21CAF', accent: '#C026D3', softBg: '#FAE8FF', subtextColor: '#F5D0FE', tagLabel: 'HR · สวัสดิการสมรส' },
  'F-GA-007': { headerBg: '#6D28D9', accent: '#7C3AED', softBg: '#EDE9FE', subtextColor: '#DDD6FE', tagLabel: 'IT/GA · สารสนเทศ' },
  'ADV-PCV': { headerBg: '#047857', accent: '#059669', softBg: '#D1FAE5', subtextColor: '#A7F3D0', tagLabel: 'ACC · การเงิน/บัญชี' },
};

function buildQuickFlexBubble(params: {
  formType?: string;
  headerBg?: string;
  statusColor?: string;
  statusBg?: string;
  statusTextColor?: string;
  badgeText: string;
  headerTitle: string;
  subtitle: string;
  statusSummary?: string;
  rows: Array<[string, string]>;
  buttonLabel: string;
  buttonUri: string;
  extraPostback?: { label: string; data: string; displayText: string };
  rejectPostback?: { label: string; data: string; displayText: string };
}) {
  const docTheme = (params.formType && DOC_THEME_SERVER[params.formType]) || {
    headerBg: params.headerBg || '#1E3A8A',
    accent: params.headerBg || '#1E3A8A',
    softBg: '#EFF6FF',
    subtextColor: '#DBEAFE',
    tagLabel: 'DocFlow · เอกสาร',
  };
  const headerBg = docTheme.headerBg;
  const statusColor = params.statusColor || '#047857';
  const statusBg = params.statusBg || '#D1FAE5';
  const statusTextColor = params.statusTextColor || '#065F46';

  const footerContents: Record<string, any>[] = [];
  if (params.extraPostback && params.rejectPostback) {
    footerContents.push({
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: '#047857',
          height: 'sm',
          flex: 1,
          action: {
            type: 'postback',
            label: params.extraPostback.label,
            data: params.extraPostback.data,
            displayText: params.extraPostback.displayText,
          },
        },
        {
          type: 'button',
          style: 'primary',
          color: '#B91C1C',
          height: 'sm',
          flex: 1,
          action: {
            type: 'postback',
            label: params.rejectPostback.label,
            data: params.rejectPostback.data,
            displayText: params.rejectPostback.displayText,
          },
        },
      ],
    });
  } else if (params.extraPostback) {
    footerContents.push({
      type: 'button',
      style: 'primary',
      color: '#047857',
      height: 'sm',
      action: {
        type: 'postback',
        label: params.extraPostback.label,
        data: params.extraPostback.data,
        displayText: params.extraPostback.displayText,
      },
    });
  }
  footerContents.push({
    type: 'button',
    style: 'primary',
    color: headerBg,
    height: 'sm',
    action: {
      type: 'uri',
      label: params.buttonLabel,
      uri: params.buttonUri,
    },
  });

  return {
    type: 'flex',
    altText: `${params.formType ? `[${params.formType}] ` : ''}${params.headerTitle}: ${params.subtitle}`,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: headerBg,
        paddingAll: '16px',
        contents: [
          {
            type: 'box',
            layout: 'horizontal',
            alignItems: 'center',
            justifyContent: 'space-between',
            spacing: 'sm',
            contents: [
              {
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#FFFFFF',
                cornerRadius: '4px',
                paddingStart: '7px',
                paddingEnd: '7px',
                paddingTop: '2px',
                paddingBottom: '2px',
                flex: 0,
                contents: [
                  {
                    type: 'text',
                    text: params.formType || 'DocFlow',
                    color: headerBg,
                    size: 'xxs',
                    weight: 'bold',
                  },
                ],
              },
              {
                type: 'box',
                layout: 'vertical',
                backgroundColor: statusBg,
                cornerRadius: '4px',
                paddingStart: '8px',
                paddingEnd: '8px',
                paddingTop: '2px',
                paddingBottom: '2px',
                flex: 0,
                contents: [
                  {
                    type: 'text',
                    text: params.badgeText,
                    color: statusTextColor,
                    size: 'xxs',
                    weight: 'bold',
                  },
                ],
              },
            ],
          },
          {
            type: 'text',
            text: params.headerTitle,
            color: '#FFFFFF',
            size: 'md',
            weight: 'bold',
            margin: 'md',
            wrap: true,
          },
          {
            type: 'text',
            text: params.subtitle,
            color: docTheme.subtextColor,
            size: 'xs',
            margin: 'xs',
            wrap: true,
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        spacing: 'md',
        contents: [
          ...(params.statusSummary
            ? [
                {
                  type: 'box',
                  layout: 'horizontal',
                  backgroundColor: statusBg,
                  cornerRadius: '8px',
                  paddingAll: '10px',
                  spacing: 'sm',
                  contents: [
                    {
                      type: 'box',
                      layout: 'vertical',
                      width: '4px',
                      backgroundColor: statusColor,
                      cornerRadius: '2px',
                      contents: [{ type: 'filler' }],
                    },
                    {
                      type: 'box',
                      layout: 'vertical',
                      flex: 1,
                      contents: [
                        { type: 'text', text: 'สถานะล่าสุด', size: 'xxs', color: '#475569' },
                        {
                          type: 'text',
                          text: params.statusSummary,
                          size: 'xs',
                          weight: 'bold',
                          color: statusTextColor,
                          wrap: true,
                        },
                      ],
                    },
                  ],
                },
              ]
            : []),
          {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            contents: params.rows.map(([label, value]) => ({
              type: 'box',
              layout: 'baseline',
              spacing: 'sm',
              contents: [
                { type: 'text', text: label, color: '#64748B', size: 'xs', flex: 3 },
                {
                  type: 'text',
                  text: value || '-',
                  color: '#0F172A',
                  size: 'xs',
                  weight: 'bold',
                  wrap: true,
                  flex: 7,
                },
              ],
            })),
          },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: '14px',
        backgroundColor: '#F8FAFC',
        contents: [
          ...footerContents,
          {
            type: 'text',
            text: APP_PUBLIC_URL,
            size: 'xxs',
            color: '#64748B',
            align: 'center',
          },
        ],
      },
    },
  };
}

export async function processLineWebhookEvent(params: {
  rawBody: string;
  signatureHeader?: string;
}): Promise<{ statusCode: number; body: Record<string, any> }> {
  const channelSecret = (process.env.LINE_CHANNEL_SECRET || '').trim();
  if (channelSecret) {
    const expectedSig = crypto
      .createHmac('sha256', channelSecret)
      .update(params.rawBody, 'utf8')
      .digest('base64');
    if (expectedSig !== String(params.signatureHeader || '')) {
      return {
        statusCode: 401,
        body: { ok: false, message: 'Invalid X-Line-Signature' },
      };
    }
  }

  let parsed: any = {};
  try {
    parsed = JSON.parse(params.rawBody || '{}');
  } catch {
    return { statusCode: 400, body: { ok: false, message: 'Invalid JSON' } };
  }

  const events = Array.isArray(parsed.events) ? parsed.events : [];
  for (const event of events) {
    const sourceType = String(event?.source?.type || '').trim();
    const groupId = String(event?.source?.groupId || '').trim();
    const userId = String(event?.source?.userId || '').trim();
    const replyToken = String(event?.replyToken || '').trim();

    if (sourceType === 'group' && groupId) {
      if (event.type === 'leave') {
        const existing = await fsGetDoc('app_settings/line').catch(() => null);
        const prevIds = Array.isArray(existing?.data?.groupIds)
          ? existing.data.groupIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
          : [];
        const remainingIds = prevIds.filter((id: string) => id !== groupId);
        await fsPatchDoc('app_settings/line', {
          defaultGroupId: remainingIds[0] || DEFAULT_LINE_GROUP_ID,
          groupIds: remainingIds.length > 0 ? remainingIds : [DEFAULT_LINE_GROUP_ID],
          notifyGroupOnEvents: existing?.data?.notifyGroupOnEvents ?? true,
          updatedAt: new Date().toISOString(),
        }).catch(() => {});
        continue;
      }

      const existing = await fsGetDoc('app_settings/line').catch(() => null);
      const prevIds = Array.isArray(existing?.data?.groupIds)
        ? existing.data.groupIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
        : [];
      const alreadyRegistered =
        prevIds.includes(groupId) && existing?.data?.defaultGroupId === groupId;

      if (!alreadyRegistered || event.type === 'join') {
        const nextIds = Array.from(new Set([groupId, ...prevIds])).slice(0, 10);
        await fsPatchDoc('app_settings/line', {
          defaultGroupId: groupId,
          groupIds: nextIds,
          notifyGroupOnEvents: true,
          updatedAt: new Date().toISOString(),
        }).catch(() => {});
      }

      if (event.type === 'join') {
        if (replyToken) {
          await replyLineMessage(replyToken, [
            {
              type: 'text',
              text: `เชื่อมต่อกลุ่ม LINE กับระบบ DocFlow สำเร็จแล้ว\nGroup ID: ${groupId}\nระบบจะแจ้งเตือนคำร้องและการอนุมัติเข้ากลุ่มนี้โดยอัตโนมัติ`,
            },
          ]);
        }
        continue;
      }
    }

    if (!userId) continue;

    // 1. Self-link via chat text message containing Employee Code (e.g. SAT0009, SAT0214)
    if (event.type === 'message' && event.message?.type === 'text') {
      const text = String(event.message.text || '').trim();
      const match = text.match(/\b(SAT[A-Z0-9]{2,12})\b/i);
      if (match) {
        const empNo = match[1].toUpperCase();
        const empDoc = await fsGetDoc(`employees/${empNo}`).catch(() => null);
        if (!empDoc) {
          await replyLineMessage(replyToken, [
            {
              type: 'text',
              text: `ไม่พบรหัสพนักงาน ${empNo} ในฐานข้อมูล กรุณาตรวจสอบรหัสพนักงานให้ถูกต้อง`,
            },
          ]);
          continue;
        }
        const lineProfile = await fetchBotUserProfile(userId);
        const nowIso = new Date().toISOString();
        const deptLabel = empDoc.data.division
          ? `${empDoc.data.department} (${empDoc.data.division})`
          : String(empDoc.data.department || 'ทั่วไป');
        const corporateEmail =
          SERVER_CORPORATE_EMAILS[empNo] ||
          (typeof empDoc.data.email === 'string' && !empDoc.data.email.endsWith('.local')
            ? empDoc.data.email
            : '') ||
          `${empNo.toLowerCase()}@suminoaapico.local`;
        const resolvedRole = resolveRoleServer(
          empDoc.data.position,
          empDoc.data.role,
          deptLabel,
          empNo,
          corporateEmail
        );

        const empPatch: Record<string, any> = {
          role: resolvedRole,
          lineUserId: userId,
          lineDisplayName: lineProfile.displayName,
          linePictureUrl: lineProfile.pictureUrl,
          lineLinkedAt: nowIso,
        };
        const empMask = ['role', 'lineUserId', 'lineDisplayName', 'linePictureUrl', 'lineLinkedAt'];
        if (!corporateEmail.endsWith('.local')) {
          empPatch.email = corporateEmail;
          empMask.push('email');
        }
        await fsPatchDoc(`employees/${empNo}`, empPatch, empMask);

        const empUid = `emp:${empNo}`;
        const existingUser = await fsGetDoc(`users/${empUid}`).catch(() => null);

        if (existingUser) {
          await fsPatchDoc(
            `users/${empUid}`,
            {
              role: resolvedRole,
              email: existingUser.data?.email && !String(existingUser.data.email).endsWith('.local')
                ? existingUser.data.email
                : corporateEmail,
              lineUserId: userId,
              lineDisplayName: lineProfile.displayName,
              linePictureUrl: lineProfile.pictureUrl,
              lineLinkedAt: nowIso,
            },
            ['role', 'email', 'lineUserId', 'lineDisplayName', 'linePictureUrl', 'lineLinkedAt']
          );
        } else {
          await fsPatchDoc(`users/${empUid}`, {
            uid: empUid,
            name: String(empDoc.data.nameTh || empNo),
            email: corporateEmail,
            employeeCode: empNo,
            position: String(empDoc.data.position || ''),
            department: deptLabel,
            role: resolvedRole,
            lineUserId: userId,
            lineDisplayName: lineProfile.displayName,
            linePictureUrl: lineProfile.pictureUrl,
            lineLinkedAt: nowIso,
            createdAt: nowIso,
          });
        }

        // Sync any Google/Microsoft Auth docs in users sharing employeeCode == empNo
        const matchedUsers = await fsRunQuery('users', 'employeeCode', empNo).catch(() => []);
        for (const mu of matchedUsers) {
          if (mu.id === empUid) continue;
          await fsPatchDoc(
            `users/${mu.id}`,
            {
              role: mu.data?.role === 'admin' ? 'admin' : resolvedRole,
              lineUserId: userId,
              lineDisplayName: lineProfile.displayName,
              linePictureUrl: lineProfile.pictureUrl,
              lineLinkedAt: nowIso,
            },
            ['role', 'lineUserId', 'lineDisplayName', 'linePictureUrl', 'lineLinkedAt']
          ).catch(() => {});
        }

        const confirmFlex = buildQuickFlexBubble({
          headerBg: '#047857',
          badgeText: 'ผูกบัญชีสำเร็จ',
          headerTitle: 'เชื่อมต่อ LINE ส่วนตัวสำเร็จแล้ว',
          subtitle: `${empDoc.data.nameTh} (${empNo})`,
          rows: [
            ['ตำแหน่ง / สิทธิ์', `${String(empDoc.data.position || '-')} (${resolvedRole})`],
            ['แผนก', deptLabel],
            ['บัญชี LINE', `${lineProfile.displayName} (${userId.slice(0, 10)}...)`],
          ],
          buttonLabel: 'เปิดระบบ DocFlow',
          buttonUri: APP_PUBLIC_URL,
        });
        await replyLineMessage(replyToken, [confirmFlex]);
      }
      continue;
    }

    // 2. Direct One-Tap Approve / Reject via LINE Flex Postback
    if (event.type === 'postback' && typeof event.postback?.data === 'string') {
      const pb = new URLSearchParams(event.postback.data);
      const action = pb.get('action');
      const requestId = pb.get('requestId') || '';
      const expectedStep = pb.get('step') || '';

      if ((action !== 'approve' && action !== 'reject') || !requestId) continue;

      const usersMatched = await fsRunQuery('users', 'lineUserId', userId);
      const empsMatched = await fsRunQuery('employees', 'lineUserId', userId);
      let actor = usersMatched[0]?.data || null;
      const actorEmp = empsMatched[0]?.data || null;

      if (!actor && actorEmp?.empNo) {
        const empUserDoc = await fsGetDoc(`users/emp:${actorEmp.empNo}`).catch(
          () => null
        );
        actor = empUserDoc?.data || {
          uid: `emp:${actorEmp.empNo}`,
          name: actorEmp.nameTh,
          employeeCode: actorEmp.empNo,
          position: actorEmp.position,
          department: actorEmp.division
            ? `${actorEmp.department} (${actorEmp.division})`
            : actorEmp.department,
          role: actorEmp.role || 'employee',
          email: actorEmp.email || null,
          signatureUrl: null,
        };
      }

      if (!actor) {
        await replyLineMessage(replyToken, [
          {
            type: 'text',
            text: `บัญชี LINE นี้ยังไม่ได้ผูกกับรหัสพนักงาน\nกรุณาพิมพ์รหัสพนักงาน (เช่น SAT0009, SAT0011, SAT0214) ส่งมาในแชทนี้ หรือเข้าสู่ระบบที่ ${APP_PUBLIC_URL}`,
          },
        ]);
        continue;
      }

      const actorEmpCode = String(actor.employeeCode || actorEmp?.empNo || '')
        .trim()
        .toUpperCase();
      const actorDept =
        actor.department ||
        (actorEmp?.division
          ? `${actorEmp.department} (${actorEmp.division})`
          : actorEmp?.department || '');
      const actorRole = resolveRoleServer(
        actor.position || actorEmp?.position,
        actor.role || actorEmp?.role,
        actorDept,
        actorEmpCode,
        actor.email || actorEmp?.email
      );
      let actorSig = actor.signatureUrl || null;
      if (!actorSig && actorEmpCode) {
        const empUserDoc = await fsGetDoc(`users/emp:${actorEmpCode}`).catch(() => null);
        actorSig = empUserDoc?.data?.signatureUrl || null;
      }

      const reqDoc = await fsGetDoc(`requests/${requestId}`).catch(() => null);
      if (!reqDoc) {
        await replyLineMessage(replyToken, [
          { type: 'text', text: 'ไม่พบเอกสารคำร้องในระบบ' },
        ]);
        continue;
      }
      const req = reqDoc.data;
      if (expectedStep && req.status !== expectedStep) {
        await replyLineMessage(replyToken, [
          {
            type: 'text',
            text: `เอกสารเลขที่ ${req.docNumber} ถูกพิจารณาไปแล้ว (สถานะปัจจุบัน: ${req.status})`,
          },
        ]);
        continue;
      }

      const isItRequest = req.formType === 'F-GA-007';
      const isFingerScanRequest = req.formType === 'F-HR-011';
      const isAdmin = actorRole === 'admin';
      const isHr = isHrUserServer({ ...actor, role: actorRole, employeeCode: actorEmpCode, department: actorDept });
      const isIt = isItUserServer({ ...actor, employeeCode: actorEmpCode });
      const sameDept = samePrimaryDepartmentServer(
        actorDept,
        req.requesterDepartment
      );
      const isMgmtExec = samePrimaryDepartmentServer(actorDept, 'Management');

      const canAct =
        (req.status === 'pending_dept_head' &&
          (isAdmin || ((actorRole === 'dept_head' || actorRole === 'manager') && sameDept))) ||
        (req.status === 'pending_hr' &&
          (isAdmin || isHr || (isItRequest && isIt))) ||
        (req.status === 'pending_manager' &&
          (isAdmin ||
            (actorRole === 'manager' && (sameDept || isMgmtExec)) ||
            (actorRole === 'dept_head' && sameDept)));

      if (!canAct) {
        await replyLineMessage(replyToken, [
          {
            type: 'text',
            text: `คุณ (${actor.name} · ${actorRole}) ไม่มีสิทธิ์พิจารณาเอกสาร ${req.docNumber} ในขั้นตอน ${req.status}`,
          },
        ]);
        continue;
      }

      const nowIso = new Date().toISOString();
      let patch: Record<string, any> = {};
      let logAction = 'approved_dept_head';
      let logRole = actorRole;
      let logComment = 'อนุมัติเอกสารโดยตรงผ่าน LINE Flex';
      let nextStatusLabel = '';

      if (action === 'reject') {
        patch = {
          status: 'rejected',
          rejectedBy: String(actor.name || ''),
          rejectedReason: 'ไม่อนุมัติโดยตรงผ่าน LINE Flex',
          rejectedAt: nowIso,
          updatedAt: nowIso,
        };
        logAction = 'rejected';
        logComment = 'ไม่อนุมัติโดยตรงผ่าน LINE Flex';
        nextStatusLabel = `ไม่อนุมัติโดย ${String(actor.name || '')}`;
      } else if (req.status === 'pending_dept_head') {
        const nextStatus = isFingerScanRequest ? 'approved' : 'pending_hr';
        nextStatusLabel = isFingerScanRequest
          ? 'อนุมัติเรียบร้อยแล้ว (ครบ 2 ขั้นตอน)'
          : isItRequest
          ? 'รอฝ่ายบุคคล / เจ้าหน้าที่ IT (SAT0417) อนุมัติ'
          : 'รอฝ่ายบุคคล/บัญชีตรวจสอบ';
        patch = {
          status: nextStatus,
          deptHeadUid: String(actor.uid || ''),
          deptHeadName: String(actor.name || ''),
          deptHeadSignatureUrl: actorSig,
          deptHeadApprovedAt: nowIso,
          updatedAt: nowIso,
        };
        logAction = 'approved_dept_head';
        logRole = actorRole === 'manager' ? 'manager' : 'dept_head';
      } else if (req.status === 'pending_hr') {
        const nextStatus = isItRequest ? 'approved' : 'pending_manager';
        nextStatusLabel = isItRequest
          ? 'อนุมัติเรียบร้อยแล้ว (ครบ 3 ขั้นตอน)'
          : 'รอผู้บริหารอนุมัติขั้นสุดท้าย';
        patch = {
          status: nextStatus,
          hrUid: String(actor.uid || ''),
          hrName: String(actor.name || ''),
          hrSignatureUrl: actorSig,
          hrApprovedAt: nowIso,
          updatedAt: nowIso,
        };
        logAction = 'approved_hr';
        logRole = isIt && !isHr ? 'เจ้าหน้าที่ IT (SAT0417)' : 'hr';
      } else {
        nextStatusLabel = 'อนุมัติเรียบร้อยแล้ว';
        patch = {
          status: 'approved',
          managerUid: String(actor.uid || ''),
          managerName: String(actor.name || ''),
          managerSignatureUrl: actorSig,
          managerApprovedAt: nowIso,
          updatedAt: nowIso,
        };
        logAction = 'approved_manager';
        logRole = 'manager';
      }

      await fsPatchDoc(
        `requests/${requestId}`,
        patch,
        Object.keys(patch)
      );

      const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await fsPatchDoc(`requests/${requestId}/logs/${logId}`, {
        requestId,
        actorUid: String(actor.uid || ''),
        actorName: String(actor.name || ''),
        actorRole: logRole.slice(0, 40),
        action: logAction,
        comment: logComment,
        signatureUrl: actorSig,
        createdAt: nowIso,
      });

      const detailUrl = `${APP_PUBLIC_URL.replace(/\/+$/, '')}/?requestId=${encodeURIComponent(
        requestId
      )}`;
      const approveUrl = `${detailUrl}&lineAction=approve`;

      const replyStatusColors =
        patch.status === 'rejected'
          ? { statusColor: '#B91C1C', statusBg: '#FEE2E2', statusTextColor: '#991B1B' }
          : patch.status === 'approved'
          ? { statusColor: '#047857', statusBg: '#D1FAE5', statusTextColor: '#065F46' }
          : patch.status === 'pending_manager'
          ? { statusColor: '#7C3AED', statusBg: '#EDE9FE', statusTextColor: '#5B21B6' }
          : { statusColor: '#D97706', statusBg: '#FEF3C7', statusTextColor: '#92400E' };

      const replyFlex = buildQuickFlexBubble({
        formType: String(req.formType || ''),
        ...replyStatusColors,
        badgeText: action === 'reject' ? 'ไม่อนุมัติผ่าน LINE' : 'อนุมัติผ่าน LINE สำเร็จ',
        headerTitle:
          action === 'reject'
            ? `บันทึกไม่อนุมัติ ${req.docNumber} แล้ว`
            : `อนุมัติ ${req.docNumber} เรียบร้อยแล้ว`,
        subtitle: `แบบฟอร์ม ${req.formType} · ${req.requesterName}`,
        statusSummary: nextStatusLabel,
        rows: [
          ['ผู้ดำเนินการ', String(actor.name || '')],
          ['ผู้ยื่นคำร้อง', String(req.requesterName || '')],
          ['ลายเซ็นที่แนบ', actorSig ? 'ใช้ลายเซ็นที่จำไว้ใน Firestore' : 'ไม่มีรูปลายเซ็นในโปรไฟล์'],
        ],
        buttonLabel: 'ดูรายละเอียดเอกสาร',
        buttonUri: detailUrl,
      });
      await replyLineMessage(replyToken, [replyFlex]);

      // Notify next workflow step recipients privately via LINE Push (merge employees + users)
      const nextStatus = String(patch.status);
      const [allEmps, allUsers] = await Promise.all([
        fsListCollection('employees').catch(() => []),
        fsListCollection('users').catch(() => []),
      ]);

      const candidateMap = new Map<string, Record<string, any>>();
      for (const e of allEmps) {
        const d = e.data;
        const lineId = String(d.lineUserId || '').trim();
        if (!lineId) continue;
        const empNo = String(d.empNo || e.id).trim().toUpperCase();
        const dept = d.division ? `${d.department} (${d.division})` : String(d.department || '');
        candidateMap.set(`emp:${empNo}`, {
          uid: `emp:${empNo}`,
          empNo,
          name: String(d.nameTh || empNo),
          department: dept,
          position: String(d.position || ''),
          email: d.email || '',
          role: resolveRoleServer(d.position, d.role, dept, empNo, d.email),
          lineUserId: lineId,
        });
      }
      for (const u of allUsers) {
        const d = u.data;
        const lineId = String(d.lineUserId || '').trim();
        if (!lineId) continue;
        const empNo = String(d.employeeCode || '').trim().toUpperCase();
        const uid = String(d.uid || u.id);
        const dept = String(d.department || '');
        const key = empNo ? `emp:${empNo}` : uid;
        candidateMap.set(key, {
          uid,
          empNo,
          name: String(d.name || empNo || uid),
          department: dept,
          position: String(d.position || ''),
          email: d.email || '',
          role: resolveRoleServer(d.position, d.role, dept, empNo, d.email),
          lineUserId: lineId,
        });
      }

      const candidates = Array.from(candidateMap.values()).filter(
        (c) => c.lineUserId && c.lineUserId !== userId
      );
      const nextTargetSet = new Set<string>();

      if (nextStatus === 'pending_hr') {
        for (const c of candidates) {
          if (isHrUserServer(c) || (isItRequest && isItUserServer(c))) {
            nextTargetSet.add(c.lineUserId);
          }
        }
      } else if (nextStatus === 'pending_manager') {
        const sameDeptMgrs = candidates.filter(
          (c) =>
            c.role === 'manager' &&
            samePrimaryDepartmentServer(c.department, req.requesterDepartment)
        );
        const mgmtExecs = candidates.filter(
          (c) =>
            samePrimaryDepartmentServer(c.department, 'Management') &&
            (c.role === 'admin' || c.role === 'manager')
        );
        if (sameDeptMgrs.length > 0) {
          for (const c of [...sameDeptMgrs, ...mgmtExecs]) nextTargetSet.add(c.lineUserId);
        } else {
          const sameDeptHeads = candidates.filter(
            (c) =>
              c.role === 'dept_head' &&
              samePrimaryDepartmentServer(c.department, req.requesterDepartment)
          );
          for (const c of [...sameDeptHeads, ...mgmtExecs]) nextTargetSet.add(c.lineUserId);
        }
      } else if (nextStatus === 'approved' || nextStatus === 'rejected') {
        const reqEmpCode = String(req.requesterEmployeeCode || '').trim().toUpperCase();
        for (const c of candidates) {
          if (
            c.uid === req.requesterUid ||
            (reqEmpCode && c.empNo === reqEmpCode)
          ) {
            nextTargetSet.add(c.lineUserId);
          }
        }
      }

      if (nextTargetSet.size === 0 && nextStatus.startsWith('pending_')) {
        for (const c of candidates) {
          if (c.role === 'admin') nextTargetSet.add(c.lineUserId);
        }
      }

      const nextTargets = Array.from(nextTargetSet);

      const nextStatusColors =
        nextStatus === 'rejected'
          ? { statusColor: '#B91C1C', statusBg: '#FEE2E2', statusTextColor: '#991B1B' }
          : nextStatus === 'approved'
          ? { statusColor: '#047857', statusBg: '#D1FAE5', statusTextColor: '#065F46' }
          : nextStatus === 'pending_manager'
          ? { statusColor: '#7C3AED', statusBg: '#EDE9FE', statusTextColor: '#5B21B6' }
          : { statusColor: '#D97706', statusBg: '#FEF3C7', statusTextColor: '#92400E' };

      const nextFlex = buildQuickFlexBubble({
        formType: String(req.formType || ''),
        ...nextStatusColors,
        badgeText:
          nextStatus === 'rejected'
            ? 'ไม่อนุมัติ'
            : nextStatus === 'approved'
            ? 'อนุมัติสมบูรณ์'
            : nextStatus === 'pending_manager'
            ? 'รอผู้บริหารอนุมัติ'
            : 'รอ HR / บัญชี',
        headerTitle:
          nextStatus === 'rejected'
            ? 'เอกสารถูกไม่อนุมัติ / ส่งกลับ'
            : nextStatus === 'approved'
            ? 'เอกสารได้รับการอนุมัติเรียบร้อยแล้ว'
            : 'มีเอกสารรอพิจารณาขั้นตอนถัดไป',
        subtitle: `เลขที่ ${req.docNumber} · ${req.formType}`,
        statusSummary: nextStatusLabel,
        rows: [
          ['ผู้ยื่นคำร้อง', String(req.requesterName || '')],
          ['แผนก', String(req.requesterDepartment || '')],
          ['ผู้ดำเนินการล่าสุด', String(actor.name || '')],
        ],
        buttonLabel:
          nextStatus.startsWith('pending_') ? 'พิจารณาบนเว็บ' : 'ดูรายละเอียดเอกสาร',
        buttonUri: nextStatus.startsWith('pending_') ? approveUrl : detailUrl,
        extraPostback:
          nextStatus.startsWith('pending_')
            ? {
                label: 'อนุมัติผ่าน LINE',
                data: `action=approve&requestId=${encodeURIComponent(
                  requestId
                )}&step=${encodeURIComponent(nextStatus)}`,
                displayText: `ยืนยันอนุมัติเอกสาร ${req.docNumber}`,
              }
            : undefined,
        rejectPostback:
          nextStatus.startsWith('pending_')
            ? {
                label: 'ไม่อนุมัติ',
                data: `action=reject&requestId=${encodeURIComponent(
                  requestId
                )}&step=${encodeURIComponent(nextStatus)}`,
                displayText: `ไม่อนุมัติเอกสาร ${req.docNumber}`,
              }
            : undefined,
      });

      await dispatchLineFlexMessages({
        altText: nextFlex.altText,
        contents: nextFlex.contents,
        toUserIds: nextTargets,
        sendToDefaultTargetAlso: true,
      });
    }
  }

  return { statusCode: 200, body: { ok: true } };
}
