import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { PageHeader, Panel } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function Row({ label, hint, children }) {
  return (
    <div className="grid gap-2 border-t border-slate-100 px-4 py-4 first:border-t-0 md:grid-cols-3">
      <div><div className="text-sm font-medium">{label}</div>{hint && <div className="text-xs text-slate-500">{hint}</div>}</div>
      <div className="md:col-span-2">{children}</div>
    </div>
  );
}

export default function AISettings() {
  const api = useApi();
  const { data } = useFetch("/ai-settings");
  const [f, setF] = useState(null);
  const [kw, setKw] = useState("");
  useEffect(() => { if (data) { setF(data); setKw((data.keywords || []).join(", ")); } }, [data]);
  if (!f) return null;
  const save = async () => {
    const { model, id, updated_at, ...body } = f;
    try { const r = await api.put("/ai-settings", { ...body, keywords: kw.split(",").map((s) => s.trim()).filter(Boolean) }); setF(r.data); toast.success("AI settings tersimpan"); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div>
      <PageHeader title="AI Settings" subtitle={`Balasan otomatis AI (model ${f.model}) bila tidak ada workflow yang cocok, atau lewat langkah "AI reply"`}>
        <Button onClick={save} data-testid="ai-save-btn"><Save size={14} /> Simpan</Button>
      </PageHeader>
      <Panel testId="ai-settings-form">
        <Row label="Aktifkan AI" hint="Saklar utama untuk semua balasan AI">
          <Switch checked={f.enabled} onCheckedChange={(v) => setF({ ...f, enabled: v })} data-testid="ai-enabled-switch" />
        </Row>
        <Row label="Mode pemicu" hint="Kapan AI membalas jika tidak ada workflow yang cocok">
          <div className="flex flex-col gap-2 md:flex-row">
            <Select value={f.mode} onValueChange={(v) => setF({ ...f, mode: v })}>
              <SelectTrigger className="md:w-60" data-testid="ai-mode-select"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="keyword">Hanya jika ada keyword</SelectItem><SelectItem value="all">Semua pesan tanpa workflow</SelectItem></SelectContent>
            </Select>
            {f.mode === "keyword" && <Input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="tanya, bantuan, cs" data-testid="ai-keywords-input" />}
          </div>
        </Row>
        <Row label="Prompt template" hint="Instruksi sistem untuk AI">
          <Textarea rows={5} value={f.prompt_template} onChange={(e) => setF({ ...f, prompt_template: e.target.value })} data-testid="ai-prompt-input" />
        </Row>
        <Row label="Batas konteks" hint="Jumlah pesan terakhir yang dikirim ke AI (1–50)">
          <Input type="number" min={1} max={50} value={f.context_limit} onChange={(e) => setF({ ...f, context_limit: Number(e.target.value) })} className="w-32" data-testid="ai-context-input" />
        </Row>
        <Row label="Batas output" hint="Maksimal karakter balasan (50–4000)">
          <Input type="number" min={50} max={4000} value={f.max_output_chars} onChange={(e) => setF({ ...f, max_output_chars: Number(e.target.value) })} className="w-32" data-testid="ai-output-input" />
        </Row>
        <Row label="Pause saat handoff" hint="AI tidak membalas jika percakapan sedang ditangani agen">
          <Switch checked={f.pause_on_handoff} onCheckedChange={(v) => setF({ ...f, pause_on_handoff: v })} data-testid="ai-pause-handoff-switch" />
        </Row>
        <Row label="Fallback" hint="Dikirim jika AI gagal/timeout. Kosongkan untuk tidak mengirim apa pun">
          <Textarea rows={2} value={f.fallback_text} onChange={(e) => setF({ ...f, fallback_text: e.target.value })} data-testid="ai-fallback-input" />
        </Row>
      </Panel>
    </div>
  );
}
