import {
  FORM_MAP,
  type DocumentRequest,
  type FormCode,
  type LineNotificationRecord,
} from '../types/document';

export const APP_PUBLIC_URL = 'https://satdocrequest.netlify.app/';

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

const EVENT_META: Record<
  LineFlexEventType,
  { headerTitle: string; badgeText: string; headerBg: string; accent: string }
> = {
  submitted: {
    headerTitle: 'มีการร้องขอเอกสารใหม่',
    badgeText: 'รออนุมัติคำร้อง',
    headerBg: '#1E3A8A',
    accent: '#1E3A8A',
  },
  approved_dept_head: {
    headerTitle: 'หัวหน้าแผนกอนุมัติแล้ว',
    badgeText: 'รอขั้นถัดไป',
    headerBg: '#1E40AF',
    accent: '#1E40AF',
  },
  approved_hr: {
    headerTitle: 'ฝ่ายบุคคล / บัญชีตรวจสอบแล้ว',
    badgeText: 'รอผู้บริหารอนุมัติ',
    headerBg: '#1D4ED8',
    accent: '#1D4ED8',
  },
  approved_manager: {
    headerTitle: 'ผู้บริหารอนุมัติเรียบร้อย',
    badgeText: 'อนุมัติครบขั้นตอน',
    headerBg: '#047857',
    accent: '#047857',
  },
  approved: {
    headerTitle: 'เอกสารอนุมัติเรียบร้อยแล้ว',
    badgeText: 'อนุมัติสมบูรณ์',
    headerBg: '#047857',
    accent: '#047857',
  },
  rejected: {
    headerTitle: 'เอกสารถูกไม่อนุมัติ / ส่งกลับ',
    badgeText: 'ไม่อนุมัติ',
    headerBg: '#B91C1C',
    accent: '#B91C1C',
  },
  it_comment: {
    headerTitle: 'เจ้าหน้าที่ IT แสดงความคิดเห็น',
    badgeText: 'อัปเดตงาน IT',
    headerBg: '#0F766E',
    accent: '#0F766E',
  },
  mentioned: {
    headerTitle: 'มีการกล่าวถึงคุณในเอกสาร',
    badgeText: 'แจ้งเตือนส่วนตัว',
    headerBg: '#1E3A8A',
    accent: '#1E3A8A',
  },
  test: {
    headerTitle: 'ทดสอบแจ้งเตือน LINE Flex',
    badgeText: 'ทดสอบระบบ',
    headerBg: '#1E3A8A',
    accent: '#1E3A8A',
  },
};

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

