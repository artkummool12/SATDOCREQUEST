import {
  FORM_MAP,
  type DocumentRequest,
  type FormCode,
  type LineNotificationRecord,
} from '../types/document';

export const APP_PUBLIC_URL =
  typeof window !== 'undefined' &&
  window.location?.hostname?.endsWith('.netlify.app')
    ? `${window.location.origin}/`
    : 'https://sat-docummentrequest.netlify.app/';

export const DEFAULT_LINE_GROUP_ID = 'Ce8c68bd4b75de7ae6d7bec66bc64c541';
export const LINE_OA_ID = '@529vhijd';
export const LINE_OA_ADD_URL = 'https://line.me/R/ti/p/@529vhijd';

export function buildRequestDeepLink(
  requestId?: string,
  lineAction?: 'approve' | 'reject'
): string {
  if (!requestId || requestId === 'test-preview') {
    return APP_PUBLIC_URL;
  }
  const url = new URL(APP_PUBLIC_URL);
  url.searchParams.set('requestId', requestId);
  if (lineAction) {
    url.searchParams.set('lineAction', lineAction);
  }
  return url.toString();
}

export type LineFlexEventType =
  | 'submitted'
  | 'approved_dept_head'
  | 'approved_hr'
  | 'approved_manager'
  | 'approved'
  | 'completed'
  | 'rejected'
  | 'it_comment'
  | 'mentioned'
  | 'test';

export interface LineFlexBuildParams {
  eventType: LineFlexEventType;
  requestId: string;
  docNumber: string;
  formType: string;
  formTitle?: string;
  requesterUid?: string;
  requesterName: string;
  requesterDepartment: string;
  statusLabel: string;
  expectedStep?: string;
  includeApprovalActions?: boolean;
  recipientLabel?: string;
  actorName?: string;
  comment?: string;
  timestampIso?: string;
}

export interface LineFlexBubblePayload {
  type: 'flex';
  altText: string;
  contents: Record<string, any>;
}

export interface DocColorTheme {
  headerBg: string;
  accent: string;
  softBg: string;
  subtextColor: string;
  tagLabel: string;
}

export interface StatusColorTheme {
  headerTitle: string;
  badgeText: string;
  statusColor: string;
  statusBg: string;
  statusTextColor: string;
}

export const DOC_THEME_MAP: Record<FormCode, DocColorTheme> = {
  'F-HR-011': {
    headerBg: '#3730A3',
    accent: '#4F46E5',
    softBg: '#EEF2FF',
    subtextColor: '#C7D2FE',
    tagLabel: 'HR · บันทึกเวลา',
  },
  'F-HR-012': {
    headerBg: '#B45309',
    accent: '#D97706',
    softBg: '#FEF3C7',
    subtextColor: '#FDE68A',
    tagLabel: 'HR · ออกนอกบริษัท',
  },
  'F-HR-029': {
    headerBg: '#0369A1',
    accent: '#0284C7',
    softBg: '#E0F2FE',
    subtextColor: '#BAE6FD',
    tagLabel: 'HR · หนังสือรับรอง',
  },
  'F-HR-032': {
    headerBg: '#BE123C',
    accent: '#E11D48',
    softBg: '#FFE4E6',
    subtextColor: '#FECDD3',
    tagLabel: 'HR/GA · ค่าพาหนะ',
  },
  'F-HR-036': {
    headerBg: '#0F766E',
    accent: '#0D9488',
    softBg: '#CCFBF1',
    subtextColor: '#99F6E4',
    tagLabel: 'GA · ขอใช้รถบริษัท',
  },
  'F-HR-051': {
    headerBg: '#A21CAF',
    accent: '#C026D3',
    softBg: '#FAE8FF',
    subtextColor: '#F5D0FE',
    tagLabel: 'HR · สวัสดิการสมรส',
  },
  'F-GA-007': {
    headerBg: '#6D28D9',
    accent: '#7C3AED',
    softBg: '#EDE9FE',
    subtextColor: '#DDD6FE',
    tagLabel: 'IT/GA · สารสนเทศ',
  },
  'ADV-PCV': {
    headerBg: '#047857',
    accent: '#059669',
    softBg: '#D1FAE5',
    subtextColor: '#A7F3D0',
    tagLabel: 'ACC · การเงิน/บัญชี',
  },
};

const DEFAULT_DOC_THEME: DocColorTheme = {
  headerBg: '#1E3A8A',
  accent: '#1E3A8A',
  softBg: '#EFF6FF',
  subtextColor: '#DBEAFE',
  tagLabel: 'DocFlow · เอกสาร',
};

