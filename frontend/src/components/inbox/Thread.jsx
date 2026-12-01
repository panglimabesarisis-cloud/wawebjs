import { useEffect, useRef, useState } from "react";
import { ArrowLeft, FileText, Image as ImageIcon, Send, UserCheck, Bot } from "lucide-react";
import { toast } from "sonner";
import { useApi, errMsg, fmtClock, fmtPhone } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const SENDER = { agent: "Agen", workflow: "Workflow", ai: "AI", api: "API", contact: "" };

function Bubble({ m }) {
  const out = m.direction === "out";
  return (
    <div className={`flex ${out ? "justify-end" : "justify-start"}`} data-testid={`message-${m.id}`}>
      <div className={`max-w-[78%] rounded-lg px-3 py-2 text-sm ${out ? "bg-[#DCF3EA] text-slate-900" : "border border-slate-200 bg-white"}`}>
        {m.type !== "text" && (
          <div className="mb-1 flex items-center gap-1 text-xs text-slate-500">
            {m.type === "image" ? <ImageIcon size={12} /> : <FileText size={12} />}
            {m.media_url ? <a href={m.media_url} target="_blank" rel="noreferrer" className="underline">{m.filename || m.type}</a> : m.type}
          </div>
        )}
        <div className="whitespace-pre-wrap break-words">{m.text}</div>
        <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500">
          {out && SENDER[m.sender] && <span>{SENDER[m.sender]}{m.agent_name ? ` · ${m.agent_name}` : ""}</span>}
          <span className="tnum">{fmtClock(m.created_at)}</span>
          {m.status === "failed" && <span className="font-semibold text-red-700" title={m.error}>gagal</span>}
        </div>
      </div>
    </div>
  );
}

export function Thread({ conv, onBack, onChanged }) {
  const api = useApi();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const count = conv?.messages?.length;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count, conv?.id]);

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await api.post(`/inbox/conversations/${conv.id}/reply`, { text }); setText(""); onChanged(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const handoff = async (active) => {
    try { await api.post(`/inbox/conversations/${conv.id}/handoff`, { active }); onChanged(); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-3">
        <button className="lg:hidden" onClick={onBack} data-testid="thread-back-btn"><ArrowLeft size={18} /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold" data-testid="thread-contact-name">{conv.contact_name || fmtPhone(conv.phone)}</div>
          <div className="tnum text-xs text-slate-500">{fmtPhone(conv.phone)} · {conv.device?.name} ({conv.device?.status})</div>
        </div>
      </div>
      {conv.handoff ? (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900" data-testid="handoff-banner">
          <UserCheck size={15} /> Handoff aktif — automation & AI dijeda.
          <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => handoff(false)} data-testid="handoff-end-btn"><Bot size={13} /> Kembalikan ke Bot</Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
          {conv.automation_paused ? "Automation dijeda untuk percakapan ini." : "Automation aktif untuk percakapan ini."}
          <Button size="sm" className="ml-auto h-7" onClick={() => handoff(true)} data-testid="handoff-start-btn"><UserCheck size={13} /> Ambil Alih</Button>
        </div>
      )}
      <div className="flex-1 space-y-2 overflow-y-auto bg-[#F4F6F8] p-4" data-testid="thread-messages">
        {conv.messages.map((m) => <Bubble key={m.id} m={m} />)}
        <div ref={end} />
      </div>
      <div className="flex gap-2 border-t border-slate-200 bg-white p-3">
        <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tulis balasan… (Enter untuk kirim, Shift+Enter baris baru)"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} className="resize-none" data-testid="reply-input" />
        <Button onClick={send} disabled={busy || !text.trim()} className="h-auto" data-testid="reply-send-btn"><Send size={16} /></Button>
      </div>
    </div>
  );
}
