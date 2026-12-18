import nodemailer from 'nodemailer';

export interface ServerEmailPayload {
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
}

export type EmailServerErrorCode =
  | 'GMAIL_APP_PASSWORD_REQUIRED'
  | 'SMTP_AUTH_FAILED'
  | 'SMTP_CONNECTION_FAILED'
  | 'RESEND_FAILED'
  | 'NOT_CONFIGURED'
  | 'INVALID_INPUT';

export interface EmailStatusSummary {
  ok: boolean;
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  fromAddress: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeHeaderValue(value: string, maxLen = 300): string {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeEmailList(input: unknown, maxItems: number): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const clean = sanitizeHeaderValue(String(raw || ''), 200).toLowerCase();
    if (
      !clean ||
      !EMAIL_REGEX.test(clean) ||
      clean.endsWith('@suminoaapico.local')
    ) {
      continue;
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeSmtpPassword(smtpHost: string, rawPass: string): string {
  const trimmed = String(rawPass || '').trim();
  if (!trimmed) return '';
  if (
    smtpHost.toLowerCase().includes('gmail') &&
    /^[a-zA-Z0-9]{4}(?:\s+[a-zA-Z0-9]{4}){3}$/.test(trimmed)
  ) {
    return trimmed.replace(/\s+/g, '');
  }
  return trimmed;
}

function classifySmtpError(
  err: any,
  smtpUser: string,
  smtpHost: string,
  smtpPort: number
): { errorCode: EmailServerErrorCode; message: string } {
  const rawMsg = [
    String(err?.message || ''),
    String(err?.response || ''),
    String(err?.code || ''),
  ]
    .filter(Boolean)
    .join(' | ');

  if (
    /534[- ]5\.7\.9|Application-specific password|InvalidSecondFactor|WebLoginRequired/i.test(
      rawMsg
    )
  ) {
    return {
      errorCode: 'GMAIL_APP_PASSWORD_REQUIRED',
      message: `Gmail ปฏิเสธการเข้าสู่ระบบของ ${smtpUser || smtpHost} (534-5.7.9): บัญชี Gmail ที่เปิดยืนยัน 2 ขั้นตอนต้องใช้ Google App Password 16 หลักในตัวแปร SMTP_PASS แทนรหัสผ่านปกติ (สร้างได้ที่ myaccount.google.com/apppasswords) หรือใช้ RESEND_API_KEY`,
    };
  }

  if (
    /535[- ]5\.7\.8|Username and Password not accepted|Invalid login|EAUTH/i.test(
      rawMsg
    )
  ) {
    return {
      errorCode: 'SMTP_AUTH_FAILED',
      message: `เข้าสู่ระบบ SMTP ของ ${smtpUser || smtpHost} ไม่สำเร็จ (รหัสผ่าน SMTP_PASS หรือชื่อผู้ใช้ SMTP_USER ไม่ถูกต้อง): ${err?.message || rawMsg}`,
    };
  }

  if (
    /ECONNECTION|ETIMEDOUT|ENOTFOUND|ESOCKET|ECONNREFUSED/i.test(rawMsg)
  ) {
    return {
      errorCode: 'SMTP_CONNECTION_FAILED',
      message: `ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์อีเมล ${smtpHost}:${smtpPort} ได้: ${err?.message || rawMsg}`,
    };
  }

  return {
    errorCode: 'SMTP_CONNECTION_FAILED',
    message: err?.message || 'ส่งอีเมลผ่านเซิร์ฟเวอร์ SMTP ไม่สำเร็จ',
  };
}

function resolveSmtpEnvConfig(): {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  isConfigured: boolean;
} {
  const smtpUser = String(
    process.env.SMTP_USER ||
      process.env.GMAIL_USER ||
      process.env.EMAIL_USER ||
      ''
  ).trim();
  const explicitHost = String(process.env.SMTP_HOST || '').trim();
  const lowerUser = smtpUser.toLowerCase();
  const inferredHost = explicitHost
    ? explicitHost
    : lowerUser.endsWith('@gmail.com') || lowerUser.endsWith('@googlemail.com')
    ? 'smtp.gmail.com'
    : lowerUser.endsWith('@outlook.com') ||
      lowerUser.endsWith('@hotmail.com') ||
      lowerUser.endsWith('@live.com') ||
      lowerUser.endsWith('@suminoaapico.com')
    ? 'smtp.office365.com'
    : '';
  const smtpPort = Number(process.env.SMTP_PORT || '587') || 587;
  const smtpSecure =
    String(process.env.SMTP_SECURE || '').trim().toLowerCase() === 'true' ||
    smtpPort === 465;
  const rawPass = String(
    process.env.SMTP_PASS ||
      process.env.GMAIL_APP_PASSWORD ||
      process.env.GMAIL_PASS ||
      process.env.EMAIL_PASS ||
      ''
  );
  const smtpPass = normalizeSmtpPassword(inferredHost, rawPass);
  const smtpFrom = sanitizeHeaderValue(
    process.env.SMTP_FROM ||
      (smtpUser ? `SUMINO AAPICO DocFlow <${smtpUser}>` : ''),
    200
  );
  const isConfigured = Boolean(
    inferredHost && smtpFrom && (!smtpUser || smtpPass)
  );
  return {
    smtpHost: inferredHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    smtpFrom,
    isConfigured,
  };
}

export function getEmailStatusSummary(): EmailStatusSummary {
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    const fromVal = sanitizeHeaderValue(
      process.env.RESEND_FROM ||
        process.env.SMTP_FROM ||
        'DocFlow TH <onboarding@resend.dev>',
      200
    );
    return {
      ok: true,
      configured: true,
      provider: 'resend',
      fromAddress: fromVal,
      smtpHost: null,
      smtpPort: null,
    };
  }

  const smtp = resolveSmtpEnvConfig();
  if (smtp.isConfigured) {
    return {
      ok: true,
      configured: true,
      provider: 'smtp',
      fromAddress: smtp.smtpFrom,
      smtpHost: smtp.smtpHost,
      smtpPort: smtp.smtpPort,
    };
  }

  return {
    ok: true,
    configured: false,
    provider: 'none',
    fromAddress: null,
    smtpHost: null,
    smtpPort: null,
  };
}

export async function dispatchEmailViaServer(
  rawInput: Partial<ServerEmailPayload>
): Promise<{
  statusCode: number;
  body: {
    ok: boolean;
    configured: boolean;
    sent: boolean;
    provider: 'resend' | 'smtp' | 'none';
    deliveryStatus: 'sent' | 'mailto_fallback' | 'failed';
    acceptedEmails: string[];
    message: string;
    errorCode?: EmailServerErrorCode;
  };
}> {
  const to = normalizeEmailList(rawInput.to, 40);
  const cc = normalizeEmailList(rawInput.cc, 20).filter((e) => !to.includes(e));
  const replyToRaw = sanitizeHeaderValue(String(rawInput.replyTo || ''), 200);
  const replyTo =
    replyToRaw &&
    EMAIL_REGEX.test(replyToRaw) &&
    !replyToRaw.toLowerCase().endsWith('@suminoaapico.local')
      ? replyToRaw
      : undefined;

  const subject = sanitizeHeaderValue(String(rawInput.subject || ''), 300);
  const text = String(rawInput.text || '').trim().slice(0, 15000);
  const html =
    typeof rawInput.html === 'string' && rawInput.html.trim()
      ? rawInput.html.trim().slice(0, 60000)
      : undefined;

  const statusSummary = getEmailStatusSummary();

  if (to.length === 0) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        configured: statusSummary.configured,
        sent: false,
        provider: statusSummary.provider,
        deliveryStatus: 'failed',
        acceptedEmails: [],
        errorCode: 'INVALID_INPUT',
        message: 'ไม่พบอีเมลผู้รับที่ถูกต้อง (Valid corporate email required)',
      },
    };
  }

  if (!subject || !text) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        configured: statusSummary.configured,
        sent: false,
        provider: statusSummary.provider,
        deliveryStatus: 'failed',
        acceptedEmails: [],
        errorCode: 'INVALID_INPUT',
        message: 'ข้อมูลหัวข้อหรือเนื้อหาอีเมลไม่ครบถ้วน',
      },
    };
  }

  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    const fromVal = sanitizeHeaderValue(
      process.env.RESEND_FROM ||
        process.env.SMTP_FROM ||
        'DocFlow TH <onboarding@resend.dev>',
      200
    );
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromVal,
          to,
          ...(cc.length > 0 ? { cc } : {}),
          ...(replyTo ? { reply_to: replyTo } : {}),
          subject,
          text,
          ...(html ? { html } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok) {
        const rawErr =
          String(json?.message || '') ||
          `Resend API ส่งคืนสถานะ HTTP ${res.status}`;
        const isTestingRestriction =
          res.status === 403 && /testing|verify a domain/i.test(rawErr);
        return {
          statusCode: 502,
          body: {
            ok: false,
            configured: true,
            sent: false,
            provider: 'resend',
            deliveryStatus: 'failed',
            acceptedEmails: [],
            errorCode: 'RESEND_FAILED',
            message: isTestingRestriction
              ? `Resend อยู่ในโหมดทดสอบ (ส่งได้เฉพาะอีเมลเจ้าของบัญชีหรือโดเมนที่ยืนยันแล้วใน RESEND_FROM): ${rawErr}`
              : rawErr,
          },
        };
      }
      return {
        statusCode: 200,
        body: {
          ok: true,
          configured: true,
          sent: true,
          provider: 'resend',
          deliveryStatus: 'sent',
          acceptedEmails: [...to, ...cc],
          message: `ส่งอีเมลไปยังผู้รับ ${to.length + cc.length} รายการผ่านเซิร์ฟเวอร์เรียบร้อยแล้ว`,
        },
      };
    } catch (err: any) {
      return {
        statusCode: 502,
        body: {
          ok: false,
          configured: true,
          sent: false,
          provider: 'resend',
          deliveryStatus: 'failed',
          acceptedEmails: [],
          errorCode: 'RESEND_FAILED',
          message: err?.message || 'เชื่อมต่อ Resend API ไม่สำเร็จ',
        },
      };
    }
  }

  const {
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    smtpFrom,
    isConfigured: smtpConfigured,
  } = resolveSmtpEnvConfig();

  if (smtpConfigured) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        ...(smtpUser && smtpPass
          ? { auth: { user: smtpUser, pass: smtpPass } }
          : {}),
        ...(smtpHost.toLowerCase().includes('gmail')
          ? { tls: { minVersion: 'TLSv1.2' } }
          : {}),
      });

      const info = await transporter.sendMail({
        from: smtpFrom,
        to: to.join(', '),
        ...(cc.length > 0 ? { cc: cc.join(', ') } : {}),
        ...(replyTo ? { replyTo } : {}),
        subject,
        text,
        ...(html ? { html } : {}),
      });

      const accepted = Array.isArray(info.accepted)
        ? info.accepted.map((a) => String(a))
        : [...to, ...cc];

      return {
        statusCode: 200,
        body: {
          ok: true,
          configured: true,
          sent: true,
          provider: 'smtp',
          deliveryStatus: 'sent',
          acceptedEmails: accepted,
          message: `ส่งอีเมลผ่าน SMTP (${accepted.length} รายการ) สำเร็จแล้ว`,
        },
      };
    } catch (err: any) {
      const classified = classifySmtpError(err, smtpUser, smtpHost, smtpPort);
      return {
        statusCode: 502,
        body: {
          ok: false,
          configured: true,
          sent: false,
          provider: 'smtp',
          deliveryStatus: 'failed',
          acceptedEmails: [],
          errorCode: classified.errorCode,
          message: classified.message,
        },
      };
    }
  }

  return {
    statusCode: 200,
    body: {
      ok: true,
      configured: false,
      sent: false,
      provider: 'none',
      deliveryStatus: 'mailto_fallback',
      acceptedEmails: [],
      errorCode: 'NOT_CONFIGURED',
      message:
        'ยังไม่ได้ตั้งค่าเซิร์ฟเวอร์ส่งอีเมลอัตโนมัติ (SMTP_HOST / RESEND_API_KEY) — สามารถกดส่งผ่าน Outlook/Mailto ได้ทันที',
    },
  };
}
