import { useState } from "react";
import { Copy, KeyRound, Plus, RotateCw, Ban } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtAgo, fmtTime, BACKEND_URL } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { LevelBadge } from "@/components/StatusPill";
import { ReadKeys } from "@/components/ReadKeys";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const copy = (t) => { navigator.clipboard?.writeText(t); toast.success("Disalin"); };

function RevealDialog({ token, onClose }) {
  return (
    <Dialog open={!!token} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="token-reveal-dialog">
        <DialogHeader>
          <DialogTitle>Simpan token ini sekarang</DialogTitle>
          <DialogDescription>Token hanya ditampilkan sekali. Setelah dialog ditutup, token tidak bisa dilihat lagi.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-3">
          <code className="flex-1 break-all text-xs" data-testid="token-reveal-value">{token}</code>
          <Button size="sm" variant="outline" onClick={() => copy(token)} data-testid="token-copy-btn"><Copy size={14} /></Button>
        </div>
        <DialogFooter><Button onClick={onClose} data-testid="token-reveal-close-btn">Sudah saya simpan</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateToken({ devices, onCreated }) {
  const api = useApi();
  const [deviceId, setDeviceId] = useState("");
  const [name, setName] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try { const r = await api.post("/tokens", { device_id: deviceId, name }); setName(""); onCreated(r.data.token); }
    catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 p-4 md:flex-row" data-testid="create-token-form">
      <Select value={deviceId} onValueChange={setDeviceId}>
        <SelectTrigger className="md:w-56" data-testid="token-device-select"><SelectValue placeholder="Pilih device" /></SelectTrigger>
        <SelectContent>{(devices || []).map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
      </Select>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama token, mis. ERP Gudang" data-testid="token-name-input" />
      <Button type="submit" disabled={!deviceId || !name.trim()} data-testid="token-create-btn"><Plus size={14} /> Generate</Button>
    </form>
  );
}

const ENDPOINTS = [
  ["POST", "/api/v1/messages/text", '{"to":"62812xxxx","text":"Halo"}'],
  ["POST", "/api/v1/messages/image", '{"to":"62812xxxx","url":"https://…/a.jpg","caption":"…"}'],
  ["POST", "/api/v1/messages/document", '{"to":"62812xxxx","url":"https://…/a.pdf","filename":"a.pdf"}'],
  ["GET", "/api/v1/device/status", ""],
  ["GET", "/api/v1/conversations", ""],
  ["GET", "/api/v1/conversations/{id}/messages", ""],
];

function ApiDocs() {
  const curl = `curl -X POST ${BACKEND_URL}/api/v1/messages/text \\\n  -H "Authorization: Bearer wac_xxx" -H "Content-Type: application/json" \\\n  -d '{"to":"6281234567890","text":"Halo dari sistem"}'`;
  return (
    <Panel title="Referensi REST API" testId="api-docs">
      <div className="p-4 text-sm">
        <p className="text-slate-600">Kirim header <code className="rounded bg-slate-100 px-1">Authorization: Bearer &lt;token&gt;</code>. Token terikat ke satu device. Jika device tidak terhubung, API mengembalikan <code className="rounded bg-slate-100 px-1">409 device_not_connected</code>.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <tbody>
              {ENDPOINTS.map(([m, p, b]) => (
                <tr key={p} className="border-t border-slate-100"><td className="py-2 pr-3 font-semibold text-[#0D7A5F]">{m}</td><td className="py-2 pr-3 font-mono">{p}</td><td className="py-2 font-mono text-slate-500">{b}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="relative mt-3">
          <pre className="overflow-x-auto rounded-md bg-slate-900 p-3 text-xs text-emerald-100">{curl}</pre>
          <Button size="sm" variant="secondary" className="absolute right-2 top-2" onClick={() => copy(curl)} data-testid="api-curl-copy-btn"><Copy size={12} /></Button>
        </div>
      </div>
    </Panel>
  );
}

export default function Tokens() {
  const api = useApi();
  const { data: tokens, reload } = useFetch("/tokens");
  const { data: devices } = useFetch("/devices");
  const [reveal, setReveal] = useState(null);
  const act = async (t, kind) => {
    try {
      const r = await api.post(`/tokens/${t.id}/${kind}`);
      if (kind === "rotate") setReveal(r.data.token); else toast.success("Token dicabut");
      reload();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div>
      <PageHeader title="Tokens & API" subtitle="Token per device untuk integrasi sistem internal" />
      <div className="grid gap-5 xl:grid-cols-5">
        <div className="space-y-5 xl:col-span-3">
          <Panel title="Generate Token"><CreateToken devices={devices} onCreated={(t) => { setReveal(t); reload(); }} /></Panel>
          <Panel title="Daftar Token" testId="tokens-table">
            {!tokens?.length ? <Empty>Belum ada token.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-4 py-2">Token</th><th className="px-4 py-2">Device</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Terakhir dipakai</th><th className="px-4 py-2" /></tr></thead>
                  <tbody>
                    {tokens.map((t) => (
                      <tr key={t.id} className="border-t border-slate-100" data-testid={`token-row-${t.id}`}>
                        <td className="px-4 py-2.5"><div className="flex items-center gap-2 font-medium"><KeyRound size={13} className="text-slate-400" />{t.name}</div><code className="text-xs text-slate-500">{t.prefix}…</code></td>
                        <td className="px-4 py-2.5">{t.device_name}</td>
                        <td className="px-4 py-2.5"><LevelBadge value={t.status} /></td>
                        <td className="tnum px-4 py-2.5 text-xs text-slate-600" title={t.last_used_at ? fmtTime(t.last_used_at) : ""}>{fmtAgo(t.last_used_at)}{t.last_used_ip && <div className="text-slate-400">{t.last_used_ip} · {t.use_count}x</div>}</td>
                        <td className="px-4 py-2.5 text-right">
                          {t.status === "active" && (
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="outline" onClick={() => act(t, "rotate")} data-testid={`token-rotate-btn-${t.id}`}><RotateCw size={13} /> Rotate</Button>
                              <Button size="sm" variant="ghost" className="text-red-700" onClick={() => act(t, "revoke")} data-testid={`token-revoke-btn-${t.id}`}><Ban size={13} /> Revoke</Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
        <div className="xl:col-span-2"><ApiDocs /></div>
      </div>
      <div className="mt-6"><ReadKeys /></div>
      <RevealDialog token={reveal} onClose={() => setReveal(null)} />
    </div>
  );
}
