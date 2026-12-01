import { useState } from "react";
import { Bot, FlaskConical, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const PROVIDERS = [["openai", "OpenAI"], ["anthropic", "Claude"], ["gemini", "Gemini"], ["deepseek", "DeepSeek"], ["custom", "OpenAI-compatible"]];
const BLANK = { name: "", key_source: "emergent", provider: "openai", model: "gpt-6-luna", base_url: "", api_key: "", prompt: "", context_limit: 10, max_output_chars: 500, fallback_text: "", price_in: 0, price_out: 0, active: true, is_default: false };

function F({ label, children }) {
  return <div><label className="text-xs text-slate-500">{label}</label><div className="mt-1">{children}</div></div>;
}

function Pick({ value, onChange, items, testId }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger data-testid={testId}><SelectValue /></SelectTrigger>
      <SelectContent>{items.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function AgentForm({ init, models, onClose, onSaved }) {
  const api = useApi();
  const [f, setF] = useState({ ...BLANK, ...init, api_key: "" });
  const up = (p) => setF({ ...f, ...p });
  const own = f.key_source === "own";
  const providers = own ? PROVIDERS : PROVIDERS.filter(([p]) => models[p]);
  const save = async () => {
    const body = { ...f, api_key: f.api_key || null, context_limit: +f.context_limit, max_output_chars: +f.max_output_chars, price_in: +f.price_in, price_out: +f.price_out };
    try { init.id ? await api.put(`/ai-agents/${init.id}`, body) : await api.post("/ai-agents", body); toast.success("Agent tersimpan"); onSaved(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-3 overflow-y-auto p-1 pb-6" data-testid="agent-form">
      <F label="Nama"><Input value={f.name} onChange={(e) => up({ name: e.target.value })} data-testid="agent-name-input" /></F>
      <F label="Sumber kunci"><Pick value={f.key_source} onChange={(v) => up({ key_source: v, provider: "openai", model: v === "emergent" ? "gpt-6-luna" : f.model })} items={[["emergent", "Emergent Universal Key"], ["own", "Kunci provider sendiri"]]} testId="agent-keysource-select" /></F>
      <F label="Provider"><Pick value={f.provider} onChange={(v) => up({ provider: v, model: own ? f.model : models[v][0] })} items={providers} testId="agent-provider-select" /></F>
      <F label="Model">{own ? <Input value={f.model} onChange={(e) => up({ model: e.target.value })} placeholder="mis. gpt-4o-mini" data-testid="agent-model-input" />
        : <Pick value={f.model} onChange={(v) => up({ model: v })} items={(models[f.provider] || []).map((m) => [m, m])} testId="agent-model-select" />}</F>
      {own && f.provider === "custom" && <F label="Base URL (OpenAI-compatible)"><Input value={f.base_url} onChange={(e) => up({ base_url: e.target.value })} placeholder="https://host/v1" data-testid="agent-baseurl-input" /></F>}
      {own && <F label={init.key_last4 ? `API key (tersimpan ••••${init.key_last4}, isi untuk ganti)` : "API key"}><Input type="password" autoComplete="off" value={f.api_key} onChange={(e) => up({ api_key: e.target.value })} data-testid="agent-apikey-input" /></F>}
      <F label="System prompt"><Textarea rows={5} value={f.prompt} onChange={(e) => up({ prompt: e.target.value })} data-testid="agent-prompt-input" /></F>
      <div className="grid grid-cols-2 gap-2">
        <F label="Riwayat konteks (pesan)"><Input type="number" value={f.context_limit} onChange={(e) => up({ context_limit: e.target.value })} data-testid="agent-context-input" /></F>
        <F label="Maks karakter jawaban"><Input type="number" value={f.max_output_chars} onChange={(e) => up({ max_output_chars: e.target.value })} data-testid="agent-maxchars-input" /></F>
        <F label="Harga input (USD / 1 jt token)"><Input type="number" step="0.01" value={f.price_in} onChange={(e) => up({ price_in: e.target.value })} data-testid="agent-pricein-input" /></F>
        <F label="Harga output (USD / 1 jt token)"><Input type="number" step="0.01" value={f.price_out} onChange={(e) => up({ price_out: e.target.value })} data-testid="agent-priceout-input" /></F>
      </div>
      <F label="Teks fallback"><Input value={f.fallback_text} onChange={(e) => up({ fallback_text: e.target.value })} data-testid="agent-fallback-input" /></F>
      <div className="flex gap-6 text-sm">
        <label className="flex items-center gap-2"><Switch checked={f.active} onCheckedChange={(v) => up({ active: v })} data-testid="agent-active-switch" /> Aktif</label>
        <label className="flex items-center gap-2"><Switch checked={f.is_default} onCheckedChange={(v) => up({ is_default: v })} data-testid="agent-default-switch" /> Default</label>
      </div>
      <div className="flex gap-2 pt-2"><Button variant="outline" className="rounded-full" onClick={onClose} data-testid="agent-cancel-btn">Batal</Button>
        <Button className="rounded-full" disabled={!f.name.trim() || !f.model.trim()} onClick={save} data-testid="agent-save-btn">Simpan</Button></div>
    </div>
  );
}

function TestBox({ agent }) {
  const api = useApi();
  const [msg, setMsg] = useState("Halo, bisa bantu saya?");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { setRes((await api.post(`/ai-agents/${agent.id}/test`, { message: msg })).data); } catch (e) { setRes({ error: errMsg(e) }); }
    setBusy(false);
  };
  return (
    <div className="space-y-3" data-testid="agent-test-box">
      <Textarea rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} data-testid="agent-test-input" />
      <Button className="rounded-full" onClick={run} disabled={busy} data-testid="agent-test-run-btn"><FlaskConical size={14} /> {busy ? "Menguji…" : "Uji agent"}</Button>
      {res && (res.error ? <p className="text-sm text-red-600" data-testid="agent-test-error">{res.error}</p> : (
        <div className="rounded-xl bg-slate-50 p-3 text-sm" data-testid="agent-test-result">
          <p className="whitespace-pre-wrap">{res.reply}</p>
          <p className="tnum mt-2 text-xs text-slate-500">Input {res.input_tokens} · Output {res.output_tokens} token · ≈ ${res.cost_usd}</p>
        </div>
      ))}
    </div>
  );
}

export default function AIAgents() {
  const api = useApi();
  const { data, reload } = useFetch("/ai-agents");
  const [panel, setPanel] = useState(null);
  const del = async (a) => {
    if (!window.confirm(`Hapus agent ${a.name}?`)) return;
    try { await api.delete(`/ai-agents/${a.id}`); reload(); } catch (e) { toast.error(errMsg(e)); }
  };
  const agents = data?.agents || [];
  return (
    <div>
      <PageHeader title="AI Agents" subtitle="Kelola beberapa AI agent. Agent default menjawab otomatis saat tidak ada workflow yang cocok.">
        <Button className="rounded-full" onClick={() => setPanel({ mode: "edit", agent: {} })} data-testid="agent-add-btn"><Plus size={14} /> Agent baru</Button>
      </PageHeader>
      <Panel testId="agents-table">
        {!agents.length ? <Empty testId="agents-empty"><Bot size={16} className="mx-auto mb-1" />Belum ada agent.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase text-slate-500"><tr><th className="px-4 py-2">Nama</th><th className="px-4 py-2">Provider / Model</th><th className="px-4 py-2">Kunci</th><th className="px-4 py-2">Harga /1jt</th><th className="px-4 py-2">Status</th><th /></tr></thead>
            <tbody className="divide-y divide-slate-100">{agents.map((a) => (
              <tr key={a.id} data-testid={`agent-row-${a.id}`}>
                <td className="px-4 py-2.5 font-medium">{a.is_default && <Star size={12} className="mr-1 inline text-amber-400" />}{a.name}</td>
                <td className="px-4 py-2.5"><span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-xs text-blue-300">{a.provider}</span> <span className="text-xs">{a.model}</span></td>
                <td className="px-4 py-2.5 text-xs">{a.key_source === "emergent" ? <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">Emergent</span> : `Sendiri ••••${a.key_last4 || "----"}`}</td>
                <td className="tnum px-4 py-2.5 text-xs">${a.price_in} / ${a.price_out}</td>
                <td className="px-4 py-2.5 text-xs">{a.active ? "Aktif" : "Nonaktif"}</td>
                <td className="whitespace-nowrap px-4 py-2.5 text-right">
                  <Button size="sm" variant="outline" onClick={() => setPanel({ mode: "test", agent: a })} data-testid={`agent-test-btn-${a.id}`}><FlaskConical size={13} /></Button>
                  <Button size="sm" variant="outline" className="ml-1" onClick={() => setPanel({ mode: "edit", agent: a })} data-testid={`agent-edit-btn-${a.id}`}><Pencil size={13} /></Button>
                  <Button size="sm" variant="ghost" className="ml-1 text-red-700" onClick={() => del(a)} data-testid={`agent-delete-btn-${a.id}`}><Trash2 size={13} /></Button>
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      <Sheet open={!!panel} onOpenChange={(o) => !o && setPanel(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md" data-testid="agent-sheet">
          <SheetHeader><SheetTitle>{panel?.mode === "test" ? `Uji ${panel.agent.name}` : panel?.agent?.id ? "Edit agent" : "Agent baru"}</SheetTitle></SheetHeader>
          <div className="mt-4">{panel?.mode === "test" ? <TestBox agent={panel.agent} /> : panel && <AgentForm init={panel.agent} models={data?.emergent_models || {}} onClose={() => setPanel(null)} onSaved={() => { setPanel(null); reload(); }} />}</div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
