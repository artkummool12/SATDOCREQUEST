import {
  APP_PUBLIC_URL,
  buildRequestDeepLink,
  getDocumentColorTheme,
  getStatusColorTheme,
  type LineFlexEventType,
} from './line-flex';
import {
  DELIVERY_LABELS,
  FORM_MAP,
  type DeliveryMethod,
  type DocumentRequest,
  type FormCode,
  type RequestStatus,
} from '../types/document';

export type EmailTemplateStage =
  | 'pending_dept_head'
  | 'pending_hr'
  | 'pending_manager'
  | 'approved'
  | 'rejected'
  | 'notify';

export interface FormalEmailStageParams {
  requestId: string;
  docNumber: string;
  formType: FormCode | string;
  requesterName: string;
  requesterEmployeeCode?: string | null;
  requesterDepartment: string;
  deliveryMethod: DeliveryMethod;
  formData?: Record<string, any> | null;
  stage: EmailTemplateStage;
  currentStatus?: RequestStatus | string;
  recipientName: string;
  recipientEmail: string;
  recipientPositionLabel?: string;
  actorName?: string;
  comment?: string;
  customNote?: string;
  relatedRecipientsText?: string;
  createdAt?: string;
}

export interface EmailFlexCardModel {
  headerBg: string;
  accent: string;
  softBg: string;
  subtextColor: string;
  tagLabel: string;
  statusColor: string;
  statusBg: string;
  statusTextColor: string;
  badgeText: string;
  headlineTh: string;
  headlineEn: string;
  formCode: string;
  formTitleTh: string;
  formTitleEn: string;
  docNumber: string;
  stepProgressLine: string;
  statusLabel: string;
  salutationTh: string;
  introTh: string;
  closingTh: string;
  detailRowsTh: Array<{ label: string; value: string }>;
  salutationEn: string;
  introEn: string;
  closingEn: string;
  detailRowsEn: Array<{ label: string; value: string }>;
  ctaLabelTh: string;
  ctaLabelEn: string;
  ctaBg: string;
  actionUrl: string;
  portalUrl: string;
  recipientName: string;
  recipientEmail: string;
}

export interface FormalEmailOutput {
  subject: string;
  body: string;
  htmlBody: string;
  actionUrl: string;
  portalUrl: string;
  mailtoHref: string;
  flexCard: EmailFlexCardModel;
}

const DELIVERY_LABELS_EN: Record<DeliveryMethod, string> = {
  hardcopy: 'Hardcopy (Original Paper)',
  pdf: 'Electronic PDF File',
  letter: 'Internal Mail / Sealed Envelope',
};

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

