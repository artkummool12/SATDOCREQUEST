import { processLineWebhookEvent } from '../../lib/line-server';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
  isBase64Encoded?: boolean;
  headers?: Record<string, string | undefined>;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

export const handler = async (event: NetlifyEvent) => {
  const method = (event.httpMethod || 'POST').toUpperCase();
  if (method !== 'POST') {
    return {
      statusCode: 405,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: false, message: 'Method Not Allowed' }),
    };
  }

  const headers = event.headers || {};
  const signatureHeader =
    headers['x-line-signature'] || headers['X-Line-Signature'] || '';

  const rawBody =
    event.body && event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body || '{}';

  try {
    const result = await processLineWebhookEvent({
      rawBody,
      signatureHeader,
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
        message: err?.message || 'LINE Webhook error',
      }),
    };
  }
};
