import { APP_PUBLIC_URL, buildRequestDeepLink } from './line-flex';
import {
  DELIVERY_LABELS,
  FORM_MAP,
  type DeliveryMethod,
  type DocumentRequest,
  type FormCode,
} from '../types/document';

export interface FormalEmailStageParams {
  requestId: string;
  docNumber: string;
  formType: FormCode | string;
  requesterName: string;
  requesterEmployeeCode?: string | null;
  requesterDepartment: string;
  deliveryMethod: DeliveryMethod;
  formData?: Record<string, any> | null;
  stage:
    | 'pending_dept_head'
    | 'pending_hr'
    | 'pending_manager'
    | 'approved'
    | 'rejected';
  recipientName: string;
  recipientEmail: string;
  recipientPositionLabel?: string;
  actorName?: string;
  comment?: string;
  createdAt?: string;
}

export interface FormalEmailOutput {
  subject: string;
  body: string;
  htmlBody: string;
  actionUrl: string;
  mailtoHref: string;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatThaiDateTimeFull(iso?: string): string {
  const dt = iso ? new Date(iso) : new Date();
  if (Number.isNaN(dt.getTime())) return '-';
  return dt.toLocaleString('th-TH', {
    dateStyle: 'long',
    timeStyle: 'short',
  });
}

export function extractFormSummaryLines(
  formType: string,
  formData?: Record<string, any> | null
): string[] {
  const fd = formData || {};
  const lines: string[] = [];

  if (formType === 'ADV-PCV') {
    const voucherLabel =
      fd.voucherType === 'petty_cash'
        ? 'ใบสั่งจ่ายเงินสดย่อย (Petty Cash Voucher)'
        : 'ใบเบิกเงินทดลอง (Advance Form)';
    lines.push(`ประเภทใบเบิก: ${voucherLabel}`);
    if (fd.payTo) lines.push(`สั่งจ่ายให้แก่: ${fd.payTo}`);
    if (fd.description) lines.push(`รายละเอียดการขอเบิก: ${fd.description}`);
    if (fd.amountBht) {
      const amt = Number(fd.amountBht || 0);
      lines.push(
        `จำนวนเงินรวม: ${Number.isFinite(amt) ? amt.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : fd.amountBht} บาท`
      );
    }
  } else if (formType === 'F-HR-032') {
    if (fd.contactPlace) lines.push(`สถานที่ติดต่อ: ${fd.contactPlace}`);
    const trips = Array.isArray(fd.trips) ? fd.trips : [];
    const totalAmt = trips.reduce(
      (sum: number, t: any) => sum + (Number(t?.total || 0) || 0),
      0
    );
    const totalDist = trips.reduce(
      (sum: number, t: any) => sum + (Number(t?.distance || 0) || 0),
      0
    );
    if (totalDist > 0 || totalAmt > 0) {
      lines.push(
        `ระยะทางรวม: ${totalDist.toLocaleString('th-TH')} กม. | ยอดขอเบิกค่าพาหนะรวม: ${totalAmt.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท`
      );
    }
  } else if (formType === 'F-HR-051') {
    if (fd.spouseName) lines.push(`ชื่อคู่สมรส: ${fd.spouseName}`);
    if (fd.marriageDay && fd.marriageMonth && fd.marriageYear) {
      lines.push(
        `วันที่จดทะเบียนสมรส: ${fd.marriageDay}/${fd.marriageMonth}/${fd.marriageYear}`
      );
    }
    lines.push('รายการเบิก: เงินสวัสดิการกรณีจดทะเบียนสมรส');
  } else if (formType === 'F-HR-036') {
    if (fd.contactPlace) lines.push(`สถานที่ติดต่อ: ${fd.contactPlace}`);
    if (fd.useDate) {
      lines.push(
        `วันที่ขอใช้รถ: ${fd.useDate} (เวลา ${fd.forTime || '-'} - ${fd.toTime || '-'})`
      );
    }
    if (fd.passengerCount) lines.push(`จำนวนผู้ร่วมเดินทาง: ${fd.passengerCount} ท่าน`);
    if (fd.remark) lines.push(`หมายเหตุ: ${fd.remark}`);
  } else if (formType === 'F-HR-011') {
    if (fd.workDay && fd.workMonth && fd.workYear) {
      lines.push(
        `วันที่ปฏิบัติงาน: ${fd.workDay}/${fd.workMonth}/${fd.workYear}`
      );
    }
    const causes: string[] = [];
    if (fd.causeForgot) causes.push('ลืมสแกนนิ้วมือ');
    if (fd.causeNotPass) causes.push('สแกนนิ้วมือไม่ผ่าน');
    if (fd.causeOutside) {
      causes.push(`ทำงานนอกสถานที่ (${fd.outsidePlace || '-'})`);
    }
    if (fd.causeTraining) {
      causes.push(`อบรม/สัมมนา (${fd.trainingPlace || '-'})`);
    }
    if (fd.causeOther && fd.causeOtherText) causes.push(fd.causeOtherText);
    if (causes.length > 0) lines.push(`สาเหตุ: ${causes.join(', ')}`);
  } else if (formType === 'F-HR-012') {
    const reasons: string[] = [];
    if (fd.reasonWorkOutside) reasons.push('ปฏิบัติงานนอกบริษัท');
    if (fd.reasonPersonalLeave) reasons.push('ลากิจส่วนตัว');
    if (fd.reasonLunch) reasons.push('ออกนอกบริษัทช่วงพัก');
    if (reasons.length > 0) lines.push(`วัตถุประสงค์: ${reasons.join(', ')}`);
    if (fd.outsidePlace || fd.lunchPlace) {
      lines.push(`สถานที่ติดต่อ: ${fd.outsidePlace || fd.lunchPlace}`);
    }
    if (fd.outsideFrom || fd.outsideTo) {
      lines.push(`ช่วงเวลา: ${fd.outsideFrom || '-'} - ${fd.outsideTo || '-'}`);
    }
  } else if (formType === 'F-HR-029') {
    const types: string[] = [];
    if (fd.certStaff) types.push('หนังสือรับรองการเป็นพนักงาน');
    if (fd.certWithholding50) types.push('หนังสือรับรองหักภาษี ณ ที่จ่าย (50 ทวิ)');
    if (fd.certSalary) types.push('หนังสือรับรองเงินเดือน');
    if (fd.certPaySlip) {
      types.push(`สลิปเงินเดือน (${fd.paySlipMonth || '-'})`);
    }
    if (types.length > 0) lines.push(`ประเภทเอกสารที่ขอ: ${types.join(', ')}`);
    if (fd.purpose) lines.push(`วัตถุประสงค์ในการนำไปใช้: ${fd.purpose}`);
  } else if (formType === 'F-GA-007') {
    const types: string[] = [];
    if (fd.typeRepair) types.push('แจ้งซ่อม');
    if (fd.typeBuy) types.push('ขอเบิก/จัดซื้ออุปกรณ์');
    if (fd.typeTransfer) types.push('โอนย้ายข้อมูล');
    if (fd.typeInstall) types.push('ติดตั้งโปรแกรม');
    if (fd.typeBorrow) types.push('ยืม/นำอุปกรณ์เข้า-ออก');
    if (fd.typeEmail) types.push('ขอเปิด/ใช้งาน E-Mail');
    if (fd.typeOther && fd.typeOtherText) types.push(fd.typeOtherText);
    if (types.length > 0) lines.push(`ประเภทคำร้องสารสนเทศ: ${types.join(', ')}`);
    const items = Array.isArray(fd.items)
      ? fd.items.filter((i: any) => i?.item || i?.detail)
      : [];
    if (items.length > 0) {
      lines.push(
        `รายการ: ${items
          .slice(0, 3)
          .map((i: any) => `${i.item || ''} ${i.detail ? `(${i.detail})` : ''}`.trim())
          .join(' / ')}`
      );
    }
  }

  return lines;
}

export function buildFormalEmailOutput(
  params: FormalEmailStageParams
): FormalEmailOutput {
  const formMeta = FORM_MAP[params.formType as FormCode];
  const formTitle = formMeta?.titleTh || params.formType;
  const isReimbursement = ['ADV-PCV', 'F-HR-032', 'F-HR-051'].includes(
    params.formType
  );
  const needsApprovalAction =
    params.stage === 'pending_dept_head' ||
    params.stage === 'pending_hr' ||
    params.stage === 'pending_manager';

  const actionUrl = buildRequestDeepLink(
    params.requestId,
    needsApprovalAction ? 'approve' : undefined
  );
  const empTag = params.requesterEmployeeCode
    ? ` (รหัสพนักงาน ${params.requesterEmployeeCode})`
    : '';
  const deliveryLabel =
    DELIVERY_LABELS[params.deliveryMethod] || params.deliveryMethod;
  const summaryLines = extractFormSummaryLines(
    params.formType,
    params.formData
  );
  const formattedDate = formatThaiDateTimeFull(params.createdAt);

  const salutation = params.recipientName
    ? `เรียน ${params.recipientName}${params.recipientPositionLabel ? ` (${params.recipientPositionLabel})` : ''}`
    : 'เรียน ผู้บังคับบัญชา / ผู้อนุมัติที่เกี่ยวข้อง';

  let subject = '';
  let introParagraph = '';
  let closingParagraph = '';
  let ctaLabel = 'เข้าสู่ระบบเพื่อดำเนินการ';

  if (params.stage === 'pending_dept_head') {
    subject = `[ขออนุมัติ${isReimbursement ? 'เบิก/' : ''}คำร้อง] ${params.docNumber} ${formTitle} - ${params.requesterName} (${params.requesterDepartment})`;
    introParagraph = `ด้วย ${params.requesterName}${empTag} สังกัดแผนก ${params.requesterDepartment} ได้ยื่นคำร้อง${isReimbursement ? 'ขออนุมัติเบิกจ่ายและดำเนินการเอกสาร' : 'ขออนุมัติเอกสาร'}เข้าสู่ระบบ DocFlow TH เพื่อขอความอนุเคราะห์พิจารณาอนุมัติในขั้นตอนหัวหน้าแผนก / ผู้บังคับบัญชา โดยมีรายละเอียดดังนี้`;
    closingParagraph =
      'จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ โดยท่านสามารถกดปุ่มหรือเปิดลิงก์ด้านล่างเพื่อเข้าสู่ระบบตรวจสอบรายละเอียดและลงนามอิเล็กทรอนิกส์ได้ทันที';
    ctaLabel = 'เข้าสู่ระบบเพื่อพิจารณาอนุมัติคำร้อง';
  } else if (params.stage === 'pending_hr') {
    subject = `[ส่งต่อ HR ตรวจสอบ] ${params.docNumber} ${formTitle} - ${params.requesterName} (${params.requesterDepartment})`;
    introParagraph = `เอกสารคำร้องเลขที่ ${params.docNumber} ของ ${params.requesterName}${empTag} แผนก ${params.requesterDepartment} ได้รับการอนุมัติจากหัวหน้าแผนก (${params.actorName || 'ผู้บังคับบัญชา'}) เรียบร้อยแล้ว ขอส่งต่อมายังเจ้าหน้าที่ฝ่ายบุคคล${params.formType === 'F-GA-007' ? ' / เจ้าหน้าที่สารสนเทศ (IT)' : ''} เพื่อโปรดตรวจสอบและดำเนินการในขั้นตอนถัดไป`;
    closingParagraph =
      'จึงเรียนมาเพื่อโปรดตรวจสอบและดำเนินการอนุมัติในระบบตามขั้นตอนที่กำหนด';
    ctaLabel = 'เข้าสู่ระบบเพื่อตรวจสอบและอนุมัติ (HR)';
  } else if (params.stage === 'pending_manager') {
    subject = `[เสนอผู้บริหารอนุมัติ] ${params.docNumber} ${formTitle} - ${params.requesterName} (${params.requesterDepartment})`;
    introParagraph = `เอกสารคำร้องเลขที่ ${params.docNumber} ของ ${params.requesterName}${empTag} แผนก ${params.requesterDepartment} ได้ผ่านการตรวจสอบจากหัวหน้าแผนกและฝ่ายบุคคล/บัญชี (${params.actorName || 'HR/บัญชี'}) เรียบร้อยแล้ว จึงขอเรียนเสนอผู้บังคับบัญชาระดับบริหารเพื่อโปรดพิจารณาอนุมัติขั้นสุดท้าย`;
    closingParagraph =
      'จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติขั้นสุดท้ายผ่านระบบอิเล็กทรอนิกส์';
    ctaLabel = 'เข้าสู่ระบบเพื่ออนุมัติขั้นสุดท้าย';
  } else if (params.stage === 'approved') {
    subject = `[แจ้งผลการอนุมัติเรียบร้อยแล้ว] ${params.docNumber} ${formTitle}`;
    introParagraph = `คำร้องเอกสารเลขที่ ${params.docNumber} (${formTitle}) ของ ${params.requesterName}${empTag} แผนก ${params.requesterDepartment} ได้รับการอนุมัติเรียบร้อยครบทุกขั้นตอนแล้ว`;
    closingParagraph =
      params.formType === 'F-HR-011'
        ? 'ท่านสามารถกดปุ่มด้านล่างเพื่อเข้าสู่ระบบตรวจสอบเอกสารหรือสั่งพิมพ์ PDF ได้ทันที'
        : 'กรุณาเข้าสู่ระบบเพื่อตรวจสอบและกด "ยืนยันการรับเอกสาร" พร้อมลงลายมือชื่อรับเอกสาร';
    ctaLabel = 'เปิดระบบเพื่อดูเอกสาร / ยืนยันรับ';
  } else {
    subject = `[แจ้งผลการพิจารณา - ไม่อนุมัติ] ${params.docNumber} ${formTitle}`;
    introParagraph = `เอกสารคำร้องเลขที่ ${params.docNumber} (${formTitle}) ของ ${params.requesterName}${empTag} แผนก ${params.requesterDepartment} ไม่ได้รับการอนุมัติจาก ${params.actorName || 'ผู้อนุมัติ'}`;
    closingParagraph =
      'กรุณาตรวจสอบเหตุผลประกอบการพิจารณาและเข้าสู่ระบบเพื่อดูรายละเอียดเพิ่มเติม';
    ctaLabel = 'เข้าสู่ระบบเพื่อดูรายละเอียดเอกสาร';
  }

  const detailLines = [
    `• เลขที่เอกสาร: ${params.docNumber}`,
    `• แบบฟอร์ม: ${params.formType} - ${formTitle}`,
    `• ผู้ยื่นคำร้อง: ${params.requesterName}${empTag}`,
    `• แผนก / ฝ่าย: ${params.requesterDepartment}`,
    `• ช่องทางการรับเอกสาร: ${deliveryLabel}`,
    `• วันเวลาที่ทำรายการ: ${formattedDate}`,
    ...summaryLines.map((line) => `• ${line}`),
    ...(params.comment ? [`• ความเห็น / เหตุผลเพิ่มเติม: ${params.comment}`] : []),
  ];

  const body = [
    salutation,
    '',
    introParagraph,
    '',
    'รายละเอียดคำร้องเอกสาร:',
    ...detailLines,
    '',
    closingParagraph,
    '',
    `[ ปุ่มลิงก์เข้าสู่ระบบเพื่อดำเนินการ ]`,
    actionUrl,
    '',
    'ขอแสดงความนับถือ',
    'ระบบจัดการคำร้องเอกสารอิเล็กทรอนิกส์ (DocFlow TH)',
    'บริษัท ซูมิโน อาปิโก (ไทยแลนด์) จำกัด | SUMINO AAPICO (Thailand) Co.,Ltd.',
    APP_PUBLIC_URL,
  ].join('\n');

  const detailRowsHtml = detailLines
    .map((line) => {
      const clean = line.replace(/^•\s*/, '');
      const idx = clean.indexOf(':');
      if (idx > 0) {
        const label = escapeHtml(clean.slice(0, idx).trim());
        const value = escapeHtml(clean.slice(idx + 1).trim());
        return `<tr><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;width:190px;vertical-align:top;"><strong>${label}</strong></td><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">${value}</td></tr>`;
      }
      return `<tr><td colspan="2" style="padding:6px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">${escapeHtml(clean)}</td></tr>`;
    })
    .join('');

  const ctaBg =
    params.stage === 'rejected'
      ? '#b91c1c'
      : params.stage === 'approved'
      ? '#047857'
      : '#1e3a8a';

  const htmlBody = `
<div style="font-family:'Sarabun','Segoe UI',Tahoma,sans-serif;max-width:640px;margin:0 auto;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;background:#ffffff;">
  <div style="background:#1e3a8a;color:#ffffff;padding:18px 24px;">
    <div style="font-size:11px;letter-spacing:0.6px;text-transform:uppercase;opacity:0.85;">SUMINO AAPICO (Thailand) Co.,Ltd. · DocFlow TH</div>
    <div style="font-size:17px;font-weight:700;margin-top:4px;">${escapeHtml(subject)}</div>
  </div>
  <div style="padding:22px 24px;color:#0f172a;font-size:14px;line-height:1.7;">
    <p style="margin:0 0 12px 0;font-weight:700;">${escapeHtml(salutation)}</p>
    <p style="margin:0 0 16px 0;color:#334155;">${escapeHtml(introParagraph)}</p>
    <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:6px;margin:0 0 18px 0;background:#f8fafc;">
      <tbody>${detailRowsHtml}</tbody>
    </table>
    <p style="margin:0 0 18px 0;color:#334155;">${escapeHtml(closingParagraph)}</p>
    <div style="text-align:center;margin:22px 0;">
      <a href="${escapeHtml(actionUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:${ctaBg};color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 26px;border-radius:8px;">
        ${escapeHtml(ctaLabel)} &rarr;
      </a>
    </div>
    <div style="font-size:12px;color:#64748b;text-align:center;word-break:break-all;">
      หรือเปิดลิงก์โดยตรง: <a href="${escapeHtml(actionUrl)}" style="color:#1e3a8a;">${escapeHtml(actionUrl)}</a>
    </div>
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:22px 0 14px 0;" />
    <div style="font-size:12px;color:#475569;">
      ขอแสดงความนับถือ<br/>
      <strong>ระบบจัดการคำร้องเอกสารอิเล็กทรอนิกส์ (DocFlow TH)</strong><br/>
      บริษัท ซูมิโน อาปิโก (ไทยแลนด์) จำกัด
    </div>
  </div>
</div>`.trim();

  const mailtoParams = new URLSearchParams();
  mailtoParams.set('subject', subject);
  mailtoParams.set('body', body);
  const cleanRecipient = String(params.recipientEmail || '')
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e && !e.endsWith('@suminoaapico.local'))
    .join(',');
  const mailtoHref = `mailto:${cleanRecipient}?${mailtoParams.toString().replace(/\+/g, '%20')}`;

