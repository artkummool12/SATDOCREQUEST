import { processLineWebhookEvent } from '../../lib/line-server';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
  headers?: Record<string, string | undefined>;
}

export const handler = async (event: NetlifyEvent) => {
  const method = (event.httpMethod || 'POST').toUpperCase();
  if (method !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ ok: false, message: 'Method Not Allowed' }),
    };
  }

  const headers = event.headers || {};
  const signatureHeader =
    headers['x-line-signature'] || headers['X-Line-Signature'] || '';

  try {
    const result = await processLineWebhookEvent({
      rawBody: event.body || '{}',
      signatureHeader,
    });
    return {
      statusCode: result.statusCode,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(result.body),
    };
  } catch (err: any) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        ok: false,
        message: err?.message || 'LINE Webhook error',
      }),
    };
  }
};
