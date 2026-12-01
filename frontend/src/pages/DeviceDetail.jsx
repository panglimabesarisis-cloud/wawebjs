import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, QrCode, RefreshCw, Unplug, LogOut, Save } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtAgo, fmtPhone, fmtTime } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { StatusPill, LevelBadge } from "@/components/StatusPill";
import { QrDialog } from "@/components/QrDialog";
import { useDeviceActions } from "@/pages/Devices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

function Fact({ label, children, testId }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="tnum mt-0.5 text-sm font-medium" data-testid={testId}>{children}</div>
    </div>
  );
}

function EditForm({ dev, onSaved }) {
  const api = useApi();
  const [name, setName] = useState(dev.name);
  const [notes, setNotes] = useState(dev.notes || "");
  const save = async () => {
    try { await api.patch(`/devices/${dev.id}`, { name, notes }); toast.success("Tersimpan"); onSaved(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-3 p-4">
      <div><label className="text-xs text-slate-600">Nama</label><Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1" data-testid="device-edit-name-input" /></div>
      <div><label className="text-xs text-slate-600">Catatan</label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1" rows={3} data-testid="device-edit-notes-input" /></div>
      <Button size="sm" onClick={save} data-testid="device-edit-save-btn"><Save size={14} /> Simpan</Button>
    </div>
  );
}

export default function DeviceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: dev, reload, error } = useFetch(`/devices/${id}`, { interval: 4000 });
  const { data: logs } = useFetch(`/logs?category=device&device_id=${id}&limit=50`, { interval: 8000 });
  const actions = useDeviceActions(reload);
  const [qr, setQr] = useState(false);
  const onDone = useCallback(() => { setQr(false); reload(); }, [reload]);

  if (error) return <Empty testId="device-detail-error">{error}</Empty>;
  if (!dev) return null;
  const live = ["connected", "reconnecting"].includes(dev.status);
  return (
    <div>
      <Link to="/devices" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800" data-testid="device-back-link"><ArrowLeft size={14} /> Devices</Link>
      <PageHeader title={dev.name} subtitle={`ID ${dev.id}`}>
        <StatusPill status={dev.status} testId="device-detail-status" />
        {!live && <Button size="sm" onClick={() => { setQr(true); actions.connect(dev); }} data-testid="device-detail-qr-btn"><QrCode size={14} /> {dev.has_session ? "Hubungkan" : "Scan QR"}</Button>}
        <Button size="sm" variant="outline" onClick={() => actions.reconnect(dev)} data-testid="device-detail-reconnect-btn"><RefreshCw size={14} /> Reconnect</Button>
        {live && <Button size="sm" variant="outline" onClick={() => actions.disconnect(dev)} data-testid="device-detail-disconnect-btn"><Unplug size={14} /> Putus</Button>}
        <Button size="sm" variant="outline" className="text-red-700" onClick={async () => { await actions.disconnect(dev, true); }} data-testid="device-detail-logout-btn"><LogOut size={14} /> Logout Session</Button>
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Ringkasan" className="lg:col-span-2" testId="device-summary">
          <div className="grid grid-cols-2 gap-4 p-4 md:grid-cols-4">
            <Fact label="Nomor" testId="device-phone">{fmtPhone(dev.phone)}</Fact>
            <Fact label="Nama WA">{dev.push_name || "-"}</Fact>
            <Fact label="Last seen / heartbeat" testId="device-last-seen">{fmtAgo(dev.last_seen)}</Fact>
            <Fact label="Session tersimpan">{dev.has_session ? "Ya" : "Tidak"}</Fact>
            <Fact label="Pesan masuk">{dev.stats.messages_in}</Fact>
            <Fact label="Pesan keluar">{dev.stats.messages_out}</Fact>
            <Fact label="Token aktif">{dev.stats.tokens}</Fact>
            <Fact label="Dibuat">{fmtTime(dev.created_at)}</Fact>
          </div>
          {dev.last_error && <div className="mx-4 mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" data-testid="device-last-error">{dev.last_error}</div>}
        </Panel>
        <Panel title="Edit Device"><EditForm dev={dev} onSaved={reload} /></Panel>
        <Panel title="Riwayat Session" className="lg:col-span-1" testId="device-sessions">
          {!dev.sessions.length ? <Empty>Belum ada session.</Empty> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {dev.sessions.map((s) => (
                <li key={s.id} className="px-4 py-2.5">
                  <div className="tnum">{fmtTime(s.started_at)} → {s.ended_at ? fmtTime(s.ended_at) : <span className="text-emerald-700">aktif</span>}</div>
                  {s.end_reason && <div className="text-xs text-slate-500">{s.end_reason}</div>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Device Log" className="lg:col-span-2" action={<Button size="sm" variant="ghost" onClick={() => navigate("/logs")}>Semua log</Button>} testId="device-logs">
          {!logs?.length ? <Empty>Belum ada log.</Empty> : (
            <ul className="max-h-[420px] divide-y divide-slate-100 overflow-auto text-sm">
              {logs.map((l) => (
                <li key={l.id} className="flex items-start gap-3 px-4 py-2">
                  <LevelBadge value={l.level} />
                  <span className="flex-1">{l.message}</span>
                  <span className="tnum shrink-0 text-xs text-slate-400">{fmtTime(l.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <QrDialog device={dev} open={qr} onOpenChange={setQr} onDone={onDone} />
    </div>
  );
}
