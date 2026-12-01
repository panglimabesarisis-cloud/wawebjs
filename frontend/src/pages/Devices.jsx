import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, QrCode, RefreshCw, Unplug, Trash2, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtAgo, fmtPhone } from "@/lib/api";
import { PageHeader, Empty } from "@/components/PageHeader";
import { StatusPill } from "@/components/StatusPill";
import { QrDialog } from "@/components/QrDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export function useDeviceActions(reload) {
  const api = useApi();
  const run = async (fn, ok) => {
    try { await fn(); if (ok) toast.success(ok); reload?.(); } catch (e) { toast.error(errMsg(e)); }
  };
  return {
    connect: (d) => run(() => api.post(`/devices/${d.id}/connect`)),
    reconnect: (d) => run(() => api.post(`/devices/${d.id}/reconnect`), "Reconnect dimulai"),
    disconnect: (d, logout = false) => run(() => api.post(`/devices/${d.id}/disconnect?logout=${logout}`), logout ? "Device logout" : "Device diputus"),
    remove: (d) => run(() => api.delete(`/devices/${d.id}`), "Device dihapus"),
  };
}

function AddDeviceDialog({ open, onOpenChange, onCreated }) {
  const api = useApi();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post("/devices", { name, notes: "" });
      setName("");
      onCreated(r.data);
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm" data-testid="add-device-dialog">
        <form onSubmit={submit}>
          <DialogHeader><DialogTitle>Tambah Device</DialogTitle></DialogHeader>
          <div className="py-4">
            <label className="text-xs font-medium text-slate-600">Nama device</label>
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="CS Jakarta 01" className="mt-1" data-testid="add-device-name-input" required />
          </div>
          <DialogFooter><Button type="submit" disabled={busy || !name.trim()} data-testid="add-device-submit-btn">Tambah & Scan QR</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeviceCard({ d, onQr, actions, onDelete }) {
  const live = ["connected", "reconnecting"].includes(d.status);
  return (
    <div className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 fade-up" data-testid={`device-card-${d.id}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{d.name}</div>
          <div className="tnum text-sm text-slate-500">{fmtPhone(d.phone)}</div>
        </div>
        <StatusPill status={d.status} testId={`device-status-${d.id}`} />
      </div>
      <div className="mt-3 space-y-1 text-xs text-slate-500">
        <div>Last seen: <span className="tnum text-slate-700">{fmtAgo(d.last_seen)}</span></div>
        {d.last_error && <div className="truncate text-red-700" title={d.last_error}>{d.last_error}</div>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {!live && (
          <Button size="sm" onClick={() => onQr(d)} data-testid={`device-qr-btn-${d.id}`}><QrCode size={14} /> {d.has_session ? "Hubungkan" : "Scan QR"}</Button>
        )}
        {d.status !== "new" && (
          <Button size="sm" variant="outline" onClick={() => actions.reconnect(d)} data-testid={`device-reconnect-btn-${d.id}`}><RefreshCw size={14} /> Reconnect</Button>
        )}
        {live && (
          <Button size="sm" variant="outline" onClick={() => actions.disconnect(d)} data-testid={`device-disconnect-btn-${d.id}`}><Unplug size={14} /> Putus</Button>
        )}
        <Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => onDelete(d)} data-testid={`device-delete-btn-${d.id}`}><Trash2 size={14} /></Button>
        <Button size="sm" variant="ghost" asChild className="ml-auto" data-testid={`device-detail-link-${d.id}`}>
          <Link to={`/devices/${d.id}`}>Detail <ChevronRight size={14} /></Link>
        </Button>
      </div>
    </div>
  );
}

export default function Devices() {
  const { data, reload } = useFetch("/devices", { interval: 4000 });
  const actions = useDeviceActions(reload);
  const [adding, setAdding] = useState(false);
  const [qrDev, setQrDev] = useState(null);
  const [delDev, setDelDev] = useState(null);

  const openQr = async (d) => {
    setQrDev(d);
    await actions.connect(d);
  };
  const onDone = useCallback(() => { setQrDev(null); reload(); toast.success("Device terhubung"); }, [reload]);

  return (
    <div>
      <PageHeader title="Devices" subtitle="Semua device WhatsApp yang terhubung ke gateway">
        <Button onClick={() => setAdding(true)} data-testid="add-device-btn"><Plus size={16} /> Tambah Device</Button>
      </PageHeader>
      {!data ? null : data.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white"><Empty testId="devices-empty">Belum ada device. Tambahkan device pertama untuk scan QR.</Empty></div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="devices-grid">
          {data.map((d) => <DeviceCard key={d.id} d={d} onQr={openQr} actions={actions} onDelete={setDelDev} />)}
        </div>
      )}
      <AddDeviceDialog open={adding} onOpenChange={setAdding} onCreated={(d) => { setAdding(false); reload(); openQr(d); }} />
      <QrDialog device={qrDev} open={!!qrDev} onOpenChange={(o) => !o && setQrDev(null)} onDone={onDone} />
      <AlertDialog open={!!delDev} onOpenChange={(o) => !o && setDelDev(null)}>
        <AlertDialogContent data-testid="delete-device-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus device {delDev?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Session WhatsApp akan di-logout dan semua token device ini dicabut. Riwayat percakapan tetap tersimpan.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="delete-device-cancel-btn">Batal</AlertDialogCancel>
            <AlertDialogAction className="bg-red-700 hover:bg-red-800" data-testid="delete-device-confirm-btn" onClick={() => { actions.remove(delDev); setDelDev(null); }}>Hapus</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
