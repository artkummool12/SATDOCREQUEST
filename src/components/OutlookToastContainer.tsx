import React from 'react';
import { FileText, MailCheck, X, ExternalLink } from 'lucide-react';
import type { OutlookToastItem } from '../types/document';

export function formatCurrentRequestHeadline(date = new Date()): string {
  const datePart = date.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return `มีการร้องขอเอกสารใหม่ วันที่ ${datePart} เวลา ${timePart} น.`;
}

export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    playTone(587.33, now, 0.16);
    playTone(880, now + 0.12, 0.24);
  } catch {
    // Ignore autoplay / audio context restrictions gracefully
  }
}

export function triggerDesktopNotification(
  toast: OutlookToastItem,
  onSelectRequest?: (requestId: string) => void
): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;

  try {
    const n = new window.Notification('SUMINO AAPICO · แจ้งเตือนเอกสารใหม่', {
      body: `${toast.headline}\n${toast.docNumber} (${toast.formTitle})\nผู้ยื่นคำร้อง: ${toast.requesterName} · ${toast.requesterDepartment}`,
      icon: '/assets/aistudio/LOGO_34f0bd18.png',
      tag: toast.requestId || toast.id,
    });
    n.onclick = () => {
      try {
        window.focus();
        n.close();
      } catch {
        // ignore focus restriction
      }
      if (toast.requestId && onSelectRequest) {
        onSelectRequest(toast.requestId);
      }
    };
  } catch {
    // Ignore restricted Notification environments
  }
}

interface OutlookToastContainerProps {
  toasts: OutlookToastItem[];
  onDismiss: (id: string) => void;
  onSelectRequest: (requestId: string) => void;
}

export const OutlookToastContainer: React.FC<OutlookToastContainerProps> = ({
  toasts,
  onDismiss,
  onSelectRequest,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-4 right-3 sm:right-4 z-50 flex flex-col gap-3 w-[calc(100vw-1.5rem)] max-w-sm pointer-events-none no-print"
      aria-live="polite"
      aria-label="การแจ้งเตือนเอกสารใหม่"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto bg-white border border-slate-300 rounded-lg shadow-xl overflow-hidden transition-all"
        >
          {/* Outlook-style Corporate Header Strip */}
          <div className="bg-blue-900 text-white px-3.5 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MailCheck className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-xs font-bold tracking-tight truncate">
                DocFlow · แจ้งเตือนคำร้องเอกสาร
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss(toast.id);
              }}
              className="p-0.5 rounded text-blue-100 hover:text-white hover:bg-blue-800 transition-colors shrink-0"
              aria-label="ปิดการแจ้งเตือน"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Clickable Notification Body */}
          <button
            type="button"
            onClick={() => {
              onDismiss(toast.id);
              if (toast.requestId) {
                onSelectRequest(toast.requestId);
              }
            }}
            className="w-full text-left p-3.5 hover:bg-slate-50 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
              <FileText className="w-4 h-4 text-blue-900" />
            </div>

            <div className="flex-1 min-w-0 space-y-1">
              <div className="text-xs font-bold text-slate-900 leading-snug">
                {toast.headline}
              </div>
              <div className="text-xs text-blue-900 font-semibold truncate">
                {toast.docNumber} · {toast.formTitle}
              </div>
              <div className="text-[11px] text-slate-600 truncate">
                ผู้ยื่น: {toast.requesterName} ({toast.requesterDepartment})
              </div>
              {toast.requestId && (
                <div className="pt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-blue-800">
                  <span>คลิกเพื่อเปิดดูเอกสาร</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              )}
            </div>
          </button>
        </div>
      ))}
    </div>
  );
};
