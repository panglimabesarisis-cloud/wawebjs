import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const COND_TYPES = { keyword_contains: "Pesan mengandung kata", has_tag: "Kontak punya tag", business_hours: "Jam kerja" };
const DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function CondRow({ c, set, remove, idx }) {
  const days = c.days || [1, 2, 3, 4, 5];
  return (
    <div className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 md:flex-row md:items-center" data-testid={`workflow-condition-${idx}`}>
      <Select value={c.type} onValueChange={(v) => set({ ...c, type: v })}>
        <SelectTrigger className="md:w-52" data-testid={`condition-type-${idx}`}><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(COND_TYPES).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
      </Select>
      {c.type === "business_hours" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input type="time" value={c.start || "08:00"} onChange={(e) => set({ ...c, start: e.target.value })} className="w-28" data-testid={`condition-start-${idx}`} />
          <span className="text-xs">s/d</span>
          <Input type="time" value={c.end || "17:00"} onChange={(e) => set({ ...c, end: e.target.value })} className="w-28" data-testid={`condition-end-${idx}`} />
          <div className="flex gap-1">{DAYS.map((d, i) => (
            <button type="button" key={d} onClick={() => set({ ...c, days: days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1] })}
              className={`rounded px-1.5 py-1 text-[11px] ${days.includes(i + 1) ? "bg-[#0D7A5F] text-white" : "bg-slate-100 text-slate-600"}`}>{d}</button>
          ))}</div>
          <span className="text-xs text-slate-500">WIB</span>
        </div>
      ) : (
        <Input value={c.value} onChange={(e) => set({ ...c, value: e.target.value })} placeholder={c.type === "has_tag" ? "vip" : "harga, promo"} className="md:max-w-xs" data-testid={`condition-value-${idx}`} />
      )}
      <label className="flex items-center gap-2 text-xs text-slate-600 md:ml-auto"><Switch checked={!!c.negate} onCheckedChange={(v) => set({ ...c, negate: v })} data-testid={`condition-negate-${idx}`} /> Kebalikan (TIDAK)</label>
      <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-red-700" onClick={remove} data-testid={`condition-remove-${idx}`}><Trash2 size={14} /></Button>
    </div>
  );
}

export function Conditions({ list, onChange }) {
  const set = (i, v) => onChange(list.map((x, j) => (j === i ? v : x)));
  return (
    <div className="space-y-2">
      {list.map((c, i) => <CondRow key={i} idx={i} c={c} set={(v) => set(i, v)} remove={() => onChange(list.filter((_, j) => j !== i))} />)}
      <Button type="button" size="sm" variant="outline" onClick={() => onChange([...list, { type: "keyword_contains", value: "", negate: false, timezone: "Asia/Jakarta" }])} data-testid="add-condition-btn">
        <Plus size={14} /> Tambah Kondisi
      </Button>
    </div>
  );
}
