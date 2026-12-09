import {
  buildLineAuthUrlResponse,
  processLineOAuthCallback,
} from '../../lib/line-server';

interface NetlifyEvent {
  httpMethod?: string;
  path?: string;
  rawUrl?: string;
  queryStringParameters?: Record<string, string | undefined>;
}

export const handler = async (event: NetlifyEvent) => {
  const path = String(event.path || '');
  const rawUrl = String(event.rawUrl || '');
  const query = event.queryStringParameters || {};

  const isCallback =
    path.includes('/callback') ||
    rawUrl.includes('/callback') ||
    Boolean(query.code) ||
    Boolean(query.state) ||
    Boolean(query.error);

  if (isCallback) {
    const out = await processLineOAuthCallback({
      code: query.code,
      state: query.state,
      error: query.error,
      error_description: query.error_description,
    });
    return {
      statusCode: out.statusCode,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
      body: out.html,
    };
  }

  const result = buildLineAuthUrlResponse(query.origin);
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(result),
  };
};
