import React, { useMemo, useState } from 'react';
import { Check, Mail, Search, Users, X } from 'lucide-react';
import type { EmailRecipientCandidate } from '../lib/firestore-db';

interface EmailRecipientSelectorProps {
  candidates: EmailRecipientCandidate[];
  selectedIds: string[];
  onChangeSelectedIds: (nextIds: string[]) => void;
  presetApproverIds?: string[];
  presetApproverLabel?: string;
  presetDeptIds?: string[];
  compact?: boolean;
}

export function dedupeCandidatePersons(
  candidates: EmailRecipientCandidate[]
): EmailRecipientCandidate[] {
  const seen = new Set<string>();
  const out: EmailRecipientCandidate[] = [];
  for (const c of candidates) {
    if (!c.email || c.email.endsWith('@suminoaapico.local')) continue;
    const baseThai = c.name.split('(')[0].trim().toLowerCase();
    const personKey = `${baseThai}|${c.email.trim().toLowerCase()}`;
    if (seen.has(personKey)) continue;
    seen.add(personKey);
    out.push(c);
  }
  return out;
}

export function collectUniqueRecipientsFromIds(
  candidates: EmailRecipientCandidate[],
  selectedIds: string[]
): Array<{ empNo: string; email: string; name: string }> {
  const idSet = new Set(selectedIds);
  const byEmail = new Map<string, { empNo: string; email: string; name: string }>();

  for (const c of candidates) {
    const id = c.empNo || c.uid;
    if (!idSet.has(id)) continue;
    const cleanEmail = String(c.email || '').trim();
    const key = cleanEmail.toLowerCase();
    if (!cleanEmail || cleanEmail.endsWith('@suminoaapico.local')) continue;
    const displayName = c.empNo ? `${c.name} (${c.empNo})` : c.name;
    const prev = byEmail.get(key);
    if (!prev) {
      byEmail.set(key, {
        empNo: c.empNo,
        email: cleanEmail,
        name: displayName,
      });
    } else if (!prev.name.includes(c.empNo)) {
      byEmail.set(key, {
        ...prev,
        name: `${prev.name}, ${displayName}`,
      });
    }
  }

  return Array.from(byEmail.values());
}

export const EmailRecipientSelector: React.FC<EmailRecipientSelectorProps> = ({
  candidates,
  selectedIds,
  onChangeSelectedIds,
  presetApproverIds = [],
  presetApproverLabel = 'เลือกผู้อนุมัติที่เกี่ยวข้อง',
  presetDeptIds = [],
  compact = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');

  const uniqueCandidates = useMemo(
    () => dedupeCandidatePersons(candidates),
    [candidates]
  );

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const c of uniqueCandidates) {
      const primary = (c.department || 'อื่นๆ').split('(')[0].trim();
      if (primary) set.add(primary);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [uniqueCandidates]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return uniqueCandidates.filter((c) => {
      const primary = (c.department || 'อื่นๆ').split('(')[0].trim();
      if (deptFilter !== 'ALL' && primary !== deptFilter) return false;
      if (!q) return true;
      const haystack = `${c.empNo} ${c.name} ${c.position} ${c.department} ${c.email}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [uniqueCandidates, searchTerm, deptFilter]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedCandidates = useMemo(
    () => uniqueCandidates.filter((c) => selectedSet.has(c.empNo || c.uid)),
    [uniqueCandidates, selectedSet]
  );

  const uniqueEmailCount = useMemo(
    () => collectUniqueRecipientsFromIds(uniqueCandidates, selectedIds).length,
    [uniqueCandidates, selectedIds]
  );

  const toggleCandidate = (id: string) => {
    if (selectedSet.has(id)) {
      onChangeSelectedIds(selectedIds.filter((x) => x !== id));
    } else {
      onChangeSelectedIds([...selectedIds, id]);
    }
  };

  const addPresetIds = (ids: string[]) => {
    const merged = Array.from(new Set([...selectedIds, ...ids]));
    onChangeSelectedIds(merged);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Users className="w-3.5 h-3.5 text-blue-900 shrink-0" />
          <span>
            เลือกแล้ว {selectedCandidates.length} ท่าน ({uniqueEmailCount} อีเมล)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {presetApproverIds.length > 0 && (
            <button
              type="button"
              onClick={() => addPresetIds(presetApproverIds)}
              className="px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
            >
              + {presetApproverLabel}
            </button>
          )}
          {presetDeptIds.length > 0 && (
            <button
              type="button"
              onClick={() => addPresetIds(presetDeptIds)}
              className="px-2.5 py-1 text-[11px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors"
            >
              + ทุกคนในแผนก
            </button>
          )}
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeSelectedIds([])}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
            >
              ล้างที่เลือก
            </button>
          )}
        </div>
      </div>

      {selectedCandidates.length > 0 && (
        <div className="flex flex-wrap gap-1.5 p-2 rounded-lg bg-slate-50 border border-slate-200">
          {selectedCandidates.map((c) => {
            const id = c.empNo || c.uid;
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-blue-200 text-[11px] text-slate-800"
              >
                <span className="font-mono font-semibold text-blue-900">
                  {c.empNo}
                </span>
                <span className="truncate max-w-[160px]">
                  {c.name.split('(')[0].trim()}
                </span>
                <button
                  type="button"
                  onClick={() => toggleCandidate(id)}
                  className="text-slate-400 hover:text-red-600 ml-0.5"
                  aria-label={`นำ ${c.name} ออก`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-7 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ค้นหาชื่อ รหัสพนักงาน ตำแหน่ง หรืออีเมล..."
            className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 text-xs bg-white text-slate-900 focus:outline-none focus:border-blue-800"
          />
        </div>
        <div className="sm:col-span-5">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-800"
          >
            <option value="ALL">ทุกแผนก ({uniqueCandidates.length} ท่าน)</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                แผนก {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        className={`border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-y-auto bg-white ${
          compact ? 'max-h-56' : 'max-h-72'
        }`}
      >
        {filtered.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-500">
            ไม่พบรายชื่อผู้รับอีเมลที่ตรงกับคำค้นหา
          </div>
        ) : (
          filtered.map((c) => {
            const id = c.empNo || c.uid;
            const checked = selectedSet.has(id);
            return (
              <label
                key={id}
                className={`flex items-start gap-2.5 px-3 py-2 cursor-pointer transition-colors ${
                  checked ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleCandidate(id)}
                  className="mt-0.5 rounded accent-blue-900 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      <span className="font-mono text-blue-900 mr-1.5">
                        {c.empNo}
                      </span>
                      {c.name}
                    </span>
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {c.position} · {c.department}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-mono text-slate-600 mt-0.5 truncate">
                    <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{c.email}</span>
                    {checked && (
                      <Check className="w-3 h-3 text-emerald-600 shrink-0 ml-auto" />
                    )}
                  </div>
                </div>
              </label>
            );
          })
        )}
      </div>
    </div>
  );
};
