import { useState } from "react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StepRow, STEP_TYPES } from "@/components/workflow/StepRow";
import { Conditions } from "@/components/workflow/Conditions";

const BLANK = {
  name: "", description: "", active: true, priority: 100, device_ids: [],
  trigger: { type: "keyword", keywords: [], match: "contains" }, conditions: [], steps: [],
};

function Section({ n, title, children }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
      <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{n}. {title}</div>
      {children}
    </div>
  );
}

export function WorkflowEditor({ initial, devices, onSaved, onCancel }) {
  const api = useApi();
  const { data: agents } = useFetch("/inbox/agents");
  const [f, setF] = useState(initial ? JSON.parse(JSON.stringify(initial)) : BLANK);
  const [kw, setKw] = useState((f.trigger.keywords || []).join(", "));
  const [newStep, setNewStep] = useState("");
  const setSteps = (steps) => setF({ ...f, steps });

  const save = async () => {
    const body = { ...f, trigger: { ...f.trigger, keywords: kw.split(",").map((s) => s.trim()).filter(Boolean) } };
    delete body.id; delete body.created_at; delete body.updated_at;
    body.steps = body.steps.map((s) => (s.type === "send_text" ? { ...s, params: { ...s.params, options: (s.params.options || []).filter((o) => o.trim()) } } : s));
    try {
      initial?.id ? await api.put(`/workflows/${initial.id}`, body) : await api.post("/workflows", body);
      toast.success("Workflow tersimpan");
      onSaved();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const move = (i, d) => { const s = [...f.steps]; [s[i], s[i + d]] = [s[i + d], s[i]]; setSteps(s); };

  return (
    <div className="space-y-4" data-testid="workflow-editor">
      <div className="grid gap-3 md:grid-cols-4">
        <div className="md:col-span-2"><label className="text-xs text-slate-600">Nama</label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="mt-1" data-testid="workflow-name-input" /></div>
        <div><label className="text-xs text-slate-600">Prioritas (kecil = dulu)</label><Input type="number" value={f.priority} onChange={(e) => setF({ ...f, priority: Number(e.target.value) })} className="mt-1" data-testid="workflow-priority-input" /></div>
        <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} data-testid="workflow-active-switch" /> Aktif</label>
      </div>
      <div>
        <div className="text-xs text-slate-600">Device (kosong = semua)</div>
        <div className="mt-2 flex flex-wrap gap-3">{(devices || []).map((d) => (
          <label key={d.id} className="flex items-center gap-2 text-sm"><Checkbox checked={f.device_ids.includes(d.id)} onCheckedChange={() => setF({ ...f, device_ids: f.device_ids.includes(d.id) ? f.device_ids.filter((x) => x !== d.id) : [...f.device_ids, d.id] })} />{d.name}</label>
        ))}</div>
      </div>
      <Section n={1} title="Trigger">
        <div className="flex flex-col gap-2 md:flex-row">
          <Select value={f.trigger.type} onValueChange={(v) => setF({ ...f, trigger: { ...f.trigger, type: v } })}>
            <SelectTrigger className="md:w-52" data-testid="trigger-type-select"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="keyword">Keyword match</SelectItem><SelectItem value="incoming_message">Setiap pesan masuk</SelectItem></SelectContent>
          </Select>
          {f.trigger.type === "keyword" && (
            <>
              <Select value={f.trigger.match} onValueChange={(v) => setF({ ...f, trigger: { ...f.trigger, match: v } })}>
                <SelectTrigger className="md:w-40" data-testid="trigger-match-select"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="contains">Mengandung</SelectItem><SelectItem value="exact">Sama persis</SelectItem><SelectItem value="starts_with">Diawali</SelectItem></SelectContent>
              </Select>
              <Input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="halo, info, menu (pisahkan koma)" data-testid="trigger-keywords-input" />
            </>
          )}
        </div>
      </Section>
      <Section n={2} title="Kondisi (semua harus terpenuhi)"><Conditions list={f.conditions} onChange={(c) => setF({ ...f, conditions: c })} /></Section>
      <Section n={3} title="Langkah aksi">
        <div className="space-y-2">
          {f.steps.map((s, i) => (
            <StepRow key={i} idx={i} total={f.steps.length} step={s} agents={agents}
              set={(v) => setSteps(f.steps.map((x, j) => (j === i ? v : x)))}
              remove={() => setSteps(f.steps.filter((_, j) => j !== i))} move={(d) => move(i, d)} />
          ))}
          <div className="flex gap-2">
            <Select value={newStep} onValueChange={(v) => { setSteps([...f.steps, { type: v, params: v === "delay" ? { seconds: 5 } : {} }]); setNewStep(""); }}>
              <SelectTrigger className="w-64" data-testid="add-step-select"><SelectValue placeholder="+ Tambah langkah" /></SelectTrigger>
              <SelectContent>{Object.entries(STEP_TYPES).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <p className="text-xs text-slate-500">Maks 25 langkah. Automation berhenti otomatis bila handoff aktif; loop dibatasi 5 run/menit per percakapan.</p>
        </div>
      </Section>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} data-testid="workflow-cancel-btn">Batal</Button>
        <Button onClick={save} disabled={!f.name.trim()} data-testid="workflow-save-btn">Simpan Workflow</Button>
      </div>
    </div>
  );
}
