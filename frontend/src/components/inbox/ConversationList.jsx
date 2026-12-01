import { Search } from "lucide-react";
import { fmtClock, fmtPhone } from "@/lib/api";
import { Input } from "@/components/ui/input";

const FILTERS = [["all", "Semua"], ["mine", "Milik saya"], ["handoff", "Handoff"], ["unassigned", "Belum assign"]];

export function ConversationList({ items, selected, onSelect, filter, setFilter, q, setQ }) {
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-slate-200 p-3">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / nomor" className="pl-8" data-testid="inbox-search-input" />
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} data-testid={`inbox-filter-${k}`}
              className={`rounded-full px-2.5 py-1 text-xs transition-colors ${filter === k ? "bg-[#0D7A5F] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{l}</button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto" data-testid="inbox-conversation-list">
        {!items?.length && <div className="p-6 text-center text-sm text-slate-500" data-testid="inbox-empty">Tidak ada percakapan.</div>}
        {(items || []).map((c) => (
          <button key={c.id} onClick={() => onSelect(c.id)} data-testid={`conversation-item-${c.id}`}
            className={`block w-full border-b border-slate-100 px-3 py-3 text-left transition-colors hover:bg-slate-50 ${selected === c.id ? "border-l-4 border-l-[#0D7A5F] bg-[#F3FAF7]" : "border-l-4 border-l-transparent"}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-semibold">{c.contact_name || fmtPhone(c.phone)}</span>
              <span className="tnum shrink-0 text-[11px] text-slate-400">{fmtClock(c.last_message_at)}</span>
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="flex-1 truncate text-xs text-slate-500">{c.last_message}</span>
              {c.unread > 0 && <span className="rounded-full bg-[#0D7A5F] px-1.5 text-[10px] font-semibold text-white">{c.unread}</span>}
            </div>
            <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
              <span className="rounded bg-slate-100 px-1 text-slate-500">{c.device_name}</span>
              {c.handoff && <span className="rounded bg-amber-100 px-1 font-semibold text-amber-800">HANDOFF</span>}
              {c.automation_paused && !c.handoff && <span className="rounded bg-slate-200 px-1 text-slate-600">PAUSED</span>}
              {c.assigned_agent_name && <span className="rounded bg-sky-50 px-1 text-sky-700">{c.assigned_agent_name}</span>}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