export const STATUS_THEME_MAP: Record<LineFlexEventType, StatusColorTheme> = {
  submitted: {
    headerTitle: 'มีการร้องขอเอกสารใหม่',
    badgeText: 'คำร้องเข้าใหม่',
    statusColor: '#1D4ED8',
    statusBg: '#DBEAFE',
    statusTextColor: '#1E3A8A',
  },
  approved_dept_head: {
    headerTitle: 'หัวหน้าแผนกอนุมัติคำร้องแล้ว',
    badgeText: 'รอ HR / บัญชี',
    statusColor: '#D97706',
    statusBg: '#FEF3C7',
    statusTextColor: '#92400E',
  },
  approved_hr: {
    headerTitle: 'ฝ่ายบุคคล / บัญชี ตรวจสอบแล้ว',
    badgeText: 'รอผู้บริหารอนุมัติ',
    statusColor: '#7C3AED',
    statusBg: '#EDE9FE',
    statusTextColor: '#5B21B6',
  },
  approved_manager: {
    headerTitle: 'ผู้บริหารอนุมัติเรียบร้อย',
    badgeText: 'อนุมัติสมบูรณ์',
    statusColor: '#047857',
    statusBg: '#D1FAE5',
    statusTextColor: '#065F46',
  },
  approved: {
    headerTitle: 'เอกสารอนุมัติเรียบร้อยแล้ว',
    badgeText: 'อนุมัติสมบูรณ์',
    statusColor: '#047857',
    statusBg: '#D1FAE5',
    statusTextColor: '#065F46',
  },
  completed: {
    headerTitle: 'ยืนยันรับเอกสารเสร็จสมบูรณ์',
    badgeText: 'เสร็จสิ้นกระบวนการ',
    statusColor: '#0F766E',
    statusBg: '#CCFBF1',
    statusTextColor: '#115E59',
  },
  rejected: {
    headerTitle: 'เอกสารถูกไม่อนุมัติ / ส่งกลับ',
    badgeText: 'ไม่อนุมัติ',
    statusColor: '#B91C1C',
    statusBg: '#FEE2E2',
    statusTextColor: '#991B1B',
  },
  it_comment: {
    headerTitle: 'เจ้าหน้าที่ IT อัปเดตการดำเนินการ',
    badgeText: 'อัปเดตงาน IT',
    statusColor: '#0284C7',
    statusBg: '#E0F2FE',
    statusTextColor: '#075985',
  },
  mentioned: {
    headerTitle: 'มีการกล่าวถึงคุณในเอกสาร',
    badgeText: 'แจ้งประสานงาน',
    statusColor: '#BE185D',
    statusBg: '#FCE7F3',
    statusTextColor: '#9D174D',
  },
  test: {
    headerTitle: 'แจ้งเตือนระบบคำร้องเอกสาร',
    badgeText: 'อัปเดตระบบ',
    statusColor: '#1E3A8A',
    statusBg: '#DBEAFE',
    statusTextColor: '#1E3A8A',
  },
};

export function getDocumentColorTheme(formType: string): DocColorTheme {
  return DOC_THEME_MAP[formType as FormCode] || DEFAULT_DOC_THEME;
}

export function getStatusColorTheme(
  eventType: LineFlexEventType
): StatusColorTheme {
  return STATUS_THEME_MAP[eventType] || STATUS_THEME_MAP.submitted;
}

