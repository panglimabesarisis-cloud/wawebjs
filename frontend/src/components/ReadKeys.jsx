import { useState } from "react";
import { Ban, Copy, Database, Plus, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtAgo, BACKEND_URL } from "@/lib/api";
import { Panel, Empty } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const RES = ["devices", "contacts", "conversations", "messages", "workflows", "workflow-runs", "webhooks", "webhook-deliveries", "logs", "ai-agents", "ai-settings", "ai-usage", "users", "ratecards", "calendar-events"];

function Docs() {
  const curl = `curl "${BACKEND_URL}/api/v1/data/messages?page=1&per_page=200&date_from=2026-01-01" \\\n  -H "Authorization: Bearer wacr_xxx"`;
  return (
    <div className="space-y-2 p-4 text-xs text-slate-500" data-testid="read-api-docs">
      <p>GET <code>/api/v1/data/&#123;resource&#125;</code> · parameter: <code>page</code>, <code>per_page</code> (maks 200), <code>date_from</code>, <code>date_to</code>. Hanya baca, semua device. Kunci, token, secret webhook dan sesi tidak pernah dikirim.</p>
      <p>Resource: {RES.map((r) => <code key={r} className="mr-1 rounded bg-slate-100 px-1">{r}</code>)}</p>
      <pre className="overflow-x-auto rounded-lg bg-[#060A14] p-3 text-[11px] text-amber-200">{curl}</pre>
    </div>
  );
}

export function ReadKeys() {
  const api = useApi();
  const { data, reload } = useFetch("/read-keys");
  const [name, setName] = useState("");
  const [shown, setShown] = useState(null);
  const run = async (fn) => { try { const r = await fn(); if (r?.data?.token) setShown(r.data.token); reload(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <Panel title="API Baca Data (pihak ketiga)" testId="read-keys-panel">
      <div className="flex gap-2 p-4">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama kunci, mis. Dashboard BI" data-testid="read-key-name-input" />
        <Button className="rounded-full" disabled={!name.trim()} onClick={() => run(async () => { const r = await api.post("/read-keys", { name }); setName(""); return r; })} data-testid="read-key-create-btn"><Plus size={14} /> Buat</Button>
      </div>
      {shown && (
        <div className="mx-4 mb-3 rounded-xl border border-amber-400/40 bg-amber-50 p-3 text-xs" data-testid="read-key-reveal">
          <div className="mb-1 font-semibold text-amber-800">Salin sekarang — kunci hanya ditampilkan sekali.</div>
          <div className="flex items-center gap-2"><code className="break-all">{shown}</code>
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(shown); toast.success("Disalin"); }} data-testid="read-key-copy-btn"><Copy size={13} /></Button>
            <Button size="sm" variant="ghost" onClick={() => setShown(null)} data-testid="read-key-hide-btn">Tutup</Button></div>
        </div>
      )}
      {!data?.length ? <Empty testId="read-keys-empty"><Database size={16} className="mx-auto mb-1" />Belum ada kunci baca data.</Empty> : (
        <div className="divide-y divide-slate-100">
          {data.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm" data-testid={`read-key-${k.id}`}>
              <div className="min-w-0 flex-1"><div className="font-medium">{k.name} <code className="text-xs text-slate-500">{k.prefix}…</code></div>
                <div className="text-xs text-slate-500">{k.status === "active" ? "Aktif" : "Dicabut"} · dipakai {fmtAgo(k.last_used_at)}{k.last_used_path && ` · ${k.last_used_path}`} · {k.use_count || 0}x</div></div>
              {k.status === "active" && <>
                <Button size="sm" variant="outline" onClick={() => run(() => api.post(`/read-keys/${k.id}/rotate`))} data-testid={`read-key-rotate-${k.id}`}><RotateCw size={13} /> Rotate</Button>
                <Button size="sm" variant="ghost" className="text-red-700" onClick={() => window.confirm("Cabut kunci ini?") && run(() => api.post(`/read-keys/${k.id}/revoke`))} data-testid={`read-key-revoke-${k.id}`}><Ban size={13} /> Revoke</Button>
              </>}
            </div>
          ))}
        </div>
      )}
      <Docs />
    </Panel>
  );
}
