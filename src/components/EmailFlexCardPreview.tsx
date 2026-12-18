import React from 'react';
import { CheckCircle2, ExternalLink, FileText, Globe } from 'lucide-react';
import type { EmailFlexCardModel } from '../lib/email-templates';

interface EmailFlexCardPreviewProps {
  card: EmailFlexCardModel;
  showEnglish?: boolean;
}

export const EmailFlexCardPreview: React.FC<EmailFlexCardPreviewProps> = ({
  card,
  showEnglish = true,
}) => {
  return (
    <div className="rounded-2xl border border-slate-300 bg-white shadow-sm overflow-hidden max-w-[600px] mx-auto">
      {/* Flex Header Banner */}
      <div
        className="px-5 py-4 text-white"
        style={{ backgroundColor: card.headerBg }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-block bg-white px-2 py-0.5 rounded text-[11px] font-extrabold font-mono"
              style={{ color: card.headerBg }}
            >
              {card.formCode}
            </span>
            <span
              className="text-[11px] font-semibold"
              style={{ color: card.subtextColor }}
            >
              {card.tagLabel}
            </span>
          </div>
          <span
            className="inline-block px-2.5 py-0.5 rounded text-[11px] font-bold"
            style={{
              backgroundColor: card.statusBg,
              color: card.statusTextColor,
            }}
          >
            {card.badgeText}
          </span>
        </div>

        <div className="text-base sm:text-lg font-extrabold mt-2.5 leading-snug">
          {card.headlineTh}
        </div>
        <div
          className="text-xs font-medium mt-0.5"
          style={{ color: card.subtextColor }}
        >
          {card.headlineEn} · {card.formTitleTh}
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5 space-y-3.5 text-xs text-slate-900">
        {/* Status Accent Strip */}
        <div
          className="rounded-lg px-3.5 py-2.5 border-l-4"
          style={{
            backgroundColor: card.statusBg,
            borderLeftColor: card.statusColor,
          }}
        >
          <div className="text-[11px] font-semibold text-slate-600">
            สถานะล่าสุด · Current Status
          </div>
          <div
            className="text-xs sm:text-sm font-extrabold mt-0.5"
            style={{ color: card.statusTextColor }}
          >
            {card.statusLabel}
          </div>
        </div>

        {/* Workflow Progress Pill */}
        <div
          className="rounded-lg px-3 py-2 text-center text-[11px] font-bold"
          style={{
            backgroundColor: card.softBg,
            color: card.headerBg,
          }}
        >
          {card.stepProgressLine}
        </div>

        {/* Thai Details */}
        <div className="space-y-2">
          <div
            className="text-[11px] font-extrabold uppercase tracking-wide"
            style={{ color: card.headerBg }}
          >
            รายละเอียดภาษาไทย (THAI)
          </div>
          <div className="text-sm font-bold text-slate-900">
            {card.salutationTh}
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {card.introTh}
          </p>

          <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70 divide-y divide-slate-200">
            {card.detailRowsTh.map((row, idx) => (
              <div
                key={`${row.label}-${idx}`}
                className="grid grid-cols-12 gap-2 px-3 py-2 text-xs"
              >
                <div className="col-span-5 sm:col-span-4 text-slate-500 font-medium">
                  {row.label}
                </div>
                <div
                  className="col-span-7 sm:col-span-8 font-semibold break-words"
                  style={{ color: idx === 0 ? card.accent : '#0f172a' }}
                >
                  {row.value}
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            {card.closingTh}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="pt-2 pb-1 flex flex-col items-center gap-2">
          <a
            href={card.actionUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-xs sm:text-sm font-extrabold text-white shadow-xs transition-opacity hover:opacity-95"
            style={{ backgroundColor: card.ctaBg }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {card.ctaLabelTh} / {card.ctaLabelEn}
            </span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>

          <a
            href={card.portalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg text-[11px] font-bold border border-slate-300 transition-colors hover:opacity-90"
            style={{
              backgroundColor: card.softBg,
              color: card.headerBg,
            }}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>เปิดหน้าหลักระบบคำร้อง (DocFlow TH Portal)</span>
          </a>
        </div>

        {showEnglish && (
          <div className="pt-3 border-t border-dashed border-slate-300 space-y-2">
            <div className="text-[11px] font-extrabold text-sky-700 uppercase tracking-wide">
              English Summary
            </div>
            <div className="text-sm font-bold text-slate-900">
              {card.salutationEn}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {card.introEn}
            </p>
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70 divide-y divide-slate-200">
              {card.detailRowsEn.map((row, idx) => (
                <div
                  key={`en-${row.label}-${idx}`}
                  className="grid grid-cols-12 gap-2 px-3 py-1.5 text-xs"
                >
                  <div className="col-span-5 sm:col-span-4 text-slate-500 font-medium">
                    {row.label}
                  </div>
                  <div
                    className="col-span-7 sm:col-span-8 font-semibold break-words"
                    style={{ color: idx === 0 ? card.accent : '#0f172a' }}
                  >
                    {row.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="bg-slate-50 border-t border-slate-200 px-4 py-3 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
          <FileText className="w-3.5 h-3.5 text-slate-400" />
          <span>SUMINO AAPICO (Thailand) · DocFlow TH</span>
        </span>
        <span className="font-mono text-[10px] truncate max-w-[260px]">
          {card.portalUrl}
        </span>
      </div>
    </div>
  );
};