export function formatThaiDateTimeShort(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const d = date.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const t = date.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${d} เวลา ${t} น.`;
}

function makeDetailRow(label: string, value: string, valueColor = '#0F172A') {
  return {
    type: 'box',
    layout: 'baseline',
    spacing: 'sm',
    contents: [
      {
        type: 'text',
        text: label,
        color: '#64748B',
        size: 'xs',
        flex: 3,
      },
      {
        type: 'text',
        text: value || '-',
        wrap: true,
        color: valueColor,
        size: 'xs',
        weight: 'bold',
        flex: 7,
      },
    ],
  };
}

function buildWorkflowStepLine(
  formType: string,
  eventType: LineFlexEventType
): string {
  if (eventType === 'rejected') {
    return 'สถานะ: เอกสารถูกส่งกลับ / ไม่อนุมัติ';
  }
  if (formType === 'F-HR-011') {
    if (eventType === 'submitted') {
      return '1.ยื่นคำร้อง ✓  →  2.หัวหน้าแผนก ●';
    }
    return '1.ยื่นคำร้อง ✓  →  2.หัวหน้าแผนก ✓ (ครบ 2 ขั้นตอน)';
  }
  if (formType === 'F-GA-007') {
    if (eventType === 'submitted') {
      return '1.ยื่น ✓  →  2.หัวหน้า ●  →  3.IT/HR ○';
    }
    if (eventType === 'approved_dept_head') {
      return '1.ยื่น ✓  →  2.หัวหน้า ✓  →  3.IT/HR ●';
    }
    return '1.ยื่น ✓  →  2.หัวหน้า ✓  →  3.IT/HR ✓';
  }
  if (eventType === 'submitted') {
    return '1.ยื่น ✓ → 2.หัวหน้า ● → 3.HR ○ → 4.ผู้บริหาร ○';
  }
  if (eventType === 'approved_dept_head') {
    return '1.ยื่น ✓ → 2.หัวหน้า ✓ → 3.HR ● → 4.ผู้บริหาร ○';
  }
  if (eventType === 'approved_hr') {
    return '1.ยื่น ✓ → 2.หัวหน้า ✓ → 3.HR ✓ → 4.ผู้บริหาร ●';
  }
  if (eventType === 'completed') {
    return '1.ยื่น ✓ → 2.หัวหน้า ✓ → 3.HR ✓ → 4.ผู้บริหาร ✓ → รับเอกสาร ✓';
  }
  return '1.ยื่น ✓ → 2.หัวหน้า ✓ → 3.HR ✓ → 4.ผู้บริหาร ✓';
}

export function buildDocFlowLineFlexPayload(
  params: LineFlexBuildParams
): LineFlexBubblePayload {
  const docTheme = getDocumentColorTheme(params.formType);
  const statusTheme = getStatusColorTheme(params.eventType);
  const formTitle =
    params.formTitle ||
    FORM_MAP[params.formType as FormCode]?.titleTh ||
    params.formType;
  const dateTimeText = formatThaiDateTimeShort(params.timestampIso);
  const detailUri = buildRequestDeepLink(params.requestId);
  const approveUri = buildRequestDeepLink(params.requestId, 'approve');

  const detailRows: Record<string, any>[] = [
    makeDetailRow('เลขที่เอกสาร', params.docNumber, docTheme.accent),
    makeDetailRow('ประเภทเอกสาร', `${params.formType} (${docTheme.tagLabel})`, docTheme.accent),
    makeDetailRow('ผู้ยื่นคำร้อง', params.requesterName),
    makeDetailRow('แผนก / ฝ่าย', params.requesterDepartment),
    makeDetailRow('วันเวลาดำเนินการ', dateTimeText),
  ];

  if (params.recipientLabel) {
    detailRows.push(makeDetailRow('แจ้งเตือนถึง', params.recipientLabel, docTheme.accent));
  }
  if (params.actorName && params.eventType !== 'submitted') {
    detailRows.push(makeDetailRow('ผู้ดำเนินการ', params.actorName, statusTheme.statusTextColor));
  }
  if (params.comment) {
    detailRows.push(makeDetailRow('หมายเหตุ', params.comment.slice(0, 140)));
  }

  const canDirectApprove =
    Boolean(params.includeApprovalActions) &&
    params.requestId !== 'test-preview' &&
    ['submitted', 'approved_dept_head', 'approved_hr'].includes(params.eventType);

  const footerButtons: Record<string, any>[] = [];

  if (canDirectApprove) {
    footerButtons.push({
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
            label: 'อนุมัติผ่าน LINE',
            data: `action=approve&requestId=${encodeURIComponent(
              params.requestId
            )}&step=${encodeURIComponent(params.expectedStep || '')}`,
            displayText: `ยืนยันอนุมัติเอกสาร ${params.docNumber}`,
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
            label: 'ไม่อนุมัติ',
            data: `action=reject&requestId=${encodeURIComponent(
              params.requestId
            )}&step=${encodeURIComponent(params.expectedStep || '')}`,
            displayText: `ไม่อนุมัติเอกสาร ${params.docNumber}`,
          },
        },
      ],
    });
    footerButtons.push({
      type: 'button',
      style: 'primary',
      color: docTheme.headerBg,
      height: 'sm',
      action: {
        type: 'uri',
        label: 'พิจารณา / ดูรายละเอียดบนเว็บ',
        uri: approveUri,
      },
    });
  } else {
    footerButtons.push({
      type: 'button',
      style: 'primary',
      color:
        params.eventType === 'rejected'
          ? statusTheme.statusColor
          : docTheme.headerBg,
      height: 'sm',
      action: {
        type: 'uri',
        label: 'ดูรายละเอียดเอกสาร',
        uri: detailUri,
      },
    });
  }

  const stepProgressText = buildWorkflowStepLine(
    params.formType,
    params.eventType
  );

  return {
    type: 'flex',
    altText: `[${params.formType}] ${statusTheme.headerTitle}: ${params.docNumber} โดย ${params.requesterName}`,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: docTheme.headerBg,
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
                    text: params.formType,
                    color: docTheme.headerBg,
                    size: 'xxs',
                    weight: 'bold',
                  },
                ],
              },
              {
                type: 'box',
                layout: 'vertical',
                backgroundColor: statusTheme.statusBg,
                cornerRadius: '4px',
                paddingStart: '8px',
                paddingEnd: '8px',
                paddingTop: '2px',
                paddingBottom: '2px',
                flex: 0,
                contents: [
                  {
                    type: 'text',
                    text: statusTheme.badgeText,
                    color: statusTheme.statusTextColor,
                    size: 'xxs',
                    weight: 'bold',
                  },
                ],
              },
            ],
          },
          {
            type: 'text',
            text: statusTheme.headerTitle,
            color: '#FFFFFF',
            size: 'md',
            weight: 'bold',
            margin: 'md',
            wrap: true,
          },
          {
            type: 'text',
            text: formTitle,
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
          {
            type: 'box',
            layout: 'horizontal',
            backgroundColor: statusTheme.statusBg,
            cornerRadius: '8px',
            paddingAll: '10px',
            spacing: 'sm',
            contents: [
              {
                type: 'box',
                layout: 'vertical',
                width: '4px',
                backgroundColor: statusTheme.statusColor,
                cornerRadius: '2px',
                contents: [{ type: 'filler' }],
              },
              {
                type: 'box',
                layout: 'vertical',
                flex: 1,
                contents: [
                  {
                    type: 'text',
                    text: 'สถานะล่าสุด',
                    size: 'xxs',
                    color: '#475569',
                  },
                  {
                    type: 'text',
                    text: params.statusLabel || statusTheme.badgeText,
                    size: 'xs',
                    weight: 'bold',
                    color: statusTheme.statusTextColor,
                    wrap: true,
                  },
                ],
              },
            ],
          },
          {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            contents: detailRows,
          },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: docTheme.softBg,
            cornerRadius: '6px',
            paddingAll: '8px',
            contents: [
              {
                type: 'text',
                text: stepProgressText,
                size: 'xxs',
                weight: 'bold',
                color: docTheme.headerBg,
                align: 'center',
                wrap: true,
              },
            ],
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
          ...footerButtons,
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

export function buildLineFlexFromRequest(
  req: DocumentRequest,
  eventType: LineFlexEventType,
  statusLabel: string,
  actorName?: string,
  comment?: string
): LineFlexBubblePayload {
  return buildDocFlowLineFlexPayload({
    eventType,
    requestId: req.id,
    docNumber: req.docNumber,
    formType: req.formType,
    requesterUid: req.requesterUid,
    requesterName: req.requesterName,
    requesterDepartment: req.requesterDepartment,
    statusLabel,
    expectedStep: req.status,
    includeApprovalActions: ['submitted', 'approved_dept_head', 'approved_hr'].includes(
      eventType
    ),
    actorName,
    comment,
    timestampIso: req.updatedAt || req.createdAt,
  });
}

async function postLineFlexEndpoint(
  endpoint: string,
  payload: Record<string, any>
): Promise<{
  isJson: boolean;
  status: number;
  ok: boolean;
  json: Record<string, any> | null;
}> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const contentType = String(res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text().catch(() => '');
  let parsed: Record<string, any> | null = null;
  if (rawText.trim().startsWith('{') || contentType.includes('application/json')) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }
  return {
    isJson: parsed !== null && typeof parsed === 'object',
    status: res.status,
    ok: res.ok,
    json: parsed,
  };
}

export async function dispatchLineFlexToServer(
  flexPayload: LineFlexBubblePayload,
  options?: {
    toUserIds?: string[];
    sendToDefaultTargetAlso?: boolean;
  }
): Promise<{
  deliveryStatus: LineNotificationRecord['deliveryStatus'];
  statusMessage: string;
  mode?: string;
}> {
  const requestBody = {
    altText: flexPayload.altText,
    contents: flexPayload.contents,
    toUserIds: options?.toUserIds || [],
    sendToDefaultTargetAlso: options?.sendToDefaultTargetAlso ?? true,
  };

  try {
    let result = await postLineFlexEndpoint('/api/line/send-flex', requestBody);

    // If SPA fallback returned HTML (HTTP 200) or 404/405, retry direct Netlify Function endpoint
    if (!result.isJson || result.status === 404 || result.status === 405) {
      const directResult = await postLineFlexEndpoint(
        '/.netlify/functions/line-send-flex',
        requestBody
      ).catch(() => null);
      if (directResult && directResult.isJson) {
        result = directResult;
      }
    }

    if (!result.isJson) {
      return {
        deliveryStatus: 'failed',
        statusMessage: `API /api/line/send-flex ตอบกลับเป็นหน้าเว็บ (HTML สถานะ ${result.status}) แทน JSON — กรุณา Redeploy เว็บไซต์บน Netlify เพื่อเปิดใช้ netlify/functions/line-send-flex`,
        mode: 'spa_fallback',
      };
    }

    const json = result.json || {};
    if (result.ok && json?.sent) {
      return {
        deliveryStatus: 'sent',
        statusMessage: json?.message || 'ส่งเข้า LINE สำเร็จแล้ว',
        mode: json?.mode,
      };
    }

    if (json?.configured === false) {
      return {
        deliveryStatus: 'queued_no_token',
        statusMessage:
          json?.message ||
          'สร้าง LINE Flex พร้อมส่งแล้ว (ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ที่เซิร์ฟเวอร์เพื่อส่งเข้าแชท LINE อัตโนมัติ)',
        mode: json?.mode || 'unconfigured',
      };
    }

    return {
      deliveryStatus: 'failed',
      statusMessage: json?.message || `LINE API ตอบกลับสถานะ ${result.status}`,
      mode: json?.mode || 'failed',
    };
  } catch {
    return {
      deliveryStatus: 'queued_no_token',
      statusMessage:
        'สร้าง LINE Flex Payload เรียบร้อย (รอตั้งค่า API Endpoint / LINE Token)',
      mode: 'offline',
    };
  }
}

export interface LineBridgeStatus {
  configured: boolean;
  loginConfigured: boolean;
  mode: string;
  defaultGroupId?: string;
  groupTargets?: string[];
  notifyGroupOnEvents?: boolean;
  botInfo?: {
    userId?: string;
    basicId?: string;
    displayName?: string;
    error?: string;
  } | null;
  quota?: {
    type?: string;
    value?: number;
    totalUsage?: number;
    error?: string;
  } | null;
  groupChecks?: Array<{
    groupId: string;
    length?: number;
    validFormat?: boolean;
    ok: boolean;
    status: number;
    groupName?: string;
    error?: string;
  }>;
}

export async function fetchLineBridgeStatus(): Promise<LineBridgeStatus> {
  const tryFetchJson = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = String(res.headers.get('content-type') || '').toLowerCase();
    const txt = await res.text().catch(() => '');
    if (!ct.includes('application/json') && !txt.trim().startsWith('{')) {
      return null;
    }
    return JSON.parse(txt);
  };

  try {
    const data =
      (await tryFetchJson('/api/line/status')) ||
      (await tryFetchJson('/.netlify/functions/line-send-flex'));
    if (!data) {
      return {
        configured: false,
        loginConfigured: false,
        mode: 'unavailable',
        defaultGroupId: DEFAULT_LINE_GROUP_ID,
      };
    }
    return {
      configured: Boolean(data?.configured),
      loginConfigured: Boolean(data?.loginConfigured),
      mode: String(data?.mode || 'unconfigured'),
      defaultGroupId: String(data?.defaultGroupId || DEFAULT_LINE_GROUP_ID),
      groupTargets: Array.isArray(data?.groupTargets)
        ? data.groupTargets.map((x: unknown) => String(x))
        : [DEFAULT_LINE_GROUP_ID],
      notifyGroupOnEvents:
        typeof data?.notifyGroupOnEvents === 'boolean'
          ? data.notifyGroupOnEvents
          : true,
      botInfo: data?.botInfo ?? null,
      quota: data?.quota ?? null,
      groupChecks: Array.isArray(data?.groupChecks) ? data.groupChecks : [],
    };
  } catch {
    return {
      configured: false,
      loginConfigured: false,
      mode: 'unavailable',
      defaultGroupId: DEFAULT_LINE_GROUP_ID,
    };
  }
}
