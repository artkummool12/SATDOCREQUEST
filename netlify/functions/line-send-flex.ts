import { dispatchLineFlexMessages } from '../../lib/line-server';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
};

export const handler = async (event: NetlifyEvent) => {
  const token = (process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();
  const targetRaw = (process.env.LINE_TARGET_ID || '').trim();
  const loginConfigured = Boolean(
    (process.env.LINE_LOGIN_CHANNEL_ID || '').trim() &&
      (process.env.LINE_LOGIN_CHANNEL_SECRET || '').trim()
  );
  const method = (event.httpMethod || 'GET').toUpperCase();

  if (method === 'GET') {
    const mode = !token
      ? 'unconfigured'
      : !targetRaw || targetRaw.toLowerCase() === 'broadcast'
      ? 'broadcast'
      : 'push';
    return {
      statusCode: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        ok: true,
        configured: Boolean(token),
        loginConfigured,
        mode,
      }),
    };
  }

  if (method !== 'POST') {
    return {
      statusCode: 405,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: false, message: 'Method Not Allowed' }),
    };
  }

  let parsedBody: Record<string, any> = {};
  try {
    parsedBody = event.body ? JSON.parse(event.body) : {};
  } catch {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        ok: false,
        sent: false,
        message: 'Invalid JSON request body',
      }),
    };
  }

  const contents = parsedBody.contents;
  if (!contents || typeof contents !== 'object') {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        ok: false,
        sent: false,
        message: 'ไม่พบข้อมูล LINE Flex contents',
      }),
    };
  }

  try {
    const result = await dispatchLineFlexMessages({
      altText:
        typeof parsedBody.altText === 'string' && parsedBody.altText.trim()
          ? parsedBody.altText.trim().slice(0, 400)
          : 'แจ้งเตือนคำร้องเอกสารองค์กร (DocFlow)',
      contents,
      toUserIds: Array.isArray(parsedBody.toUserIds) ? parsedBody.toUserIds : [],
      sendToDefaultTargetAlso: Boolean(parsedBody.sendToDefaultTargetAlso),
    });

    return {
      statusCode: result.statusCode,
      headers: JSON_HEADERS,
      body: JSON.stringify(result.body),
    };
  } catch (err: any) {
    return {
      statusCode: 500,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        ok: false,
        sent: false,
        configured: true,
        message: err?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ LINE Messaging API',
      }),
    };
  }
};
