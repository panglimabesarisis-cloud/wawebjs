import { Plus, Trash2 } from "lucide-react";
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
      <F label="Jenis trigger"><Pick value={p.type} onChange={(v) => up({ type: v })} items={[["keyword", "Keyword match"], ["incoming_message", "Setiap pesan masuk"], ["form", "Incoming Form (via API)"]]} testId="block-trigger-type" /></F>
      {p.type === "form" && <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-500" data-testid="block-trigger-form-hint">Simpan flow, lalu kirim POST /api/v1/forms/&#123;id flow&#125; dengan token device: &#123;"to": "0812...", "name": "Budi", "fields": &#123;"event": "Wedding"&#125;&#125;. Isian bisa dipakai sebagai &#123;&#123;event&#125;&#125;.</p>}
      {!["incoming_message", "form"].includes(p.type) && (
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

function ListEdit({ items, onChange, placeholder, testId }) {
  const list = items?.length ? items : [""];
  return (
    <div className="space-y-1.5" data-testid={testId}>
      {list.map((o, i) => (
        <div key={i} className="flex gap-1">
          <Input value={o} onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))} placeholder={placeholder} data-testid={`${testId}-${i}`} />
          <Button size="icon" variant="ghost" onClick={() => onChange(list.filter((_, j) => j !== i))} data-testid={`${testId}-remove-${i}`}><Trash2 size={13} /></Button>
        </div>
      ))}
      <Button size="sm" variant="outline" className="rounded-full" onClick={() => onChange([...list, ""])} data-testid={`${testId}-add`}><Plus size={13} /> Tambah</Button>
    </div>
  );
}

const VarHint = () => <p className="text-[11px] text-slate-500">Variabel: &#123;&#123;name&#125;&#125;, &#123;&#123;phone&#125;&#125;, atau nama simpan jawaban, mis. &#123;&#123;event&#125;&#125;.</p>;

function TextVar({ p, up, label = "Pesan bot", saveAs, def }) {
  return (
    <>
      <F label={label}><Textarea rows={4} value={p.text || ""} onChange={(e) => up({ text: e.target.value })} data-testid="block-text-input" /></F>
      {saveAs && <F label="Simpan jawaban sebagai"><Input value={p.var || ""} onChange={(e) => up({ var: e.target.value.replace(/[^\w]/g, "") })} placeholder={def} data-testid="block-var-input" /></F>}
      <VarHint />
    </>
  );
}

function InteractiveFields({ type, p, up }) {
  if (type === "greeting") return <><TextVar p={p} up={up} label="Teks sapaan" /><label className="flex items-center gap-2 text-xs text-slate-600"><Switch checked={p.once !== false} onCheckedChange={(v) => up({ once: v })} data-testid="block-greeting-once" /> Hanya sekali per kontak</label></>;
  if (type === "ask_question") return <TextVar p={p} up={up} label="Pertanyaan" saveAs def="answer" />;
  if (type === "date_picker") return <><TextVar p={p} up={up} label="Pertanyaan tanggal" saveAs def="date" /><F label="Pesan jika tanggal tak terbaca"><Input value={p.retry_text || ""} onChange={(e) => up({ retry_text: e.target.value })} data-testid="block-date-retry" /></F></>;
  if (type === "buttons" || type === "offer_package") return (
    <>
      <TextVar p={p} up={up} label={type === "buttons" ? "Pertanyaan" : "Kalimat pembuka paket"} saveAs def={type === "buttons" ? "choice" : "package"} />
      <F label={type === "buttons" ? "Pilihan (tiap pilihan punya cabang sendiri)" : "Paket, mis. Paket Gold - Rp 15.000.000"}><ListEdit items={p.options} onChange={(options) => up({ options })} placeholder="Pilihan" testId="block-options" /></F>
    </>
  );
  if (type === "form") return (
    <>
      <F label="Kalimat pembuka"><Textarea rows={2} value={p.text || ""} onChange={(e) => up({ text: e.target.value })} data-testid="block-text-input" /></F>
      <F label="Pertanyaan (ditanyakan satu per satu)"><ListEdit items={(p.fields || []).map((f) => f.label)} onChange={(ls) => up({ fields: ls.map((l) => ({ label: l, var: l.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) })) })} placeholder="mis. Nama acara?" testId="block-form-fields" /></F>
      {(p.fields || []).length > 0 && <p className="text-[11px] text-slate-500">Disimpan sebagai: {p.fields.map((f) => `{{${f.var}}}`).join(", ")}</p>}
    </>
  );
  if (type === "send_wa_client") return <TextVar p={p} up={up} />;
  if (type === "send_wa_artist" || type === "send_wa_assistant") return (
    <>
      <F label="Nomor WhatsApp tujuan"><Input value={p.phone || ""} onChange={(e) => up({ phone: e.target.value })} placeholder="0812xxxx" data-testid="block-phone-input" /></F>
      <TextVar p={p} up={up} />
    </>
  );
  return null;
}

