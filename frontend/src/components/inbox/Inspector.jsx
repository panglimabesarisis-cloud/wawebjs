import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtPhone, fmtTime } from "@/lib/api";
import { useMember, isAdmin } from "@/components/MemberProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function Tags({ conv, onChanged }) {
  const api = useApi();
  const [tags, setTags] = useState(conv.contact?.tags || []);
  const [val, setVal] = useState("");
  useEffect(() => { setTags(conv.contact?.tags || []); }, [conv.contact?.tags]);
  const save = async (next) => {
    try { const r = await api.put(`/inbox/conversations/${conv.id}/tags`, { tags: next }); setTags(r.data.tags); onChanged(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div>
      <div className="flex flex-wrap gap-1" data-testid="contact-tags">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{t}
            <button onClick={() => save(tags.filter((x) => x !== t))} data-testid={`tag-remove-${t}`}><X size={11} /></button></span>
        ))}
      </div>
      <form className="mt-2 flex gap-1" onSubmit={(e) => { e.preventDefault(); if (val.trim()) { save([...tags, val.trim()]); setVal(""); } }}>
        <Input value={val} onChange={(e) => setVal(e.target.value)} placeholder="tambah tag" className="h-8 text-xs" data-testid="tag-input" />
        <Button size="sm" variant="outline" className="h-8" type="submit" data-testid="tag-add-btn">+</Button>
      </form>
    </div>
  );
}

export function Inspector({ conv, onChanged }) {
  const api = useApi();
  const member = useMember();
  const admin = isAdmin(member);
  const { data: agents } = useFetch("/inbox/agents");
  const call = async (path, body) => { try { await api.post(`/inbox/conversations/${conv.id}/${path}`, body); onChanged(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-5 p-4 text-sm" data-testid="conversation-inspector">
      <div>
        <div className="text-xs text-slate-500">Kontak</div>
        <div className="font-semibold">{conv.contact?.name}</div>
        <div className="tnum text-slate-600">{fmtPhone(conv.phone)}</div>
        <div className="mt-1 font-mono text-[10px] text-slate-400">{conv.chat_jid}</div>
      </div>
      <div><div className="mb-1 text-xs text-slate-500">Tag</div><Tags conv={conv} onChanged={onChanged} /></div>
      <div>
        <div className="mb-1 text-xs text-slate-500">Ditangani oleh</div>
        {admin ? (
          <Select value={conv.assigned_agent_id || "none"} onValueChange={(v) => call("assign", { agent_id: v === "none" ? null : v })}>
            <SelectTrigger data-testid="assign-agent-select"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Belum di-assign</SelectItem>
              {(agents || []).map((a) => <SelectItem key={a.user_id} value={a.user_id}>{a.name}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : conv.assigned_agent_id === member.user_id ? (
          <div className="font-medium" data-testid="assigned-agent-name">Anda</div>
        ) : (
          <Button size="sm" onClick={() => call("assign", { agent_id: member.user_id })} data-testid="claim-conversation-btn">Ambil percakapan ini</Button>
        )}
      </div>
      <div className="flex items-center justify-between rounded-md border border-slate-200 p-3">
        <div><div className="font-medium">Jeda automation</div><div className="text-xs text-slate-500">Workflow & AI tidak membalas</div></div>
        <Switch checked={!!conv.automation_paused} disabled={conv.handoff} onCheckedChange={(v) => call("automation", { paused: v })} data-testid="automation-pause-switch" />
      </div>
      <div className="text-xs text-slate-500">Dibuat {fmtTime(conv.created_at)}{conv.handoff_at && <> · Handoff {fmtTime(conv.handoff_at)}</>}</div>
    </div>
  );
}
