import {
  dispatchEmailViaServer,
  getEmailStatusSummary,
} from '../../lib/email-server';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
  isBase64Encoded?: boolean;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

export const handler = async (event: NetlifyEvent) => {
  const method = (event.httpMethod || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: JSON_HEADERS,
      body: '',
    };
  }

  if (method === 'GET') {
    return {
      statusCode: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify(getEmailStatusSummary()),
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
    const rawBody =
      event.body && event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf8')
        : event.body || '';
    parsedBody = rawBody ? JSON.parse(rawBody) : {};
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

  try {
    const result = await dispatchEmailViaServer({
      to: parsedBody.to,
      cc: parsedBody.cc,
      replyTo: parsedBody.replyTo,
      subject: parsedBody.subject,
      text: parsedBody.text,
      html: parsedBody.html,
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
        configured: false,
        sent: false,
        provider: 'none',
        deliveryStatus: 'failed',
        acceptedEmails: [],
        message: err?.message || 'เกิดข้อผิดพลาดในการส่งอีเมลผ่านเซิร์ฟเวอร์',
      }),
    };
  }
};
