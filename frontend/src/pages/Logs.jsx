import { useState } from "react";
import { useFetch, fmtTime } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { LevelBadge } from "@/components/StatusPill";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TABS = [["device", "Device"], ["webhook", "Webhook"], ["workflow", "Workflow"], ["api", "API"], ["error", "Error"], ["audit", "Audit"]];

function EventTable({ category, q }) {
  const { data } = useFetch(`/logs?category=${category}&limit=300${q ? `&q=${encodeURIComponent(q)}` : ""}`, { interval: 8000 });
  const { data: devices } = useFetch("/devices");
  const names = Object.fromEntries((devices || []).map((d) => [d.id, d.name]));
  if (!data?.length) return <Empty testId="logs-empty">Belum ada log.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid={`logs-table-${category}`}>
        <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-4 py-2">Waktu</th><th className="px-4 py-2">Level</th><th className="px-4 py-2">Device</th><th className="px-4 py-2">Pesan</th></tr></thead>
        <tbody>{data.map((l) => (
          <tr key={l.id} className="border-t border-slate-100 align-top">
            <td className="tnum whitespace-nowrap px-4 py-2 text-xs text-slate-500">{fmtTime(l.created_at)}</td>
            <td className="px-4 py-2"><LevelBadge value={l.level} /></td>
            <td className="whitespace-nowrap px-4 py-2 text-xs">{l.device_id ? names[l.device_id] || l.device_id.slice(0, 8) : "-"}</td>
            <td className="px-4 py-2">{l.message}{l.meta && Object.keys(l.meta).length > 0 && <div className="mt-0.5 font-mono text-[11px] text-slate-400">{JSON.stringify(l.meta)}</div>}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function RunsTable() {
  const { data } = useFetch("/workflow-runs?limit=200", { interval: 8000 });
  if (!data?.length) return <Empty>Belum ada workflow run.</Empty>;
  return (
    <div className="overflow-x-auto border-t border-slate-200">
      <div className="px-4 pt-3 text-xs font-semibold uppercase text-slate-500">Workflow runs</div>
      <table className="w-full text-sm" data-testid="workflow-runs-table">
        <tbody>{data.map((r) => (
          <tr key={r.id} className="border-t border-slate-100 align-top">
            <td className="tnum whitespace-nowrap px-4 py-2 text-xs text-slate-500">{fmtTime(r.started_at)}</td>
            <td className="px-4 py-2"><LevelBadge value={r.status} /></td>
            <td className="px-4 py-2 font-medium">{r.workflow_name}</td>
            <td className="px-4 py-2 text-xs text-slate-600">{r.steps.map((s) => `${s.index + 1}.${s.type}:${s.status}`).join("  ")}{r.error && <div className="text-red-700">{r.error}</div>}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function Logs() {
  const [tab, setTab] = useState("device");
  const [q, setQ] = useState("");
  return (
    <div>
      <PageHeader title="Logs" subtitle="Device, webhook, workflow, API, error, dan audit aksi penting">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari pesan log" className="w-60" data-testid="logs-search-input" />
      </PageHeader>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 flex-wrap">{TABS.map(([k, l]) => <TabsTrigger key={k} value={k} data-testid={`logs-tab-${k}`}>{l}</TabsTrigger>)}</TabsList>
      </Tabs>
      <Panel testId="logs-panel">
        <EventTable key={tab} category={tab} q={q} />
        {tab === "workflow" && <RunsTable />}
      </Panel>
    </div>
  );
}
