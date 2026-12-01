import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtTime } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const TASKS = { ai_reply_auto: "Balasan otomatis", ai_reply_workflow: "AI reply workflow", test_agent: "Uji agent" };
const usd = (v) => `$${(v || 0).toFixed(4)}`;
const num = (v) => (v || 0).toLocaleString("id-ID");

function Card({ label, s, testId }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-[#0C1322] p-4" data-testid={testId}>
      <div className="text-[11px] uppercase tracking-widest text-slate-500">{label}</div>
      <div className="tnum mt-1 text-2xl font-semibold text-amber-300">{usd(s?.cost)}</div>
      <div className="tnum text-xs text-slate-500">{num(s?.calls)} panggilan · {num(s?.tin)} in · {num(s?.tout)} out</div>
    </div>
  );
}

function Breakdown({ title, rows, testId }) {
  return (
    <Panel title={title} testId={testId}>
      {!rows?.length ? <Empty>Belum ada data.</Empty> : rows.map((r) => (
        <div key={r.key || "-"} className="flex justify-between px-4 py-2 text-sm"><span>{TASKS[r.key] || r.key || "-"}</span><span className="tnum text-xs text-slate-500">{r.calls}x · {num(r.tokens)} tok · {usd(r.cost)}</span></div>
      ))}
    </Panel>
  );
}

export default function Usage() {
  const api = useApi();
  const [flt, setFlt] = useState({ start: "", end: "", task: "", agent_id: "", device_id: "" });
  const qs = new URLSearchParams(Object.entries(flt).filter(([, v]) => v)).toString();
  const { data } = useFetch(`/ai-usage?${qs}`);
  const { data: agents } = useFetch("/ai-agents");
  const csv = async () => {
    try {
      const r = await api.get(`/ai-usage.csv?${qs}`, { responseType: "blob" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(r.data); a.download = "ai-usage.csv"; a.click();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const sel = "h-9 rounded-md border border-slate-200 bg-transparent px-2 text-sm";
  return (
    <div>
      <PageHeader title="Usage Token" subtitle="Pemakaian token AI aktual dan estimasi biaya (USD) dari harga yang Anda atur per agent.">
        <Button variant="outline" className="rounded-full" onClick={csv} data-testid="usage-csv-btn"><Download size={14} /> CSV</Button>
      </PageHeader>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card label="Hari ini" s={data?.summary?.today} testId="usage-today" />
        <Card label="7 hari" s={data?.summary?.d7} testId="usage-7d" />
        <Card label="30 hari" s={data?.summary?.d30} testId="usage-30d" />
      </div>
      <div className="mb-4 flex flex-wrap gap-2" data-testid="usage-filters">
        <Input type="date" className="w-40" value={flt.start} onChange={(e) => setFlt({ ...flt, start: e.target.value })} data-testid="usage-start" />
        <Input type="date" className="w-40" value={flt.end} onChange={(e) => setFlt({ ...flt, end: e.target.value })} data-testid="usage-end" />
        <select className={sel} value={flt.task} onChange={(e) => setFlt({ ...flt, task: e.target.value })} data-testid="usage-task"><option value="">Semua tugas</option>{Object.entries(TASKS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className={sel} value={flt.agent_id} onChange={(e) => setFlt({ ...flt, agent_id: e.target.value })} data-testid="usage-agent"><option value="">Semua agent</option>{(agents?.agents || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <Input className="w-48" placeholder="Device ID" value={flt.device_id} onChange={(e) => setFlt({ ...flt, device_id: e.target.value })} data-testid="usage-device" />
      </div>
      <div className="mb-4 grid gap-3 lg:grid-cols-3">
        <Breakdown title="Per tugas" rows={data?.breakdown?.task} testId="usage-by-task" />
        <Breakdown title="Per agent" rows={data?.breakdown?.agent_name} testId="usage-by-agent" />
        <Breakdown title="Per model" rows={data?.breakdown?.model} testId="usage-by-model" />
      </div>
      <Panel title="Detail" testId="usage-rows">
        {!data?.rows?.length ? <Empty testId="usage-empty">Belum ada pemakaian.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-xs">
            <thead className="text-left uppercase text-slate-500"><tr>{["Waktu", "Tugas", "Agent", "Model", "Kunci", "Workflow", "In", "Out", "Biaya"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{data.rows.map((r) => (
              <tr key={r.id} className={r.ok === false ? "text-red-400" : ""}>
                <td className="tnum px-3 py-2">{fmtTime(r.created_at)}</td><td className="px-3 py-2">{TASKS[r.task] || r.task}</td><td className="px-3 py-2">{r.agent_name}</td>
                <td className="px-3 py-2">{r.model}</td><td className="px-3 py-2">{r.key_source}</td><td className="px-3 py-2">{r.workflow_name || "-"}</td>
                <td className="tnum px-3 py-2">{num(r.input_tokens)}</td><td className="tnum px-3 py-2">{num(r.output_tokens)}</td><td className="tnum px-3 py-2">{usd(r.cost_usd)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
    </div>
  );
}
