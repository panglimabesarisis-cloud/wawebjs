import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { Textarea } from "@/components/ui/textarea";
import { BLOCK, BRANCH_HINT } from "@/components/flow/blocks";
import { Params } from "@/components/workflow/StepRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function F({ label, children }) {
  return <div><label className="text-xs text-slate-500">{label}</label><div className="mt-1">{children}</div></div>;
}

function Pick({ value, onChange, items, placeholder, testId }) {
  return (
    <Select value={value || ""} onValueChange={onChange}>
      <SelectTrigger data-testid={testId}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>{items.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function TriggerFields({ p, up }) {
  return (
    <div className="space-y-3">
      <F label="Jenis trigger"><Pick value={p.type} onChange={(v) => up({ type: v })} items={[["keyword", "Keyword match"], ["incoming_message", "Setiap pesan masuk"]]} testId="block-trigger-type" /></F>
      {p.type !== "incoming_message" && (
        <>
          <F label="Cocokkan"><Pick value={p.match} onChange={(v) => up({ match: v })} items={[["contains", "Mengandung"], ["exact", "Sama persis"], ["starts_with", "Diawali"]]} testId="block-trigger-match" /></F>
          <F label="Keyword (pisahkan koma)"><Input value={p.keywords || ""} onChange={(e) => up({ keywords: e.target.value })} data-testid="block-trigger-keywords" /></F>
        </>
      )}
    </div>
  );
}

function ConditionFields({ p, up }) {
  const days = p.days || [1, 2, 3, 4, 5];
  return (
    <div className="space-y-3">
      <F label="Kondisi"><Pick value={p.type || "keyword_contains"} onChange={(v) => up({ type: v })} items={[["keyword_contains", "Pesan mengandung kata"], ["has_tag", "Kontak punya tag"], ["business_hours", "Jam kerja (WIB)"]]} testId="block-condition-type" /></F>
      {p.type === "business_hours" ? (
        <>
          <div className="flex gap-2"><Input type="time" value={p.start || "08:00"} onChange={(e) => up({ start: e.target.value })} /><Input type="time" value={p.end || "17:00"} onChange={(e) => up({ end: e.target.value })} /></div>
          <div className="flex flex-wrap gap-1">{DAYS.map((d, i) => (
            <button type="button" key={d} onClick={() => up({ days: days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1] })}
              className={`rounded px-2 py-1 text-[11px] ${days.includes(i + 1) ? "bg-[#0D7A5F]" : "bg-slate-100 text-slate-600"}`}>{d}</button>
          ))}</div>
        </>
      ) : (
        <F label={p.type === "has_tag" ? "Tag" : "Kata (pisahkan koma)"}><Input value={p.value || ""} onChange={(e) => up({ value: e.target.value })} data-testid="block-condition-value" /></F>
      )}
      <label className="flex items-center gap-2 text-xs text-slate-600"><Switch checked={!!p.negate} onCheckedChange={(v) => up({ negate: v })} /> Kebalikan (TIDAK)</label>
    </div>
  );
}

function RatecardFields({ p, up }) {
  const { data: files, error } = useFetch("/google/ratecards");
  const { data: tabs } = useFetch(p.spreadsheet_id ? `/google/ratecards/${p.spreadsheet_id}/tabs` : null, { enabled: !!p.spreadsheet_id });
  return (
    <div className="space-y-3">
      {error && <p className="text-xs text-red-700">{error}</p>}
      <F label="File ratecard (spreadsheet)">
        <Pick value={p.spreadsheet_id} onChange={(v) => up({ spreadsheet_id: v, spreadsheet_name: (files || []).find((f) => f.id === v)?.name, tab: undefined })}
          items={(files || []).map((f) => [f.id, f.name])} placeholder="Pilih file" testId="block-ratecard-file" />
      </F>
      {tabs?.tabs?.length > 0 && <F label="Tab"><Pick value={p.tab} onChange={(v) => up({ tab: v })} items={tabs.tabs.map((t) => [t.title, t.title])} placeholder="Tab pertama" testId="block-ratecard-tab" /></F>}
      <F label="Kalimat pembuka"><Input value={p.intro || ""} onChange={(e) => up({ intro: e.target.value })} data-testid="block-ratecard-intro" /></F>
    </div>
  );
}

function CalendarPick({ p, up }) {
  const { data } = useFetch("/google/calendar/calendars");
  return <F label="Kalender"><Pick value={p.calendar_id || "primary"} onChange={(v) => up({ calendar_id: v, calendar_name: (data || []).find((c) => c.id === v)?.summary })}
    items={[["primary", "Kalender utama"], ...(data || []).filter((c) => !c.primary).map((c) => [c.id, c.summary])]} testId="block-calendar-select" /></F>;
}

function KnowledgeFields({ p, up }) {
  const api = useApi();
  const { data } = useFetch("/ai-agents");
  const [busy, setBusy] = useState(false);
  const upload = async (file) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast.error("File maksimal 10 MB");
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", file);
      const r = await api.post("/knowledge/extract", fd);
      up({ text: `${p.text ? `${p.text}\n\n` : ""}${r.data.text}`, files: [...(p.files || []), r.data.filename] });
      toast.success(`Teks dari ${r.data.filename} ditambahkan`);
    } catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      <F label="AI agent"><Pick value={p.agent_id || "default"} onChange={(v) => up({ agent_id: v === "default" ? null : v })} items={[["default", "Agent default"], ...(data?.agents || []).filter((a) => a.active).map((a) => [a.id, a.name])]} testId="block-knowledge-agent" /></F>
      <F label="Mode jawaban"><Pick value={p.mode || "only"} onChange={(v) => up({ mode: v })} items={[["only", "Hanya dari knowledge"], ["general", "Knowledge + pengetahuan umum"]]} testId="block-knowledge-mode" /></F>
      {(p.mode || "only") === "only" && <F label="Jika tidak tahu"><Pick value={p.unknown_action || "fallback"} onChange={(v) => up({ unknown_action: v })} items={[["fallback", "Kirim teks fallback"], ["handoff", "Serahkan ke agen"]]} testId="block-knowledge-unknown" /></F>}
      <F label="Upload PDF / DOCX (maks 10 MB, hanya teks disimpan)"><Input type="file" accept=".pdf,.docx" disabled={busy} onChange={(e) => { upload(e.target.files[0]); e.target.value = ""; }} data-testid="block-knowledge-file" /></F>
      {p.files?.length > 0 && <p className="text-[11px] text-slate-500">Sumber: {p.files.join(", ")}</p>}
      <F label="Knowledge (bisa diedit)"><Textarea rows={10} value={p.text || ""} onChange={(e) => up({ text: e.target.value })} data-testid="block-knowledge-text" /></F>
      <p className="text-[11px] text-slate-500">Berlaku untuk blok AI reply sesudahnya di cabang yang sama.</p>
    </div>
  );
}