function formatEnDateTimeFull(iso?: string): string {
  const dt = iso ? new Date(iso) : new Date();
  if (Number.isNaN(dt.getTime())) return '-';
  return dt.toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function extractFormSummaryLines(
  formType: string,
  formData?: Record<string, any> | null
): Array<{ th: string; en: string }> {
  const fd = formData || {};
  const lines: Array<{ th: string; en: string }> = [];

  if (formType === 'ADV-PCV') {
    const isPetty = fd.voucherType === 'petty_cash';
    lines.push({
      th: `ประเภทใบเบิก: ${isPetty ? 'ใบสั่งจ่ายเงินสดย่อย' : 'ใบเบิกเงินทดลอง'}`,
      en: `Voucher Type: ${isPetty ? 'Petty Cash Voucher' : 'Advance Form'}`,
    });
    if (fd.payTo) {
      lines.push({
        th: `สั่งจ่ายให้แก่: ${fd.payTo}`,
        en: `Pay To: ${fd.payTo}`,
      });
    }
    if (fd.description) {
      lines.push({
        th: `รายละเอียดการขอเบิก: ${fd.description}`,
        en: `Description: ${fd.description}`,
      });
    }
    if (fd.amountBht) {
      const amt = Number(fd.amountBht || 0);
      const formatted = Number.isFinite(amt)
        ? amt.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        : String(fd.amountBht);
      lines.push({
        th: `จำนวนเงินรวม: ${formatted} บาท`,
        en: `Total Amount: ${formatted} THB`,
      });
    }
  } else if (formType === 'F-HR-032') {
    if (fd.contactPlace) {
      lines.push({
        th: `สถานที่ติดต่อ: ${fd.contactPlace}`,
        en: `Destination: ${fd.contactPlace}`,
      });
    }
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
      lines.push({
        th: `ระยะทางรวม: ${totalDist.toLocaleString('en-US')} กม. | ยอดเบิก: ${totalAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท`,
        en: `Distance: ${totalDist.toLocaleString('en-US')} km | Reimbursement: ${totalAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} THB`,
      });
    }
  } else if (formType === 'F-HR-051') {
    if (fd.spouseName) {
      lines.push({
        th: `ชื่อคู่สมรส: ${fd.spouseName}`,
        en: `Spouse Name: ${fd.spouseName}`,
      });
    }
    if (fd.marriageDay && fd.marriageMonth && fd.marriageYear) {
      lines.push({
        th: `วันที่จดทะเบียนสมรส: ${fd.marriageDay}/${fd.marriageMonth}/${fd.marriageYear}`,
        en: `Marriage Date: ${fd.marriageDay}/${fd.marriageMonth}/${fd.marriageYear}`,
      });
    }
    lines.push({
      th: 'รายการเบิก: เงินสวัสดิการกรณีจดทะเบียนสมรส',
      en: 'Claim Item: Marriage Registration Welfare',
    });
  } else if (formType === 'F-HR-036') {
    if (fd.contactPlace) {
      lines.push({
        th: `สถานที่ติดต่อ: ${fd.contactPlace}`,
        en: `Destination: ${fd.contactPlace}`,
      });
    }
    if (fd.useDate) {
      lines.push({
        th: `วันที่ขอใช้รถ: ${fd.useDate} (เวลา ${fd.forTime || '-'} - ${fd.toTime || '-'})`,
        en: `Requested Date/Time: ${fd.useDate} (${fd.forTime || '-'} - ${fd.toTime || '-'})`,
      });
    }
    if (fd.passengerCount) {
      lines.push({
        th: `จำนวนผู้ร่วมเดินทาง: ${fd.passengerCount} ท่าน`,
        en: `Passengers: ${fd.passengerCount}`,
      });
    }
    if (fd.remark) {
      lines.push({
        th: `หมายเหตุ: ${fd.remark}`,
        en: `Remark: ${fd.remark}`,
      });
    }
  } else if (formType === 'F-HR-011') {
    if (fd.workDay && fd.workMonth && fd.workYear) {
      lines.push({
        th: `วันที่ปฏิบัติงาน: ${fd.workDay}/${fd.workMonth}/${fd.workYear}`,
        en: `Working Date: ${fd.workDay}/${fd.workMonth}/${fd.workYear}`,
      });
    }
    const causesTh: string[] = [];
    const causesEn: string[] = [];
    if (fd.causeForgot) {
      causesTh.push('ลืมสแกนนิ้วมือ');
      causesEn.push('Forgot finger scan');
    }
    if (fd.causeNotPass) {
      causesTh.push('สแกนนิ้วมือไม่ผ่าน');
      causesEn.push('Scan failed');
    }
    if (fd.causeOutside) {
      causesTh.push(`ทำงานนอกสถานที่ (${fd.outsidePlace || '-'})`);
      causesEn.push(`Off-site work (${fd.outsidePlace || '-'})`);
    }
    if (fd.causeTraining) {
      causesTh.push(`อบรม/สัมมนา (${fd.trainingPlace || '-'})`);
      causesEn.push(`Training/Seminar (${fd.trainingPlace || '-'})`);
    }
    if (fd.causeOther && fd.causeOtherText) {
      causesTh.push(fd.causeOtherText);
      causesEn.push(fd.causeOtherText);
    }
    if (causesTh.length > 0) {
      lines.push({
        th: `สาเหตุ: ${causesTh.join(', ')}`,
        en: `Reason: ${causesEn.join(', ')}`,
      });
    }
  } else if (formType === 'F-HR-012') {
    const reasonsTh: string[] = [];
    const reasonsEn: string[] = [];
    if (fd.reasonWorkOutside) {
      reasonsTh.push('ปฏิบัติงานนอกบริษัท');
      reasonsEn.push('Work outside company');
    }
    if (fd.reasonPersonalLeave) {
      reasonsTh.push('ลากิจส่วนตัว');
      reasonsEn.push('Personal leave');
    }
    if (fd.reasonLunch) {
      reasonsTh.push('ออกนอกบริษัทช่วงพัก');
      reasonsEn.push('Leave during break');
    }
    if (reasonsTh.length > 0) {
      lines.push({
        th: `วัตถุประสงค์: ${reasonsTh.join(', ')}`,
        en: `Purpose: ${reasonsEn.join(', ')}`,
      });
    }
    if (fd.outsidePlace || fd.lunchPlace) {
      const place = fd.outsidePlace || fd.lunchPlace;
      lines.push({
        th: `สถานที่ติดต่อ: ${place}`,
        en: `Destination: ${place}`,
      });
    }
    if (fd.outsideFrom || fd.outsideTo) {
      lines.push({
        th: `ช่วงเวลา: ${fd.outsideFrom || '-'} - ${fd.outsideTo || '-'}`,
        en: `Time Window: ${fd.outsideFrom || '-'} - ${fd.outsideTo || '-'}`,
      });
    }
  } else if (formType === 'F-HR-029') {
    const typesTh: string[] = [];
    const typesEn: string[] = [];
    if (fd.certStaff) {
      typesTh.push('หนังสือรับรองการเป็นพนักงาน');
      typesEn.push('Employment Certificate');
    }
    if (fd.certWithholding50) {
      typesTh.push('หนังสือรับรองหักภาษี ณ ที่จ่าย (50 ทวิ)');
      typesEn.push('Withholding Tax Certificate (50 Bis)');
    }
    if (fd.certSalary) {
      typesTh.push('หนังสือรับรองเงินเดือน');
      typesEn.push('Salary Certificate');
    }
    if (fd.certPaySlip) {
      typesTh.push(`สลิปเงินเดือน (${fd.paySlipMonth || '-'})`);
      typesEn.push(`Pay Slip (${fd.paySlipMonth || '-'})`);
    }
    if (typesTh.length > 0) {
      lines.push({
        th: `ประเภทเอกสารที่ขอ: ${typesTh.join(', ')}`,
        en: `Requested Document(s): ${typesEn.join(', ')}`,
      });
    }
    if (fd.purpose) {
      lines.push({
        th: `วัตถุประสงค์ในการนำไปใช้: ${fd.purpose}`,
        en: `Purpose: ${fd.purpose}`,
      });
    }
  } else if (formType === 'F-GA-007') {
    const typesTh: string[] = [];
    const typesEn: string[] = [];
    if (fd.typeRepair) {
      typesTh.push('แจ้งซ่อม');
      typesEn.push('Repair');
    }
    if (fd.typeBuy) {
      typesTh.push('ขอเบิก/จัดซื้ออุปกรณ์');
      typesEn.push('Purchase / Requisition');
    }
    if (fd.typeTransfer) {
      typesTh.push('โอนย้ายข้อมูล');
      typesEn.push('Data Transfer');
    }
    if (fd.typeInstall) {
      typesTh.push('ติดตั้งโปรแกรม');
      typesEn.push('Software Installation');
    }
    if (fd.typeBorrow) {
      typesTh.push('ยืม/นำอุปกรณ์เข้า-ออก');
      typesEn.push('Borrow / Device Access');
    }
    if (fd.typeEmail) {
      typesTh.push('ขอเปิด/ใช้งาน E-Mail');
      typesEn.push('E-Mail Request');
    }
    if (fd.typeOther && fd.typeOtherText) {
      typesTh.push(fd.typeOtherText);
      typesEn.push(fd.typeOtherText);
    }
    if (typesTh.length > 0) {
      lines.push({
        th: `ประเภทคำร้องสารสนเทศ: ${typesTh.join(', ')}`,
        en: `IT Request Type: ${typesEn.join(', ')}`,
      });
    }
    const items = Array.isArray(fd.items)
      ? fd.items.filter((i: any) => i?.item || i?.detail)
      : [];
    if (items.length > 0) {
      const joined = items
        .slice(0, 3)
        .map((i: any) =>
          `${i.item || ''} ${i.detail ? `(${i.detail})` : ''}`.trim()
        )
        .join(' / ');
      lines.push({
        th: `รายการ: ${joined}`,
        en: `Items: ${joined}`,
      });
    }
  }

  return lines;
}