function NegotiateFields({ p, up }) {
  const { data } = useFetch("/ai-agents");
  return (
    <div className="space-y-3">
      <F label="AI agent"><Pick value={p.agent_id || "default"} onChange={(v) => up({ agent_id: v === "default" ? null : v })} items={[["default", "Agent default"], ...(data?.agents || []).filter((a) => a.active).map((a) => [a.id, a.name])]} testId="block-negotiate-agent" /></F>
      <F label="Penawaran"><Textarea rows={3} value={p.offer || ""} onChange={(e) => up({ offer: e.target.value })} placeholder="mis. {{package}} untuk {{date}}" data-testid="block-negotiate-offer" /></F>
      <div className="grid grid-cols-2 gap-2">
        <F label="Harga normal"><Input value={p.price || ""} onChange={(e) => up({ price: e.target.value })} data-testid="block-negotiate-price" /></F>
        <F label="Harga terendah"><Input value={p.min_price || ""} onChange={(e) => up({ min_price: e.target.value })} data-testid="block-negotiate-min" /></F>
      </div>
      <F label="Maks putaran"><Input type="number" value={p.rounds || 3} onChange={(e) => up({ rounds: Number(e.target.value) })} data-testid="block-negotiate-rounds" /></F>
      <F label="Kata deal (koma)"><Input value={p.deal_keywords || "deal, setuju, sepakat"} onChange={(e) => up({ deal_keywords: e.target.value })} data-testid="block-negotiate-deal" /></F>
      <F label="Kata batal (koma)"><Input value={p.cancel_keywords || "batal, tidak jadi, gak jadi"} onChange={(e) => up({ cancel_keywords: e.target.value })} data-testid="block-negotiate-cancel" /></F>
    </div>
  );
}

const CUSTOM = ["trigger", "condition", "send_ratecard", "check_calendar", "create_event", "ai_knowledge", "greeting", "ask_question", "date_picker",
  "buttons", "offer_package", "form", "send_wa_client", "send_wa_artist", "send_wa_assistant", "negotiate"];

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
      {type === "negotiate" && <NegotiateFields p={params} up={up} />}
      <InteractiveFields type={type} p={params} up={up} />
      {type === "buttons" && <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-500">Tarik titik biru di kanan tiap pilihan ke blok berikutnya.</p>}
      {["check_calendar", "create_event"].includes(type) && <CalendarPick p={params} up={up} />}
      {type === "check_calendar" && <p className="text-xs text-slate-500">Membaca tanggal dari pesan pelanggan (mis. 25/12/2026 atau 25 Desember), lalu cek Google Calendar. Cabang Ya = kosong.</p>}
      {type === "create_event" && <F label="Judul acara (variabel {{name}}, {{phone}})"><Input value={params.title || ""} onChange={(e) => up({ title: e.target.value })} placeholder="Booking {{name}}" data-testid="block-event-title" /></F>}
      {!CUSTOM.includes(type) && (
        <Params step={{ type, params }} set={(s) => update({ params: s.params })} agents={agents} idx={0} />
      )}
      {hint && <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-500">Sambungkan titik hijau ({hint.yes}) dan merah ({hint.no}) ke blok berikutnya.</p>}
      {type !== "trigger" && <Button variant="outline" className="w-full rounded-full" onClick={remove} data-testid="block-delete-btn"><Trash2 size={14} /> Hapus blok</Button>}
    </div>
  );
}
