import { Link } from "react-router-dom";
import { AlertTriangle, Activity, Inbox, Smartphone, Unplug, Workflow, MessageSquare } from "lucide-react";
import { useFetch, fmtTime, fmtAgo, fmtPhone } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";

function Tile({ label, value, icon: Icon, tone = "slate", testId }) {
  const tones = { slate: "text-slate-500", green: "text-emerald-700", red: "text-red-700", blue: "text-sky-700", amber: "text-amber-700" };
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 fade-up" data-testid={testId}>
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">{label}<Icon size={15} className={tones[tone]} /></div>
      <div className="tnum mt-2 text-[26px] font-semibold leading-none">{value ?? "–"}</div>
    </div>
  );
}

function LogRows({ rows, empty, testId }) {
  if (!rows?.length) return <Empty testId={`${testId}-empty`}>{empty}</Empty>;
  return (
    <ul className="divide-y divide-slate-100" data-testid={testId}>
      {rows.map((r) => (
        <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
          <span className="text-slate-700">{r.message}</span>
          <span className="tnum shrink-0 text-xs text-slate-400">{fmtTime(r.created_at)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const { data } = useFetch("/dashboard", { interval: 8000 });
  const offline = (data?.devices || []).filter((d) => ["disconnected", "error", "reconnecting"].includes(d.status));
  return (
    <div>
      <PageHeader title="Dashboard Operasional" subtitle="Kondisi gateway dan alur pesan saat ini">
        <Button asChild data-testid="dashboard-add-device-btn"><Link to="/devices">Kelola Device</Link></Button>
      </PageHeader>
      {offline.length > 0 && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" data-testid="dashboard-offline-alert">
          <AlertTriangle size={16} /> {offline.length} device tidak terhubung: {offline.map((d) => d.name).join(", ")}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Total Device" value={data?.total_devices} icon={Smartphone} testId="tile-total-devices" />
        <Tile label="Terhubung" value={data?.connected_devices} icon={Activity} tone="green" testId="tile-connected" />
        <Tile label="Putus / Error" value={data?.disconnected_devices} icon={Unplug} tone="red" testId="tile-disconnected" />
        <Tile label="Pesan Hari Ini" value={data?.messages_today} icon={MessageSquare} tone="blue" testId="tile-messages-today" />
        <Tile label="Workflow Aktif" value={data?.active_workflows} icon={Workflow} tone="slate" testId="tile-active-workflows" />
        <Tile label="Handoff" value={data?.handoff_conversations} icon={Inbox} tone="amber" testId="tile-handoff" />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Status Device" className="lg:col-span-1" testId="dashboard-devices">
          {!data?.devices?.length ? <Empty>Belum ada device.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {data.devices.map((d) => (
                <li key={d.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <Link to={`/devices/${d.id}`} className="min-w-0 hover:underline">
                    <div className="truncate font-medium">{d.name}</div>
                    <div className="tnum text-xs text-slate-500">{fmtPhone(d.phone)} · {fmtAgo(d.last_seen)}</div>
                  </Link>
                  <StatusPill status={d.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Disconnect Terkini" testId="dashboard-recent-disconnects">
          <LogRows rows={data?.recent_disconnects} empty="Tidak ada disconnect terbaru." testId="recent-disconnects" />
        </Panel>
        <Panel title="Error Terkini" action={<Link to="/logs" className="text-xs text-[#0D7A5F] hover:underline">Lihat log</Link>} testId="dashboard-recent-errors">
          <LogRows rows={data?.recent_errors} empty="Tidak ada error. Semua lancar." testId="recent-errors" />
        </Panel>
      </div>
    </div>
  );
}