function buildEmailStepProgress(
  formType: string,
  stage: EmailTemplateStage,
  currentStatus?: string
): string {
  const effective =
    stage === 'notify' && currentStatus ? currentStatus : stage;

  if (effective === 'rejected') {
    return 'สถานะ: เอกสารถูกไม่อนุมัติ / ส่งกลับแก้ไข';
  }
  if (formType === 'F-HR-011') {
    if (effective === 'pending_dept_head' || effective === 'notify') {
      return '1. ยื่นคำร้อง ✓  →  2. หัวหน้าแผนก ●';
    }
    return '1. ยื่นคำร้อง ✓  →  2. หัวหน้าแผนก ✓ (ครบ 2 ขั้นตอน)';
  }
  if (formType === 'F-GA-007') {
    if (effective === 'pending_dept_head' || effective === 'notify') {
      return '1. ยื่นคำร้อง ✓  →  2. หัวหน้าแผนก ●  →  3. IT / HR ○';
    }
    if (effective === 'pending_hr') {
      return '1. ยื่นคำร้อง ✓  →  2. หัวหน้าแผนก ✓  →  3. IT / HR ●';
    }
    return '1. ยื่นคำร้อง ✓  →  2. หัวหน้าแผนก ✓  →  3. IT / HR ✓';
  }
  if (effective === 'pending_dept_head' || effective === 'notify') {
    return '1. ยื่น ✓  →  2. หัวหน้าแผนก ●  →  3. HR/บัญชี ○  →  4. ผู้บริหาร ○';
  }
  if (effective === 'pending_hr') {
    return '1. ยื่น ✓  →  2. หัวหน้าแผนก ✓  →  3. HR/บัญชี ●  →  4. ผู้บริหาร ○';
  }
  if (effective === 'pending_manager') {
    return '1. ยื่น ✓  →  2. หัวหน้าแผนก ✓  →  3. HR/บัญชี ✓  →  4. ผู้บริหาร ●';
  }
  if (effective === 'completed') {
    return '1. ยื่น ✓  →  2. หัวหน้า ✓  →  3. HR ✓  →  4. ผู้บริหาร ✓  →  รับเอกสาร ✓';
  }
  return '1. ยื่น ✓  →  2. หัวหน้า ✓  →  3. HR/บัญชี ✓  →  4. ผู้บริหาร ✓';
}

function mapStageToFlexEvent(
  stage: EmailTemplateStage,
  currentStatus?: string
): LineFlexEventType {
  if (stage === 'pending_dept_head') return 'submitted';
  if (stage === 'pending_hr') return 'approved_dept_head';
  if (stage === 'pending_manager') return 'approved_hr';
  if (stage === 'approved') return 'approved';
  if (stage === 'rejected') return 'rejected';
  if (currentStatus === 'pending_hr') return 'approved_dept_head';
  if (currentStatus === 'pending_manager') return 'approved_hr';
  if (currentStatus === 'approved') return 'approved';
  if (currentStatus === 'completed') return 'completed';
  if (currentStatus === 'rejected') return 'rejected';
  return 'submitted';
}

