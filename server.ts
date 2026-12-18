import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildLineAuthUrlResponse,
  dispatchLineFlexMessages,
  getLineStatusSummary,
  processLineOAuthCallback,
  processLineWebhookEvent,
} from './lib/line-server.ts';
import {
  dispatchEmailViaServer,
  getEmailStatusSummary,
} from './lib/email-server.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  })
);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, backend: 'firebase-firestore' });
});

app.get('/api/line/status', async (_req, res) => {
  const summary = await getLineStatusSummary();
  res.json(summary);
});

app.get('/api/email/status', (_req, res) => {
  res.json(getEmailStatusSummary());
});

app.post('/api/email/send', async (req, res) => {
  try {
    const result = await dispatchEmailViaServer({
      to: req.body?.to,
      cc: req.body?.cc,
      replyTo: req.body?.replyTo,
      subject: req.body?.subject,
      text: req.body?.text,
      html: req.body?.html,
    });
    res.status(result.statusCode).json(result.body);
  } catch (err: any) {
    res.status(500).json({
      ok: false,
      configured: false,
      sent: false,
      provider: 'none',
      deliveryStatus: 'failed',
      acceptedEmails: [],
      message: err?.message || 'เกิดข้อผิดพลาดในการส่งอีเมลผ่านเซิร์ฟเวอร์',
    });
  }
});

app.get('/api/line/auth-url', (req, res) => {
  const originParam =
    typeof req.query.origin === 'string' ? req.query.origin : undefined;
  const result = buildLineAuthUrlResponse(originParam);
  res.json(result);
});

app.get(['/api/line/callback', '/api/line/callback/'], async (req, res) => {
  const out = await processLineOAuthCallback({
    code: typeof req.query.code === 'string' ? req.query.code : undefined,
    state: typeof req.query.state === 'string' ? req.query.state : undefined,
    error: typeof req.query.error === 'string' ? req.query.error : undefined,
    error_description:
      typeof req.query.error_description === 'string'
        ? req.query.error_description
        : undefined,
  });
  res.status(out.statusCode).type('html').send(out.html);
});

app.post('/api/line/send-flex', async (req, res) => {
  const contents = req.body?.contents;
  if (!contents || typeof contents !== 'object') {
    res.status(400).json({
      ok: false,
      sent: false,
      message: 'ไม่พบข้อมูล LINE Flex contents',
    });
    return;
  }

  try {
    const result = await dispatchLineFlexMessages({
      altText:
        typeof req.body?.altText === 'string' && req.body.altText.trim()
          ? req.body.altText.trim().slice(0, 400)
          : 'แจ้งเตือนคำร้องเอกสารองค์กร (DocFlow)',
      contents,
      toUserIds: Array.isArray(req.body?.toUserIds) ? req.body.toUserIds : [],
      sendToDefaultTargetAlso: req.body?.sendToDefaultTargetAlso !== false,
    });
    res.status(result.statusCode).json(result.body);
  } catch (err: any) {
    res.status(500).json({
      ok: false,
      sent: false,
      configured: true,
      message: err?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ LINE Messaging API',
    });
  }
});

app.post('/api/line/webhook', async (req, res) => {
  try {
    const rawBody =
      (req as express.Request & { rawBody?: string }).rawBody ??
      JSON.stringify(req.body || {});
    const signatureHeader = req.header('x-line-signature') || '';
    const result = await processLineWebhookEvent({
      rawBody,
      signatureHeader,
    });
    res.status(result.statusCode).json(result.body);
  } catch (err: any) {
    res.status(500).json({
      ok: false,
      message: err?.message || 'LINE Webhook processing error',
    });
  }
});

async function setupServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

setupServer();
