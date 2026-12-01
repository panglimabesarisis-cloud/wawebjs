import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useApi, errMsg, fmtPhone } from "@/lib/api";
import { StatusPill } from "@/components/StatusPill";
import { toast } from "sonner";

export function QrDialog({ device, open, onOpenChange, onDone }) {
  const api = useApi();
  const [info, setInfo] = useState(null);

  useEffect(() => {
    setInfo(null);
    if (!open || !device) return undefined;
    let stop = false;
    const tick = async () => {
      try {
        const r = await api.get(`/devices/${device.id}/qr`);
        if (!stop) setInfo(r.data);
        if (r.data.status === "connected") onDone?.();
      } catch {}
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => { stop = true; clearInterval(id); };
  }, [open, device?.id, api, onDone]); // eslint-disable-line react-hooks/exhaustive-deps

  const restart = async () => {
    try { await api.post(`/devices/${device.id}/reconnect?fresh=true`); setInfo(null); }
    catch (e) { toast.error(errMsg(e)); }
  };

  const status = info?.status;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="qr-dialog">
        <DialogHeader>
          <DialogTitle>Hubungkan {device?.name}</DialogTitle>
          <DialogDescription>Buka WhatsApp di HP → Perangkat tertaut → Tautkan perangkat, lalu scan QR ini.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4 py-2">
          <StatusPill status={status || "new"} testId="qr-dialog-status" />
          <div className="flex h-[264px] w-[264px] items-center justify-center rounded-lg border border-slate-200 bg-white p-3">
            {status === "connected" ? (
              <div className="text-center text-emerald-700" data-testid="qr-connected"><CheckCircle2 className="mx-auto" size={40} /><p className="mt-2 text-sm font-medium">Terhubung {fmtPhone(info?.phone)}</p></div>
            ) : info?.qr ? (
              <QRCodeSVG value={info.qr} size={236} data-testid="qr-code" />
            ) : status === "error" ? (
              <div className="text-center text-red-700" data-testid="qr-error"><AlertTriangle className="mx-auto" /><p className="mt-2 text-xs">{info?.last_error}</p></div>
            ) : (
              <div className="text-center text-slate-500" data-testid="qr-loading"><Loader2 className="mx-auto animate-spin" /><p className="mt-2 text-xs">Menyiapkan QR…</p></div>
            )}
          </div>
          <p className="text-center text-xs text-slate-500">QR diperbarui otomatis oleh WhatsApp. Jika kedaluwarsa, minta QR baru.</p>
          {status !== "connected" && (
            <Button variant="outline" size="sm" onClick={restart} data-testid="qr-refresh-btn">Minta QR Baru</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
