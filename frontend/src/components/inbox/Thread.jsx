import { useEffect, useRef, useState } from "react";
import { ArrowLeft, FileText, Image as ImageIcon, Send, Hand, Bot, Trash2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useApi, errMsg, fmtClock, fmtPhone } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const SENDER = { agent: "Agen", workflow: "Workflow", ai: "AI Assistant", api: "API", contact: "Client" };

// The file needs the login token, so fetch it and show it from a local object URL.
function Media({ m }) {
  const api = useApi();
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let obj = null;
    api.get(`/inbox/conversations/${m.conversation_id}/messages/${m.id}/media`, { responseType: "blob" })
      .then((r) => { if (alive) { obj = URL.createObjectURL(r.data); setUrl(obj); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; if (obj) URL.revokeObjectURL(obj); };
  }, [api, m.conversation_id, m.id, m.media_id]);
  if (failed) return <div className="mb-1 text-xs text-red-700">File gagal dimuat</div>;
  if (!url) return <div className="mb-1 text-xs text-slate-500">Memuat file…</div>;
  if (m.type === "image") {
    return (
      <a href={url} download={m.filename || "gambar"}>
        <img src={url} alt={m.text || "Gambar dari client"} className="mb-1 max-h-64 rounded-lg" data-testid={`media-${m.id}`} />
      </a>
    );
  }
  return (
    <a href={url} download={m.filename || "file"} className="mb-1 flex items-center gap-1 text-xs underline" data-testid={`media-${m.id}`}>
      <FileText size={12} /> {m.filename || "Dokumen"}
    </a>
  );
}

function Bubble({ m }) {
  const out = m.direction === "out";
  return (
    <div className={`flex flex-col ${out ? "items-end" : "items-start"}`} data-testid={`message-${m.id}`}>
      <div className={`mb-1 text-[10px] font-bold uppercase tracking-widest ${out ? "text-[#F5A524]" : "text-slate-500"}`}>
        {SENDER[m.sender] || m.sender}{m.agent_name ? ` · ${m.agent_name}` : ""}
      </div>
      <div className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${out ? "bg-[#DCF3EA]" : "border border-slate-200 bg-slate-100"}`}>
        {m.media_id && <Media m={m} />}
        {m.type !== "text" && !m.media_id && (
          <div className="mb-1 flex items-center gap-1 text-xs text-slate-500">
            {m.type === "image" ? <ImageIcon size={12} /> : <FileText size={12} />}
            {m.media_url ? <a href={m.media_url} target="_blank" rel="noreferrer" className="underline">{m.filename || m.type}</a> : m.type}
          </div>
        )}
        <div className="whitespace-pre-wrap break-words">{m.text}</div>
      </div>
      <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
        <span className="tnum">{fmtClock(m.created_at)}</span>
        {m.status === "failed" && <span className="font-semibold text-red-700" title={m.error}>gagal terkirim</span>}
      </div>
    </div>
  );
}

export function Thread({ conv, onBack, onChanged, onDelete }) {
  const api = useApi();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // state updates too late to stop a second Enter
  const end = useRef(null);
  const count = conv?.messages?.length;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count, conv?.id]);

  const send = async () => {
    if (!text.trim() || sending.current) return;
    sending.current = true;
    setBusy(true);
    try { await api.post(`/inbox/conversations/${conv.id}/reply`, { text }); setText(""); onChanged(); }
    catch (e) { toast.error(errMsg(e)); } finally { sending.current = false; setBusy(false); }
  };
  const handoff = async (active) => {
    try { await api.post(`/inbox/conversations/${conv.id}/handoff`, { active }); onChanged(); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
        <button className="lg:hidden" onClick={onBack} data-testid="thread-back-btn"><ArrowLeft size={18} /></button>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 font-semibold">{(conv.contact_name || "?")[0]?.toUpperCase()}</div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-slate-900" data-testid="thread-contact-name">{conv.contact_name || fmtPhone(conv.phone)}</div>
          <div className="tnum text-xs text-slate-500">{fmtPhone(conv.phone)} · {conv.device?.name} ({conv.device?.status})</div>
        </div>
        {conv.handoff ? (
          <>
            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:flex" data-testid="handoff-banner"><Hand size={12} /> Anda menangani chat ini</span>
            <button onClick={() => handoff(false)} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100" data-testid="handoff-end-btn"><Bot size={14} /> Kembalikan ke AI</button>
          </>
        ) : (
          <>
            <span className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 sm:flex" data-testid="ai-handling-badge"><span className="h-1.5 w-1.5 rounded-full bg-[#F5A524] pulse-dot" /> {conv.automation_paused ? "Automation dijeda" : "AI menangani chat ini"}</span>
            <button onClick={() => handoff(true)} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100" data-testid="handoff-start-btn"><Hand size={14} /> Take over</button>
          </>
        )}
        {onDelete && <button onClick={onDelete} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" data-testid="thread-delete-btn"><Trash2 size={15} /></button>}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto bg-[#F4F6F8] p-5" data-testid="thread-messages">
        {conv.messages.map((m) => <Bubble key={m.id} m={m} />)}
        <div ref={end} />
      </div>
      <div className="border-t border-slate-200 px-4 pb-4 pt-2">
        <div className="mb-2 flex items-center gap-1.5 text-xs text-slate-500"><Sparkles size={12} className="text-[#F5A524]" /> {conv.handoff ? "Anda menangani chat ini — AI & workflow dijeda" : "AI menangani chat ini — balasan manual tetap bisa dikirim"}</div>
        <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2">
          <Textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder="Balas secara personal… (Enter kirim, Shift+Enter baris baru)"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} className="min-h-[40px] resize-none border-0 bg-transparent focus-visible:ring-0" data-testid="reply-input" />
          <Button onClick={send} disabled={busy || !text.trim()} className="rounded-full" data-testid="reply-send-btn"><Send size={15} /> Kirim</Button>
        </div>
      </div>
    </div>
  );
}
