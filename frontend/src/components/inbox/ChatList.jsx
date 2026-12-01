import { Search, Trash2 } from "lucide-react";
import { fmtClock, fmtPhone } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";

const MODES = [["all", "All"], ["ai", "AI"], ["you", "You"]];
const PILLS = [["all", "Semua"], ["handoff", "Handoff"], ["unassigned", "Belum assign"], ["mine", "Milik saya"]];

const seg = (on) => `flex-1 rounded-full py-2 text-xs font-semibold transition-colors ${on ? "bg-[#0D7A5F]" : "text-slate-500 hover:text-slate-900"}`;
const pill = (on) => `rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${on ? "border-transparent bg-[#0D7A5F]" : "border-slate-200 text-slate-600 hover:bg-slate-100"}`;

function ChatCard({ c, active, checked, onCheck, onSelect, canSelect }) {
  const initial = (c.contact_name || c.phone || "?").trim()[0]?.toUpperCase();
  return (
    <div onClick={() => onSelect(c.id)} data-testid={`conversation-item-${c.id}`}
      className={`flex cursor-pointer gap-3 rounded-2xl border p-3 transition-colors ${active ? "border-[#5B4521] bg-[#F3FAF7]" : "border-transparent hover:bg-slate-50"}`}>
      {canSelect && (
        <div className="pt-3" onClick={(e) => e.stopPropagation()}>
          <Checkbox checked={checked} onCheckedChange={onCheck} data-testid={`conversation-check-${c.id}`} />
        </div>
      )}
      <div className="relative h-10 w-10 shrink-0">
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-100 font-semibold">{initial}</div>
        <span className={`absolute -bottom-1 -right-1 rounded-full px-1 text-[9px] font-bold ${c.handoff ? "bg-emerald-400 text-emerald-950" : "bg-[#0D7A5F]"}`}>{c.handoff ? "YOU" : "AI"}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold text-slate-900">{c.contact_name || fmtPhone(c.phone)}</span>
          <span className="tnum shrink-0 text-[11px] text-slate-500">{fmtClock(c.last_message_at)}</span>
        </div>
        <div className="truncate text-xs text-slate-600">{c.last_message || "Belum ada pesan"}</div>
        <div className="mt-0.5 text-[11px] text-slate-500">{c.device_name}{c.assigned_agent_name ? ` · ${c.assigned_agent_name}` : ""}</div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {c.handoff && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Handoff</span>}
          {c.automation_paused && !c.handoff && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">Paused</span>}
          {c.unread > 0 && <span className="rounded-full bg-[#0D7A5F] px-2 py-0.5 text-[10px] font-bold">{c.unread} baru</span>}
        </div>
      </div>
    </div>
  );
}

export function ChatList({ items, selected, onSelect, mode, setMode, filter, setFilter, q, setQ, checked, setChecked, onDelete, canDelete }) {
  const list = items || [];
  const allOn = list.length > 0 && list.every((c) => checked.includes(c.id));
  const toggle = (id) => setChecked(checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id]);
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 p-4">
        <div className="flex items-baseline gap-2">
          <h1 className="font-display text-4xl leading-none" data-testid="page-title">INBOX</h1>
          <span className="text-xs text-slate-500" data-testid="inbox-count">{list.length} chats</span>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-3 text-slate-500" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / nomor / pesan" className="h-10 rounded-xl pl-9" data-testid="inbox-search-input" />
        </div>
        <div className="flex rounded-full border border-slate-200 bg-slate-50 p-1">
          {MODES.map(([k, l]) => <button key={k} onClick={() => setMode(k)} className={seg(mode === k)} data-testid={`inbox-mode-${k}`}>{l}</button>)}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PILLS.map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={pill(filter === k)} data-testid={`inbox-filter-${k}`}>{l}</button>)}
        </div>
      </div>
      {canDelete && (
        <div className="flex items-center justify-between border-y border-slate-200 bg-slate-50 px-4 py-2.5">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <Checkbox checked={allOn} onCheckedChange={() => setChecked(allOn ? [] : list.map((c) => c.id))} data-testid="inbox-select-all" /> Pilih semua
          </label>
          <Button size="sm" disabled={!checked.length} onClick={onDelete} className="h-8 rounded-full bg-red-500 text-white hover:bg-red-600" data-testid="inbox-delete-btn">
            <Trash2 size={13} /> Hapus ({checked.length})
          </Button>
        </div>
      )}
      <div className="flex-1 space-y-1 overflow-y-auto p-2" data-testid="inbox-conversation-list">
        {!list.length && <div className="p-6 text-center text-sm text-slate-500" data-testid="inbox-empty">Tidak ada percakapan.</div>}
        {list.map((c) => (
          <ChatCard key={c.id} c={c} active={selected === c.id} checked={checked.includes(c.id)} onCheck={() => toggle(c.id)} onSelect={onSelect} canSelect={canDelete} />
        ))}
      </div>
    </div>
  );
}