  return {
    subject,
    body,
    htmlBody,
    actionUrl,
    mailtoHref,
  };
}

export function buildFormalEmailForRequestSnapshot(
  req: DocumentRequest,
  recipient: {
    email: string;
    name: string;
    positionLabel?: string;
  },
  stageOverride?: FormalEmailStageParams['stage']
): FormalEmailOutput {
  const stage: FormalEmailStageParams['stage'] =
    stageOverride ||
    (req.status === 'pending_dept_head'
      ? 'pending_dept_head'
      : req.status === 'pending_hr'
      ? 'pending_hr'
      : req.status === 'pending_manager'
      ? 'pending_manager'
      : req.status === 'rejected'
      ? 'rejected'
      : 'approved');

  return buildFormalEmailOutput({
    requestId: req.id,
    docNumber: req.docNumber,
    formType: req.formType,
    requesterName: req.requesterName,
    requesterEmployeeCode: req.requesterEmployeeCode,
    requesterDepartment: req.requesterDepartment,
    deliveryMethod: req.deliveryMethod,
    formData: req.formData,
    stage,
    recipientName: recipient.name,
    recipientEmail: recipient.email,
    recipientPositionLabel: recipient.positionLabel,
    actorName:
      stage === 'pending_hr'
        ? req.deptHeadName || undefined
        : stage === 'pending_manager'
        ? req.hrName || undefined
        : stage === 'rejected'
        ? req.rejectedBy || undefined
        : undefined,
    comment:
      stage === 'rejected' ? req.rejectedReason || undefined : undefined,
    createdAt: req.updatedAt || req.createdAt,
  });
}
