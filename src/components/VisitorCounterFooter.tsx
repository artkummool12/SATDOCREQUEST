import React, { useEffect, useState } from 'react';
import { Users, Activity } from 'lucide-react';
import {
  recordVisitorSessionOnce,
  startPresenceHeartbeat,
  subscribeVisitorStats,
  type VisitorStats,
} from '../lib/visitor-stats';

interface VisitorCounterFooterProps {
  lang: 'th' | 'jp' | 'en';
}

export const VisitorCounterFooter: React.FC<VisitorCounterFooterProps> = ({ lang }) => {
  const [stats, setStats] = useState<VisitorStats>({ totalVisits: 12580, onlineNow: 1 });

  useEffect(() => {
    // Record visit once per session (prevents F5 refresh inflation)
    recordVisitorSessionOnce();

    // Start presence heartbeat
    const cleanupHeartbeat = startPresenceHeartbeat();

    // Subscribe to visitor stats
    const unsubscribeStats = subscribeVisitorStats((newStats) => {
      setStats(newStats);
    });

    return () => {
      cleanupHeartbeat();
      unsubscribeStats();
    };
  }, []);

  const labels = {
    th: {
      total: 'ผู้เข้าชมทั้งหมด',
      online: 'กำลังออนไลน์',
      visitorsUnit: 'ครั้ง',
      onlineUnit: 'ท่าน',
    },
    jp: {
      total: '累計訪問者数',
      online: 'オンライン中',
      visitorsUnit: '回',
      onlineUnit: '名',
    },
  }[lang === 'jp' ? 'jp' : 'th'];

  return (
    <footer className="py-4 px-6 bg-white/80 backdrop-blur-md border-t border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-4 no-print mt-auto">
      <div className="flex items-center gap-2">
        <span className="font-bold text-slate-900">
          SUMINO AAPICO (Thailand) Co., Ltd.
        </span>
        <span className="text-slate-400">·</span>
        <span className="text-slate-500">DocFlow TH System</span>
      </div>

      <div className="flex items-center gap-4 sm:gap-6">
        <div className="flex items-center gap-1.5 bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
          <Users className="w-3.5 h-3.5 text-blue-900" />
          <span className="font-medium text-slate-600">{labels.total}:</span>
          <span className="font-mono font-bold text-slate-900 tabular-nums">
            {stats.totalVisits.toLocaleString()}
          </span>
          <span className="text-[11px] text-slate-500">{labels.visitorsUnit}</span>
        </div>

        <div className="flex items-center gap-1.5 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <Activity className="w-3.5 h-3.5 text-emerald-700" />
          <span className="font-medium text-emerald-900">{labels.online}:</span>
          <span className="font-mono font-bold text-emerald-900 tabular-nums">
            {stats.onlineNow}
          </span>
          <span className="text-[11px] text-emerald-700">{labels.onlineUnit}</span>
        </div>
      </div>
    </footer>
  );
};