export function BlockEditor({ node, update, remove, agents }) {
  if (!node) return <p className="p-4 text-sm text-slate-500" data-testid="block-editor-empty">Klik blok di kanvas untuk mengedit.</p>;
  const { type, params = {}, label } = node.data;
  const up = (patch) => update({ params: { ...params, ...patch } });
  const b = BLOCK[type];
  const hint = BRANCH_HINT[type];
  return (
    <div className="space-y-4 p-4" data-testid="block-editor">
      <div>
        <div className="text-xs text-slate-500">{b?.label}</div>
        <div className="mt-1 flex items-center gap-2 font-semibold text-slate-900">
          <span className="flex h-6 w-6 items-center justify-center rounded text-xs font-bold text-[#0A0F1C]" style={{ background: b?.color }}>{b?.letter}</span>{label}
        </div>
      </div>
      <F label="Judul kartu"><Input value={label || ""} onChange={(e) => update({ label: e.target.value })} data-testid="block-title-input" /></F>
      {type === "trigger" && <TriggerFields p={params} up={up} />}
      {type === "condition" && <ConditionFields p={params} up={up} />}
      {type === "send_ratecard" && <RatecardFields p={params} up={up} />}
      {type === "ai_knowledge" && <KnowledgeFields p={params} up={up} />}
      {["check_calendar", "create_event"].includes(type) && <CalendarPick p={params} up={up} />}
      {type === "check_calendar" && <p className="text-xs text-slate-500">Membaca tanggal dari pesan pelanggan (mis. 25/12/2026 atau 25 Desember), lalu cek Google Calendar. Cabang Ya = kosong.</p>}
      {type === "create_event" && <F label="Judul acara (variabel {{name}}, {{phone}})"><Input value={params.title || ""} onChange={(e) => up({ title: e.target.value })} placeholder="Booking {{name}}" data-testid="block-event-title" /></F>}
      {!["trigger", "condition", "send_ratecard", "check_calendar", "create_event", "ai_knowledge"].includes(type) && (
        <Params step={{ type, params }} set={(s) => update({ params: s.params })} agents={agents} idx={0} />
      )}
      {hint && <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-500">Sambungkan titik hijau ({hint.yes}) dan merah ({hint.no}) ke blok berikutnya.</p>}
      {type !== "trigger" && <Button variant="outline" className="w-full rounded-full" onClick={remove} data-testid="block-delete-btn"><Trash2 size={14} /> Hapus blok</Button>}
    </div>
  );
}
