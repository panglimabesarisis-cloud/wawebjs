import { useState } from "react";
import { Plus, Send, RotateCw, Trash2, Eye, EyeOff, RefreshCcw, Pencil } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtTime } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { LevelBadge } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const EVENTS = [["message.incoming", "Pesan masuk"], ["device.status", "Status device"]];
const blank = { name: "", url: "", events: ["message.incoming", "device.status"], device_ids: [], active: true };

function WebhookForm({ initial, devices, onClose, onSaved }) {
  const api = useApi();
  const [f, setF] = useState(initial || blank);
  const toggle = (key, v) => setF({ ...f, [key]: f[key].includes(v) ? f[key].filter((x) => x !== v) : [...f[key], v] });
  const save = async (e) => {
    e.preventDefault();
    const body = { name: f.name, url: f.url, events: f.events, device_ids: f.device_ids, active: f.active };
    try { initial?.id ? await api.put(`/webhooks/${initial.id}`, body) : await api.post("/webhooks", body); onSaved(); }
    catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <form onSubmit={save} className="space-y-4" data-testid="webhook-form">
      <div><label className="text-xs text-slate-600">Nama</label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="mt-1" required data-testid="webhook-name-input" /></div>
      <div><label className="text-xs text-slate-600">URL endpoint</label><Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://sistem-anda/webhook" className="mt-1" required data-testid="webhook-url-input" /></div>
      <div>
        <div className="text-xs text-slate-600">Event</div>
        <div className="mt-2 flex gap-4">{EVENTS.map(([v, l]) => (
          <label key={v} className="flex items-center gap-2 text-sm"><Checkbox checked={f.events.includes(v)} onCheckedChange={() => toggle("events", v)} data-testid={`webhook-event-${v}`} />{l}</label>
        ))}</div>
      </div>
      <div>
        <div className="text-xs text-slate-600">Device (kosong = semua device)</div>
        <div className="mt-2 flex flex-wrap gap-3">{(devices || []).map((d) => (
          <label key={d.id} className="flex items-center gap-2 text-sm"><Checkbox checked={f.device_ids.includes(d.id)} onCheckedChange={() => toggle("device_ids", d.id)} />{d.name}</label>
        ))}</div>
      </div>
      <label className="flex items-center gap-2 text-sm"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} data-testid="webhook-active-switch" /> Aktif</label>
      <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Batal</Button><Button type="submit" disabled={!f.events.length} data-testid="webhook-save-btn">Simpan</Button></DialogFooter>
    </form>
  );
}

function SecretCell({ hook, onRotate }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex items-center gap-1">
      <code className="text-xs" data-testid={`webhook-secret-${hook.id}`}>{show ? hook.secret : "whsec_••••••••"}</code>
      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setShow(!show)} data-testid={`webhook-secret-toggle-${hook.id}`}>{show ? <EyeOff size={13} /> : <Eye size={13} />}</Button>
      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onRotate} title="Rotate secret" data-testid={`webhook-secret-rotate-${hook.id}`}><RotateCw size={13} /></Button>
    </div>
  );
}

function Deliveries() {
  const api = useApi();
  const { data, reload } = useFetch("/webhook-deliveries?limit=50", { interval: 6000 });
  const retry = async (d) => { try { await api.post(`/webhook-deliveries/${d.id}/retry`); reload(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <Panel title="Delivery Log" testId="webhook-deliveries">
      {!data?.length ? <Empty>Belum ada delivery.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-4 py-2">Waktu</th><th className="px-4 py-2">Webhook</th><th className="px-4 py-2">Event</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Percobaan</th><th className="px-4 py-2">Respon</th><th /></tr></thead>
            <tbody>{data.map((d) => (
              <tr key={d.id} className="border-t border-slate-100" data-testid={`delivery-row-${d.id}`}>
                <td className="tnum px-4 py-2 text-xs">{fmtTime(d.created_at)}</td>
                <td className="px-4 py-2">{d.webhook_name}</td>
                <td className="px-4 py-2 font-mono text-xs">{d.event}</td>
                <td className="px-4 py-2"><LevelBadge value={d.status} /></td>
                <td className="tnum px-4 py-2">{d.attempts}</td>
                <td className="max-w-[240px] truncate px-4 py-2 text-xs text-slate-500" title={d.error || ""}>{d.response_code || "-"} {d.error}</td>
                <td className="px-4 py-2 text-right">{d.status === "failed" && <Button size="sm" variant="outline" onClick={() => retry(d)} data-testid={`delivery-retry-btn-${d.id}`}><RefreshCcw size={13} /> Retry</Button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export default function Webhooks() {
  const api = useApi();
  const { data: hooks, reload } = useFetch("/webhooks");
  const { data: devices } = useFetch("/devices");
  const [editing, setEditing] = useState(null);
  const act = async (fn, ok) => { try { const r = await fn(); if (ok) toast.success(ok(r)); reload(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div>
      <PageHeader title="Webhooks" subtitle="Kirim event pesan masuk & status device ke sistem Anda (HMAC SHA-256)">
        <Button onClick={() => setEditing({})} data-testid="add-webhook-btn"><Plus size={16} /> Tambah Webhook</Button>
      </PageHeader>
      <Panel title="Konfigurasi" className="mb-5" testId="webhooks-table">
        {!hooks?.length ? <Empty>Belum ada webhook.</Empty> : (
          <div className="divide-y divide-slate-100">{hooks.map((h) => (
            <div key={h.id} className="flex flex-col gap-2 px-4 py-3 lg:flex-row lg:items-center" data-testid={`webhook-row-${h.id}`}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-medium">{h.name} <LevelBadge value={h.active ? "active" : "stopped"} /></div>
                <div className="truncate font-mono text-xs text-slate-500">{h.url}</div>
                <div className="text-xs text-slate-500">{h.events.join(", ")} · {h.device_ids.length ? `${h.device_ids.length} device` : "semua device"}</div>
              </div>
              <SecretCell hook={h} onRotate={() => act(() => api.post(`/webhooks/${h.id}/rotate-secret`), () => "Secret diganti")} />
              <div className="flex gap-1">
                <Button size="sm" variant="outline" onClick={() => act(() => api.post(`/webhooks/${h.id}/test`), (r) => `Test: ${r.data.status} ${r.data.response_code || r.data.error || ""}`)} data-testid={`webhook-test-btn-${h.id}`}><Send size={13} /> Test</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(h)} data-testid={`webhook-edit-btn-${h.id}`}><Pencil size={13} /></Button>
                <Button size="sm" variant="ghost" className="text-red-700" onClick={() => act(() => api.delete(`/webhooks/${h.id}`), () => "Webhook dihapus")} data-testid={`webhook-delete-btn-${h.id}`}><Trash2 size={13} /></Button>
              </div>
            </div>
          ))}</div>
        )}
        <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          Verifikasi: <code>X-WAC-Signature = "sha256=" + HMAC_SHA256(secret, X-WAC-Timestamp + "." + body)</code>. Gunakan <code>X-WAC-Event-Id</code> untuk deduplikasi di sisi Anda.
        </div>
      </Panel>
      <Deliveries />
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit Webhook" : "Tambah Webhook"}</DialogTitle></DialogHeader>
          {editing && <WebhookForm initial={editing.id ? editing : null} devices={devices} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
