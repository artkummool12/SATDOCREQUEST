import {
  dispatchLineFlexMessages,
  getLineStatusSummary,
} from '../../lib/line-server';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
};

export const handler = async (event: NetlifyEvent) => {
  const method = (event.httpMethod || 'GET').toUpperCase();

  if (method === 'GET') {
    const summary = await getLineStatusSummary();
    return {
      statusCode: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify(summary),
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
      sendToDefaultTargetAlso: parsedBody.sendToDefaultTargetAlso !== false,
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