export function buildDocFlowLineFlexPayload(
  params: LineFlexBuildParams
): LineFlexBubblePayload {
  const meta = EVENT_META[params.eventType] || EVENT_META.submitted;
  const formTitle =
    params.formTitle ||
    FORM_MAP[params.formType as FormCode]?.titleTh ||
    params.formType;
  const dateTimeText = formatThaiDateTimeShort(params.timestampIso);
  const detailUri = buildRequestDeepLink(params.requestId);
  const approveUri = buildRequestDeepLink(params.requestId, 'approve');

  const detailRows: Record<string, any>[] = [
    makeDetailRow('เลขที่เอกสาร', params.docNumber, '#1E3A8A'),
    makeDetailRow('ผู้ยื่นคำร้อง', params.requesterName),
    makeDetailRow('แผนก / ฝ่าย', params.requesterDepartment),
    makeDetailRow('สถานะล่าสุด', params.statusLabel, meta.accent),
    makeDetailRow('วันที่ / เวลา', dateTimeText),
  ];

  if (params.recipientLabel) {
    detailRows.push(makeDetailRow('แจ้งเตือนถึง', params.recipientLabel, '#1E3A8A'));
  }
  if (params.actorName && params.eventType !== 'submitted') {
    detailRows.push(makeDetailRow('ผู้ดำเนินการ', params.actorName));
  }
  if (params.comment) {
    detailRows.push(makeDetailRow('หมายเหตุ', params.comment.slice(0, 120)));
  }

  const canDirectApprove =
    Boolean(params.includeApprovalActions) &&
    params.requestId !== 'test-preview' &&
    ['submitted', 'approved_dept_head', 'approved_hr'].includes(params.eventType);

  const footerButtons: Record<string, any>[] = [];

  if (canDirectApprove) {
    footerButtons.push({
      type: 'button',
      style: 'primary',
      color: '#047857',
      height: 'sm',
      action: {
        type: 'postback',
        label: 'อนุมัติทันทีผ่าน LINE',
        data: `action=approve&requestId=${encodeURIComponent(
          params.requestId
        )}&step=${encodeURIComponent(params.expectedStep || '')}`,
        displayText: `ยืนยันอนุมัติเอกสาร ${params.docNumber}`,
      },
    });
    footerButtons.push({
      type: 'button',
      style: 'primary',
      color: '#1E3A8A',
      height: 'sm',
      action: {
        type: 'uri',
        label: 'อนุมัติ / พิจารณาบนเว็บ',
        uri: approveUri,
      },
    });
    footerButtons.push({
      type: 'button',
      style: 'secondary',
      height: 'sm',
      action: {
        type: 'uri',
        label: 'ดูรายละเอียดเอกสาร',
        uri: detailUri,
      },
    });
  } else {
    footerButtons.push({
      type: 'button',
      style: 'primary',
      color: '#1E3A8A',
      height: 'sm',
      action: {
        type: 'uri',
        label:
          params.eventType === 'test'
            ? 'เปิดระบบจัดการคำร้องเอกสาร'
            : 'ดูรายละเอียดเอกสาร',
        uri: detailUri,
      },
    });
  }

  return {
    type: 'flex',
    altText: `${meta.headerTitle}: ${params.docNumber} (${formTitle}) โดย ${params.requesterName}`,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: meta.headerBg,
        paddingAll: '16px',
        contents: [
          {
            type: 'box',
            layout: 'horizontal',
            alignItems: 'center',
            justifyContent: 'space-between',
            contents: [
              {
                type: 'text',
                text: 'SUMINO AAPICO · DocFlow',
                color: '#DBEAFE',
                size: 'xxs',
                weight: 'bold',
              },
              {
                type: 'text',
                text: meta.badgeText,
                color: '#FDE68A',
                size: 'xxs',
                weight: 'bold',
                align: 'end',
              },
            ],
          },
          {
            type: 'text',
            text: meta.headerTitle,
            color: '#FFFFFF',
            size: 'md',
            weight: 'bold',
            margin: 'sm',
            wrap: true,
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        spacing: 'sm',
        contents: [
          {
            type: 'text',
            text: formTitle,
            weight: 'bold',
            size: 'sm',
            color: '#0F172A',
            wrap: true,
          },
          {
            type: 'text',
            text: `รหัสแบบฟอร์ม ${params.formType}`,
            size: 'xs',
            color: '#64748B',
          },
          {
            type: 'separator',
            margin: 'md',
          },
          {
            type: 'box',
            layout: 'vertical',
            margin: 'md',
            spacing: 'sm',
            contents: detailRows,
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
  try {
    const res = await fetch('/api/line/send-flex', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        altText: flexPayload.altText,
        contents: flexPayload.contents,
        toUserIds: options?.toUserIds || [],
        sendToDefaultTargetAlso: options?.sendToDefaultTargetAlso ?? false,
      }),
    });

    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.sent) {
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
      statusMessage: json?.message || `LINE API ตอบกลับสถานะ ${res.status}`,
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

export async function fetchLineBridgeStatus(): Promise<{
  configured: boolean;
  loginConfigured: boolean;
  mode: string;
}> {
  try {
    const res = await fetch('/api/line/status');
    if (!res.ok) {
      return { configured: false, loginConfigured: false, mode: 'unavailable' };
    }
    const data = await res.json();
    return {
      configured: Boolean(data?.configured),
      loginConfigured: Boolean(data?.loginConfigured),
      mode: String(data?.mode || 'unconfigured'),
    };
  } catch {
    return { configured: false, loginConfigured: false, mode: 'unavailable' };
  }
}