export function buildFormalEmailOutput(
  params: FormalEmailStageParams
): FormalEmailOutput {
  const formMeta = FORM_MAP[params.formType as FormCode];
  const formTitleTh = formMeta?.titleTh || params.formType;
  const formTitleEn = formMeta?.titleEn || params.formType;
  const portalUrl = 'https://sat-docummentrequest.netlify.app/';
  const isReimbursement = ['ADV-PCV', 'F-HR-032', 'F-HR-051'].includes(
    params.formType
  );
  const isFinalOrRejected =
    params.currentStatus === 'approved' ||
    params.currentStatus === 'completed' ||
    params.currentStatus === 'rejected';
  const needsApprovalAction =
    params.stage === 'pending_dept_head' ||
    params.stage === 'pending_hr' ||
    params.stage === 'pending_manager' ||
    (params.stage === 'notify' && !isFinalOrRejected);

  const actionUrl = buildRequestDeepLink(
    params.requestId,
    needsApprovalAction ? 'approve' : undefined
  );
  const empTagTh = params.requesterEmployeeCode
    ? ` (รหัสพนักงาน ${params.requesterEmployeeCode})`
    : '';
  const empTagEn = params.requesterEmployeeCode
    ? ` (Emp No: ${params.requesterEmployeeCode})`
    : '';
  const deliveryLabelTh =
    DELIVERY_LABELS[params.deliveryMethod] || params.deliveryMethod;
  const deliveryLabelEn =
    DELIVERY_LABELS_EN[params.deliveryMethod] || params.deliveryMethod;
  const summaryLines = extractFormSummaryLines(
    params.formType,
    params.formData
  );
  const formattedDateTh = formatThaiDateTimeFull(params.createdAt);
  const formattedDateEn = formatEnDateTimeFull(params.createdAt);

  const salutationTh = params.recipientName
    ? `เรียน ${params.recipientName}${params.recipientPositionLabel ? ` (${params.recipientPositionLabel})` : ''}`
    : 'เรียน ผู้บังคับบัญชา / ผู้ที่เกี่ยวข้อง';
  const salutationEn = params.recipientName
    ? `Dear ${params.recipientName},`
    : 'Dear Approver / Related Team,';

  let subject = '';
  let headlineTh = '';
  let headlineEn = '';
  let statusLabel = '';
  let introTh = '';
  let closingTh = '';
  let introEn = '';
  let closingEn = '';
  let ctaLabelTh = 'กดเข้าระบบเพื่อพิจารณาอนุมัติ';
  let ctaLabelEn = 'Open System to Approve';

  if (params.stage === 'pending_dept_head') {
    subject = `[ขออนุมัติ / Approval Request] ${params.docNumber} ${formTitleTh} (${params.formType}) - ${params.requesterName}`;
    headlineTh = 'มีเอกสารคำร้องขออนุมัติใหม่';
    headlineEn = 'New Document Approval Request';
    statusLabel = 'รอหัวหน้าแผนก / ผู้บังคับบัญชาพิจารณาอนุมัติ';
    introTh = `ด้วย ${params.requesterName}${empTagTh} สังกัดแผนก ${params.requesterDepartment} ได้ยื่นคำร้อง${isReimbursement ? 'ขออนุมัติเบิกจ่ายและดำเนินการเอกสาร' : 'ขออนุมัติเอกสาร'}เข้าสู่ระบบ DocFlow TH เพื่อขอความอนุเคราะห์พิจารณาอนุมัติในขั้นตอนหัวหน้าแผนก / ผู้บังคับบัญชา`;
    closingTh =
      'จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ โดยสามารถกดปุ่มด้านล่างเพื่อเข้าสู่ระบบตรวจสอบและลงนามอิเล็กทรอนิกส์ได้ทันที';
    introEn = `${params.requesterName}${empTagEn} from ${params.requesterDepartment} has submitted a document request for Department Head / Supervisor review and approval in DocFlow TH.`;
    closingEn =
      'Please click the button below to log in, review the document details, and complete your electronic approval.';
    ctaLabelTh = 'กดเข้าระบบเพื่อพิจารณาอนุมัติ';
    ctaLabelEn = 'Review & Approve Request';
  } else if (params.stage === 'pending_hr') {
    const isItDoc = params.formType === 'F-GA-007';
    subject = `[ส่งต่อตรวจสอบ / Forwarded to ${isItDoc ? 'HR & IT' : 'HR'}] ${params.docNumber} ${formTitleTh} - ${params.requesterName}`;
    headlineTh = isItDoc
      ? 'ส่งต่อเจ้าหน้าที่ HR / IT ดำเนินการ'
      : 'ส่งต่อฝ่ายบุคคล / บัญชีตรวจสอบ';
    headlineEn = isItDoc
      ? 'Forwarded for HR / IT Verification'
      : 'Forwarded for HR / Accounting Review';
    statusLabel = isItDoc
      ? 'รอเจ้าหน้าที่ HR / สารสนเทศ (IT) อนุมัติ'
      : 'รอฝ่ายบุคคล / บัญชีตรวจสอบและอนุมัติ';
    introTh = `เอกสารคำร้องเลขที่ ${params.docNumber} ของ ${params.requesterName}${empTagTh} แผนก ${params.requesterDepartment} ได้รับการอนุมัติจากหัวหน้าแผนก (${params.actorName || 'ผู้บังคับบัญชา'}) เรียบร้อยแล้ว ขอส่งต่อมายังเจ้าหน้าที่ฝ่ายบุคคล${isItDoc ? ' / เจ้าหน้าที่สารสนเทศ (IT)' : ''} เพื่อโปรดตรวจสอบและดำเนินการต่อ`;
    closingTh =
      'จึงเรียนมาเพื่อโปรดตรวจสอบและกดปุ่มด้านล่างเพื่อเข้าสู่ระบบอนุมัติตามขั้นตอนที่กำหนด';
    introEn = `Document request ${params.docNumber} submitted by ${params.requesterName}${empTagEn} (${params.requesterDepartment}) has been approved by the Department Head (${params.actorName || 'Supervisor'}) and forwarded to ${isItDoc ? 'HR / IT Officer' : 'HR / Administration'} for review and further action.`;
    closingEn =
      'Please press the button below to access the portal, review, and proceed with approval.';
    ctaLabelTh = isItDoc
      ? 'กดเข้าระบบเพื่อดำเนินการอนุมัติ (HR/IT)'
      : 'กดเข้าระบบเพื่อตรวจสอบและอนุมัติ (HR)';
    ctaLabelEn = isItDoc
      ? 'Open System to Approve (HR/IT)'
      : 'Review & Approve (HR)';
  } else if (params.stage === 'pending_manager') {
    subject = `[เสนอผู้บริหารอนุมัติ / Management Approval] ${params.docNumber} ${formTitleTh} - ${params.requesterName}`;
    headlineTh = 'เสนอผู้บริหารพิจารณาอนุมัติขั้นสุดท้าย';
    headlineEn = 'Pending Final Management Approval';
    statusLabel = 'รอผู้จัดการ / ผู้บริหารอนุมัติขั้นสุดท้าย';
    introTh = `เอกสารคำร้องเลขที่ ${params.docNumber} ของ ${params.requesterName}${empTagTh} แผนก ${params.requesterDepartment} ได้ผ่านการตรวจสอบจากหัวหน้าแผนกและฝ่ายบุคคล/บัญชี (${params.actorName || 'HR/บัญชี'}) เรียบร้อยแล้ว จึงขอเรียนเสนอผู้บริหารเพื่อโปรดพิจารณาอนุมัติขั้นสุดท้าย`;
    closingTh =
      'จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติขั้นสุดท้ายผ่านปุ่มเข้าสู่ระบบด้านล่าง';
    introEn = `Document request ${params.docNumber} by ${params.requesterName}${empTagEn} (${params.requesterDepartment}) has completed Department Head and HR/Accounting verification (${params.actorName || 'HR'}) and is now pending final Management approval.`;
    closingEn =
      'Please click the button below to open the system and complete final approval.';
    ctaLabelTh = 'กดเข้าระบบเพื่ออนุมัติขั้นสุดท้าย';
    ctaLabelEn = 'Open System for Final Approval';
  } else if (params.stage === 'approved') {
    subject = `[อนุมัติเรียบร้อยแล้ว / Approved] ${params.docNumber} ${formTitleTh}`;
    headlineTh = 'เอกสารอนุมัติครบทุกขั้นตอนแล้ว';
    headlineEn = 'Document Request Approved';
    statusLabel = 'อนุมัติเรียบร้อยแล้ว';
    introTh = `คำร้องเอกสารเลขที่ ${params.docNumber} (${formTitleTh}) ของ ${params.requesterName}${empTagTh} แผนก ${params.requesterDepartment} ได้รับการอนุมัติเรียบร้อยครบทุกขั้นตอนแล้ว`;
    closingTh =
      params.formType === 'F-HR-011'
        ? 'ท่านสามารถกดปุ่มด้านล่างเพื่อเข้าสู่ระบบตรวจสอบเอกสารหรือสั่งพิมพ์ PDF ได้ทันที'
        : 'กรุณากดปุ่มด้านล่างเพื่อเข้าสู่ระบบตรวจสอบและยืนยันการรับเอกสารพร้อมลงลายมือชื่อ';
    introEn = `Document request ${params.docNumber} (${formTitleEn}) submitted by ${params.requesterName}${empTagEn} (${params.requesterDepartment}) has been fully approved.`;
    closingEn =
      params.formType === 'F-HR-011'
        ? 'You may open the portal below to view or print the approved PDF document.'
        : 'Please click the button below to confirm document receipt and sign electronically.';
    ctaLabelTh = 'เปิดระบบเพื่อดูเอกสาร / ยืนยันรับ';
    ctaLabelEn = 'View Document / Confirm Receipt';
  } else if (params.stage === 'rejected') {
    subject = `[ไม่อนุมัติ / Rejected] ${params.docNumber} ${formTitleTh}`;
    headlineTh = 'เอกสารถูกไม่อนุมัติ / ส่งกลับแก้ไข';
    headlineEn = 'Document Request Not Approved';
    statusLabel = 'ไม่อนุมัติ / ส่งกลับแก้ไข';
    introTh = `เอกสารคำร้องเลขที่ ${params.docNumber} (${formTitleTh}) ของ ${params.requesterName}${empTagTh} แผนก ${params.requesterDepartment} ไม่ได้รับการอนุมัติจาก ${params.actorName || 'ผู้อนุมัติ'}`;
    closingTh =
      'กรุณาตรวจสอบเหตุผลประกอบการพิจารณาและกดปุ่มด้านล่างเพื่อเข้าสู่ระบบดูรายละเอียดเพิ่มเติม';
    introEn = `Document request ${params.docNumber} (${formTitleEn}) submitted by ${params.requesterName}${empTagEn} (${params.requesterDepartment}) was not approved by ${params.actorName || 'Approver'}.`;
    closingEn =
      'Please open the portal below to review the rejection reason and details.';
    ctaLabelTh = 'เข้าระบบเพื่อดูรายละเอียดเอกสาร';
    ctaLabelEn = 'View Document Details';
  } else {
    subject = `[แจ้งรับทราบและอนุมัติ/ดำเนินการต่อ / Action & Approval] ${params.docNumber} ${formTitleTh} - ${params.requesterName}`;
    headlineTh = needsApprovalAction
      ? 'แจ้งผู้เกี่ยวข้องเพื่อรับทราบและพิจารณาอนุมัติ'
      : 'แจ้งผู้เกี่ยวข้องรับทราบสถานะเอกสาร';
    headlineEn = needsApprovalAction
      ? 'Action & Approval Notification'
      : 'Document Status Notification (FYI)';
    statusLabel = needsApprovalAction
      ? 'แจ้งผู้เกี่ยวข้อง · รอตรวจสอบและอนุมัติ'
      : 'แจ้งผู้เกี่ยวข้องรับทราบและดำเนินเอกสารต่อ';
    introTh = `ขอแจ้งให้ผู้ที่เกี่ยวข้องรับทราบและร่วมดำเนินเอกสารคำร้องเลขที่ ${params.docNumber} (${formTitleTh}) ซึ่งยื่นโดย ${params.requesterName}${empTagTh} แผนก ${params.requesterDepartment} เพื่อให้การพิจารณาอนุมัติและการประสานงานดำเนินไปอย่างต่อเนื่อง`;
    closingTh =
      'ท่านสามารถกดปุ่มด้านล่างเพื่อเข้าสู่ระบบตรวจสอบรายละเอียด พิจารณาอนุมัติ หรือดำเนินการในส่วนที่เกี่ยวข้องได้ทันที';
    introEn = `Please be informed and proceed with review/approval for document request ${params.docNumber} (${formTitleEn}), submitted by ${params.requesterName}${empTagEn} (${params.requesterDepartment}).`;
    closingEn =
      'Please click the button below to access the portal, review the document, and complete approval or follow-up actions.';
    ctaLabelTh = needsApprovalAction
      ? 'กดเข้าระบบเพื่อตรวจสอบและอนุมัติ'
      : 'เข้าระบบเพื่อรับทราบและดำเนินการต่อ';
    ctaLabelEn = needsApprovalAction
      ? 'Open System to Review & Approve'
      : 'Open Portal & Proceed';
  }

  const detailPairsTh: Array<{ label: string; value: string }> = [
    { label: 'เลขที่เอกสาร', value: params.docNumber },
    { label: 'แบบฟอร์ม', value: `${params.formType} - ${formTitleTh}` },
    { label: 'ผู้ยื่นคำร้อง', value: `${params.requesterName}${empTagTh}` },
    { label: 'แผนก / ฝ่าย', value: params.requesterDepartment },
    { label: 'ช่องทางรับเอกสาร', value: deliveryLabelTh },
    { label: 'วันเวลาที่ทำรายการ', value: formattedDateTh },
    ...summaryLines.map((line) => {
      const idx = line.th.indexOf(':');
      return idx > 0
        ? {
            label: line.th.slice(0, idx).trim(),
            value: line.th.slice(idx + 1).trim(),
          }
        : { label: 'รายละเอียด', value: line.th };
    }),
    ...(params.relatedRecipientsText
      ? [{ label: 'ผู้เกี่ยวข้องที่แจ้ง', value: params.relatedRecipientsText }]
      : []),
    ...(params.comment
      ? [{ label: 'ความเห็น / เหตุผล', value: params.comment }]
      : []),
    ...(params.customNote
      ? [{ label: 'ข้อความเพิ่มเติม', value: params.customNote }]
      : []),
  ];

  const detailPairsEn: Array<{ label: string; value: string }> = [
    { label: 'Document No.', value: params.docNumber },
    { label: 'Form Type', value: `${params.formType} - ${formTitleEn}` },
    { label: 'Requester', value: `${params.requesterName}${empTagEn}` },
    { label: 'Department', value: params.requesterDepartment },
    { label: 'Delivery Method', value: deliveryLabelEn },
    { label: 'Submitted / Updated', value: formattedDateEn },
    ...summaryLines.map((line) => {
      const idx = line.en.indexOf(':');
      return idx > 0
        ? {
            label: line.en.slice(0, idx).trim(),
            value: line.en.slice(idx + 1).trim(),
          }
        : { label: 'Detail', value: line.en };
    }),
    ...(params.relatedRecipientsText
      ? [{ label: 'Related Recipients', value: params.relatedRecipientsText }]
      : []),
    ...(params.comment
      ? [{ label: 'Comment / Reason', value: params.comment }]
      : []),
    ...(params.customNote
      ? [{ label: 'Sender Note', value: params.customNote }]
      : []),
  ];

  const detailLinesTh = detailPairsTh.map((r) => `• ${r.label}: ${r.value}`);
  const detailLinesEn = detailPairsEn.map((r) => `• ${r.label}: ${r.value}`);

  const body = [
    `=== [${params.docNumber}] ${formTitleTh} / ${formTitleEn} ===`,
    salutationTh,
    '',
    introTh,
    '',
    `• เลขที่เอกสาร (Doc No.): ${params.docNumber}`,
    `• แบบฟอร์ม (Form): ${params.formType} - ${formTitleTh}`,
    `• ผู้ยื่นคำร้อง (Requester): ${params.requesterName}${empTagTh}`,
    `• แผนก (Department): ${params.requesterDepartment}`,
    `• ช่องทางรับเอกสาร (Delivery): ${deliveryLabelTh}`,
    `• วันเวลา (Timestamp): ${formattedDateTh}`,
    ...(summaryLines.length > 0
      ? summaryLines.map((l) => `• ${l.th}`)
      : []),
    ...(params.relatedRecipientsText
      ? [`• ผู้เกี่ยวข้องที่แจ้ง (Related Recipients): ${params.relatedRecipientsText}`]
      : []),
    ...(params.customNote ? [`• หมายเหตุ (Note): ${params.customNote}`] : []),
    '',
    closingTh,
    '',
    `[ กดเข้าระบบเพื่อตรวจสอบ / พิจารณาอนุมัติ ]`,
    actionUrl,
    '',
    '------------------------------------------------------------',
    salutationEn,
    '',
    introEn,
    '',
    `• Document No.: ${params.docNumber}`,
    `• Form: ${params.formType} - ${formTitleEn}`,
    `• Requester: ${params.requesterName}${empTagEn}`,
    `• Department: ${params.requesterDepartment}`,
    `• Delivery: ${deliveryLabelEn}`,
    `• Date/Time: ${formattedDateEn}`,
    ...(summaryLines.length > 0
      ? summaryLines.map((l) => `• ${l.en}`)
      : []),
    ...(params.relatedRecipientsText
      ? [`• Related Recipients: ${params.relatedRecipientsText}`]
      : []),
    '',
    closingEn,
    '',
    `Direct Approval Link: ${actionUrl}`,
    `Portal Home: ${portalUrl}`,
    '',
    'SUMINO AAPICO (Thailand) Co.,Ltd. · DocFlow TH System',
  ]
    .join('\n')
    .slice(0, 4850);

  const docTheme = getDocumentColorTheme(params.formType);
  const flexEvent = mapStageToFlexEvent(params.stage, params.currentStatus);
  const statusTheme = getStatusColorTheme(flexEvent);
  const badgeText =
    params.stage === 'notify' ? 'แจ้งผู้เกี่ยวข้อง' : statusTheme.badgeText;
  const stepProgressLine = buildEmailStepProgress(
    params.formType,
    params.stage,
    params.currentStatus
  );

  const ctaBg =
    params.stage === 'rejected'
      ? '#B91C1C'
      : params.stage === 'approved'
      ? '#047857'
      : needsApprovalAction
      ? '#047857'
      : docTheme.headerBg;

  const renderFlexTableRows = (
    rows: Array<{ label: string; value: string }>,
    highlightDoc = false
  ) =>
    rows
      .map((row, index) => {
        const isDocRow = highlightDoc && index === 0;
        const valColor = isDocRow ? docTheme.accent : '#0F172A';
        const valWeight = isDocRow ? '800' : '600';
        return `<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;color:#64748B;font-size:12px;width:150px;vertical-align:top;background-color:#F8FAFC;">${escapeHtml(row.label)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;color:${valColor};font-size:13px;font-weight:${valWeight};vertical-align:top;background-color:#FFFFFF;">${escapeHtml(row.value)}</td>
        </tr>`;
      })
      .join('');

  const htmlBody = `
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F1F5F9;padding:24px 12px;font-family:'Sarabun','Segoe UI',Tahoma,sans-serif;">
  <tr>
    <td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;margin:0 auto;background-color:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #CBD5E1;box-shadow:0 8px 24px rgba(15,23,42,0.08);">
        <!-- Flex Header Banner -->
        <tr>
          <td style="background-color:${docTheme.headerBg};padding:20px 22px;color:#FFFFFF;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
              <tr>
                <td align="left" style="vertical-align:middle;">
                  <span style="display:inline-block;background-color:#FFFFFF;color:${docTheme.headerBg};font-size:11px;font-weight:800;padding:3px 9px;border-radius:4px;font-family:monospace;">${escapeHtml(params.formType)}</span>
                  <span style="display:inline-block;color:${docTheme.subtextColor};font-size:11px;font-weight:600;margin-left:6px;">${escapeHtml(docTheme.tagLabel)}</span>
                </td>
                <td align="right" style="vertical-align:middle;">
                  <span style="display:inline-block;background-color:${statusTheme.statusBg};color:${statusTheme.statusTextColor};font-size:11px;font-weight:800;padding:3px 10px;border-radius:4px;">${escapeHtml(badgeText)}</span>
                </td>
              </tr>
            </table>
            <div style="font-size:19px;font-weight:800;line-height:1.35;margin-top:12px;color:#FFFFFF;">${escapeHtml(headlineTh)}</div>
            <div style="font-size:12px;font-weight:600;color:${docTheme.subtextColor};margin-top:3px;">${escapeHtml(headlineEn)} · ${escapeHtml(formTitleTh)}</div>
          </td>
        </tr>

        <!-- Body Content -->
        <tr>
          <td style="padding:22px;color:#0F172A;font-size:13px;line-height:1.65;">
            <!-- Status Callout Strip -->
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${statusTheme.statusBg};border-left:4px solid ${statusTheme.statusColor};border-radius:8px;margin-bottom:14px;">
              <tr>
                <td style="padding:10px 14px;">
                  <div style="font-size:11px;color:#475569;font-weight:600;">สถานะล่าสุด · Current Status</div>
                  <div style="font-size:13px;color:${statusTheme.statusTextColor};font-weight:800;margin-top:2px;">${escapeHtml(statusLabel)}</div>
                </td>
              </tr>
            </table>

            <!-- Workflow Progress Pill -->
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${docTheme.softBg};border-radius:8px;margin-bottom:16px;">
              <tr>
                <td align="center" style="padding:8px 12px;font-size:11px;font-weight:700;color:${docTheme.headerBg};">
                  ${escapeHtml(stepProgressLine)}
                </td>
              </tr>
            </table>

            <!-- Thai Section -->
            <div style="font-size:11px;font-weight:800;color:${docTheme.headerBg};text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;">รายละเอียดภาษาไทย (THAI)</div>
            <div style="font-size:14px;font-weight:700;color:#0F172A;margin-bottom:6px;">${escapeHtml(salutationTh)}</div>
            <p style="margin:0 0 12px 0;color:#334155;font-size:13px;">${escapeHtml(introTh)}</p>

            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;margin-bottom:14px;">
              <tbody>${renderFlexTableRows(detailPairsTh, true)}</tbody>
            </table>
            <p style="margin:0 0 18px 0;color:#334155;font-size:13px;">${escapeHtml(closingTh)}</p>

            <!-- Primary Action Buttons -->
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0 20px 0;">
              <tr>
                <td align="center">
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td align="center" bgcolor="${ctaBg}" style="border-radius:10px;box-shadow:0 4px 12px rgba(4,120,87,0.25);">
                        <a href="${escapeHtml(actionUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:800;color:#FFFFFF;text-decoration:none;border-radius:10px;letter-spacing:0.3px;">
                          &#10003; ${escapeHtml(ctaLabelTh)} &rarr;
                        </a>
                      </td>
                    </tr>
                    <tr>
                      <td align="center" style="padding-top:10px;">
                        <a href="${escapeHtml(portalUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:7px 16px;font-size:11px;font-weight:700;color:#475569;background-color:#F1F5F9;border:1px solid #CBD5E1;text-decoration:none;border-radius:6px;">
                          เปิดหน้าหลักระบบคำร้อง (DocFlow TH Portal)
                        </a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            <hr style="border:none;border-top:1px dashed #CBD5E1;margin:18px 0;" />

            <!-- English Summary Section -->
            <div style="font-size:11px;font-weight:800;color:#0369A1;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;">English Summary</div>
            <div style="font-size:14px;font-weight:700;color:#0F172A;margin-bottom:6px;">${escapeHtml(salutationEn)}</div>
            <p style="margin:0 0 10px 0;color:#334155;font-size:13px;">${escapeHtml(introEn)}</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;margin-bottom:12px;">
              <tbody>${renderFlexTableRows(detailPairsEn, true)}</tbody>
            </table>
            <p style="margin:0 0 10px 0;color:#334155;font-size:13px;">${escapeHtml(closingEn)}</p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:14px 22px;font-size:11px;color:#64748B;">
            <div style="margin-bottom:4px;word-break:break-all;">
              <strong>ลิงก์อนุมัติ / Open Link:</strong> <a href="${escapeHtml(actionUrl)}" style="color:${docTheme.headerBg};font-weight:700;">${escapeHtml(actionUrl)}</a>
            </div>
            <div style="border-top:1px solid #E2E8F0;padding-top:8px;margin-top:6px;color:#475569;">
              <strong>SUMINO AAPICO (Thailand) Co.,Ltd.</strong> · ระบบจัดการคำร้องเอกสารอิเล็กทรอนิกส์ (DocFlow TH)
            </div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`.trim();

  const flexCard: EmailFlexCardModel = {
    headerBg: docTheme.headerBg,
    accent: docTheme.accent,
    softBg: docTheme.softBg,
    subtextColor: docTheme.subtextColor,
    tagLabel: docTheme.tagLabel,
    statusColor: statusTheme.statusColor,
    statusBg: statusTheme.statusBg,
    statusTextColor: statusTheme.statusTextColor,
    badgeText,
    headlineTh,
    headlineEn,
    formCode: params.formType,
    formTitleTh,
    formTitleEn,
    docNumber: params.docNumber,
    stepProgressLine,
    statusLabel,
    salutationTh,
    introTh,
    closingTh,
    detailRowsTh: detailPairsTh,
    salutationEn,
    introEn,
    closingEn,
    detailRowsEn: detailPairsEn,
    ctaLabelTh,
    ctaLabelEn,
    ctaBg,
    actionUrl,
    portalUrl,
    recipientName: params.recipientName,
    recipientEmail: params.recipientEmail,
  };

  const mailtoParams = new URLSearchParams();
  mailtoParams.set('subject', subject);
  mailtoParams.set('body', body);
  const cleanRecipient = String(params.recipientEmail || '')
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e && !e.endsWith('@suminoaapico.local'))
    .join(',');
  const mailtoHref = `mailto:${cleanRecipient}?${mailtoParams
    .toString()
    .replace(/\+/g, '%20')}`;

  return {
    subject,
    body,
    htmlBody,
    actionUrl,
    portalUrl,
    mailtoHref,
    flexCard,
  };
}

export function buildFormalEmailForRequestSnapshot(
  req: DocumentRequest,
  recipient: {
    email: string;
    name: string;
    positionLabel?: string;
  },
  stageOverride?: EmailTemplateStage,
  options?: {
    customNote?: string;
    relatedRecipientsText?: string;
  }
): FormalEmailOutput {
  const stage: EmailTemplateStage =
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
    currentStatus: req.status,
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
    customNote: options?.customNote,
    relatedRecipientsText: options?.relatedRecipientsText,
    createdAt: req.updatedAt || req.createdAt,
  });
}
