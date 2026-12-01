import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const STEP_TYPES = {
  send_text: "Kirim teks / menu teks",
  send_image: "Kirim gambar",
  send_document: "Kirim dokumen",
  set_tag: "Set tag kontak",
  delay: "Delay",
  call_webhook: "Panggil webhook",
  ai_reply: "AI reply",
  assign_agent: "Assign ke agen",
  handoff: "Handoff ke manusia",
  stop: "Stop workflow",
};

function Field({ label, children }) {
  return <div><label className="text-xs text-slate-600">{label}</label><div className="mt-1">{children}</div></div>;
}

export function Params({ step, set, agents, idx }) {
  const p = step.params || {};
  const up = (k, v) => set({ ...step, params: { ...p, [k]: v } });
  const tid = (k) => `step-${idx}-${k}`;
  switch (step.type) {
    case "send_text":
      return (
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Teks (variabel: {{name}}, {{phone}}, {{message}})"><Textarea rows={3} value={p.text || ""} onChange={(e) => up("text", e.target.value)} data-testid={tid("text")} /></Field>
          <Field label="Menu teks opsional (satu opsi per baris)"><Textarea rows={3} value={(p.options || []).join("\n")} onChange={(e) => up("options", e.target.value.split("\n"))} data-testid={tid("options")} /></Field>
        </div>
      );
    case "send_image":
    case "send_document":
      return (
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="URL file (https)"><Input value={p.url || ""} onChange={(e) => up("url", e.target.value)} data-testid={tid("url")} /></Field>
          {step.type === "send_document" && <Field label="Nama file"><Input value={p.filename || ""} onChange={(e) => up("filename", e.target.value)} data-testid={tid("filename")} /></Field>}
          <Field label="Caption"><Input value={p.caption || ""} onChange={(e) => up("caption", e.target.value)} data-testid={tid("caption")} /></Field>
        </div>
      );
    case "set_tag":
      return <Field label="Tag"><Input value={p.tag || ""} onChange={(e) => up("tag", e.target.value)} className="max-w-xs" data-testid={tid("tag")} /></Field>;
    case "delay":
      return <Field label="Detik (maks 300)"><Input type="number" min={0} max={300} value={p.seconds ?? 5} onChange={(e) => up("seconds", Number(e.target.value))} className="max-w-[140px]" data-testid={tid("seconds")} /></Field>;
    case "call_webhook":
      return (
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="URL"><Input value={p.url || ""} onChange={(e) => up("url", e.target.value)} data-testid={tid("url")} /></Field>
          <Field label="Secret HMAC (opsional)"><Input value={p.secret || ""} onChange={(e) => up("secret", e.target.value)} data-testid={tid("secret")} /></Field>
        </div>
      );
    case "assign_agent":
      return (
        <Field label="Agen">
          <Select value={p.agent_id || ""} onValueChange={(v) => up("agent_id", v)}>
            <SelectTrigger className="max-w-xs" data-testid={tid("agent")}><SelectValue placeholder="Pilih agen" /></SelectTrigger>
            <SelectContent>{(agents || []).map((a) => <SelectItem key={a.user_id} value={a.user_id}>{a.name} ({a.email})</SelectItem>)}</SelectContent>
          </Select>
        </Field>
      );
    case "handoff":
      return <Field label="Pesan ke pelanggan (opsional)"><Input value={p.text || ""} onChange={(e) => up("text", e.target.value)} placeholder="Mohon tunggu, agen kami akan membantu." data-testid={tid("text")} /></Field>;
    case "ai_reply":
      return <p className="text-xs text-slate-500">Memakai prompt, batas konteks, dan fallback dari halaman AI Settings (AI harus aktif).</p>;
    default:
      return <p className="text-xs text-slate-500">Workflow berhenti di langkah ini.</p>;
  }
}

export function StepRow({ step, idx, total, set, remove, move, agents }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3" data-testid={`workflow-step-${idx}`}>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E6F4F0] text-xs font-semibold text-[#084C3B]">{idx + 1}</span>
        <span className="text-sm font-medium">{STEP_TYPES[step.type]}</span>
        <div className="ml-auto flex gap-1">
          <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={idx === 0} onClick={() => move(-1)} data-testid={`step-up-${idx}`}><ArrowUp size={13} /></Button>
          <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={idx === total - 1} onClick={() => move(1)} data-testid={`step-down-${idx}`}><ArrowDown size={13} /></Button>
          <Button type="button" size="icon" variant="ghost" className="h-7 w-7 text-red-700" onClick={remove} data-testid={`step-remove-${idx}`}><Trash2 size={13} /></Button>
        </div>
      </div>
      <Params step={step} set={set} agents={agents} idx={idx} />
    </div>
  );
}
