import { useState } from "react";
import { Archive, Download, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { useApi, errMsg } from "@/lib/api";
import { PageHeader, Panel } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const WARN = "ZIP ini berisi kunci dan sesi WhatsApp. Siapa pun yang memegang file ini bisa memakai nomor WhatsApp dan kunci Anda. Simpan di tempat aman.";

export default function Backup() {
  const api = useApi();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [withDb, setWithDb] = useState(true);
  const download = async () => {
    setAsk(false); setBusy(true);
    try {
      const r = await api.get(`/backup/zip?include_db=${withDb}`, { responseType: "blob", timeout: 300000 });
      const name = /filename="?([^";]+)/.exec(r.headers["content-disposition"] || "")?.[1] || "koneksiwa-backup.zip";
      const a = document.createElement("a"); a.href = URL.createObjectURL(r.data); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast.success("Backup ZIP terunduh");
    } catch (e) { toast.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <div>
      <PageHeader title="Backup" subtitle="Unduh seluruh file proyek KoneksiWA sebagai satu file ZIP." />
      <Panel testId="backup-panel">
        <div className="flex flex-col gap-5 p-6 md:flex-row md:items-start">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-[#F5A524]"><Archive size={22} /></span>
          <div className="flex-1 space-y-3 text-sm">
            <p><b>Termasuk:</b> kode frontend & backend, file <code>.env</code> (berisi kunci), sesi WhatsApp (<code>wa_sessions</code>), catatan proyek, skrip uji, pengaturan desain.</p>
            <p className="text-slate-500"><b>Tidak termasuk:</b> node_modules, folder build, cache, dan riwayat git.</p>
            <label className="flex items-center gap-2"><Switch checked={withDb} onCheckedChange={setWithDb} data-testid="backup-include-db-switch" />
              Sertakan ekspor database (percakapan, pesan, kontak, workflow, AI agent, log, dll.) di folder <code>database/</code></label>
            <div className="flex gap-2 rounded-xl border border-amber-400/40 bg-amber-50 p-3 text-xs text-amber-800" data-testid="backup-warning"><ShieldAlert size={16} className="shrink-0" />{WARN}</div>
            <Button className="rounded-full" disabled={busy} onClick={() => setAsk(true)} data-testid="backup-download-btn">
              {busy ? <><Loader2 size={14} className="animate-spin" /> Menyiapkan ZIP…</> : <><Download size={14} /> Unduh ZIP proyek</>}
            </Button>
          </div>
        </div>
      </Panel>
      <AlertDialog open={ask} onOpenChange={setAsk}>
        <AlertDialogContent data-testid="backup-confirm-dialog">
          <AlertDialogHeader><AlertDialogTitle>Unduh backup dengan file rahasia?</AlertDialogTitle><AlertDialogDescription>{WARN}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="backup-cancel-btn">Batal</AlertDialogCancel>
            <AlertDialogAction onClick={download} data-testid="backup-confirm-btn">Saya mengerti, unduh</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
