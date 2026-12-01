import { useEffect, useState } from "react";
import { Link2, Pencil, Plus, Save, Trash2, X, FilePlus } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function RowEditor({ headers, values, onSave, onCancel, testId }) {
  const [v, setV] = useState(headers.map((_, i) => values?.[i] || ""));
  return (
    <tr className="border-t border-slate-100 bg-slate-50" data-testid={testId}>
      {headers.map((h, i) => <td key={h + i} className="px-2 py-1.5"><Input value={v[i]} onChange={(e) => setV(v.map((x, j) => (j === i ? e.target.value : x)))} placeholder={h} className="h-8" data-testid={`${testId}-cell-${i}`} /></td>)}
      <td className="whitespace-nowrap px-2 py-1.5 text-right">
        <Button size="sm" onClick={() => onSave(v)} data-testid={`${testId}-save`}><Save size={13} /></Button>
        <Button size="sm" variant="ghost" onClick={onCancel}><X size={13} /></Button>
      </td>
    </tr>
  );
}

function Toolbar({ files, sid, setSid, reloadFiles, canTrash }) {
  const api = useApi();
  const [mode, setMode] = useState(null);
  const [val, setVal] = useState("");
  const submit = async () => {
    try {
      const r = mode === "link" ? await api.post("/google/ratecards/link", { url: val }) : await api.post("/google/ratecards", { title: val });
      setMode(null); setVal(""); await reloadFiles(); setSid(r.data.id); toast.success("Ratecard ditambahkan");
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async () => {
    const f = files.find((x) => x.id === sid);
    const trash = canTrash ? window.confirm(`Buang file "${f?.name}" ke trash Google Drive?\nOK = buang ke trash, Cancel = hanya hapus dari daftar`)
      : !window.confirm(`Hapus "${f?.name}" dari daftar ratecard? (file di Google tetap ada)`) ? null : false;
    if (trash === null) return;
    try { await api.delete(`/google/ratecards/${sid}?trash=${trash}`); setSid(""); reloadFiles(); toast.success("Ratecard dihapus"); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="mb-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Select value={sid} onValueChange={setSid}>
          <SelectTrigger className="md:w-80" data-testid="ratecard-file-select"><SelectValue placeholder="Pilih file ratecard" /></SelectTrigger>
          <SelectContent>{files.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
        </Select>
        <div className="flex flex-wrap gap-2 md:ml-auto">
          <Button variant="outline" className="rounded-full" onClick={() => setMode("link")} data-testid="ratecard-link-btn"><Link2 size={14} /> Tambah dari link</Button>
          <Button variant="outline" className="rounded-full" onClick={() => setMode("new")} data-testid="ratecard-new-btn"><FilePlus size={14} /> Buat baru</Button>
          {sid && <Button variant="outline" className="rounded-full text-red-700" onClick={remove} data-testid="ratecard-delete-file-btn"><Trash2 size={14} /></Button>}
        </div>
      </div>
      {mode && (
        <div className="flex gap-2">
          <Input value={val} onChange={(e) => setVal(e.target.value)} placeholder={mode === "link" ? "https://docs.google.com/spreadsheets/d/…" : "Nama file ratecard baru"} data-testid="ratecard-mode-input" />
          <Button onClick={submit} disabled={!val.trim()} data-testid="ratecard-mode-submit">Simpan</Button>
          <Button variant="ghost" onClick={() => setMode(null)}><X size={14} /></Button>
        </div>
      )}
    </div>
  );
}

export default function Ratecard() {
  const api = useApi();
  const { data: status } = useFetch("/google/status");
  const { data: files, reload: reloadFiles, error: filesErr } = useFetch("/google/ratecards");
  const [sid, setSid] = useState("");
  const [tab, setTab] = useState("");
  const { data: tabs } = useFetch(sid ? `/google/ratecards/${sid}/tabs` : null, { enabled: !!sid });
  const { data, reload, error } = useFetch(sid && tab ? `/google/ratecards/${sid}/rows?tab=${encodeURIComponent(tab)}` : null, { enabled: !!(sid && tab) });
  const [editing, setEditing] = useState(null);
  useEffect(() => { if (files?.length && !sid) setSid(files[0].id); }, [files]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTab(tabs?.tabs?.[0]?.title || ""); }, [tabs]);
  const sheetId = tabs?.tabs?.find((t) => t.title === tab)?.sheet_id;

  const run = async (fn, ok) => { try { await fn(); setEditing(null); reload(); toast.success(ok); } catch (e) { toast.error(errMsg(e)); } };
  const saveRow = (row, values) => run(() => (row === "new" ? api.post(`/google/ratecards/${sid}/rows`, { tab, values }) : api.put(`/google/ratecards/${sid}/rows/${row}`, { tab, values })), "Tersimpan ke spreadsheet");
  const delRow = (row) => window.confirm("Hapus baris ini dari spreadsheet?") && run(() => api.delete(`/google/ratecards/${sid}/rows/${row}?sheet_id=${sheetId}`), "Baris dihapus");

  if (status && !status.sheets) {
    return <div><PageHeader title="Ratecard" /><Panel><Empty testId="ratecard-not-connected">Google Sheets belum terhubung. Hubungkan lewat chat dengan Emergent.</Empty></Panel></div>;
  }
  return (
    <div>
      <PageHeader title="Ratecard" subtitle="Data ratecard diambil langsung dari Google Sheets. Tambah, edit, dan hapus baris tersimpan ke spreadsheet." />
      {(filesErr || error) && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700" data-testid="ratecard-error">{filesErr || error}</div>}
      <Toolbar files={files || []} sid={sid} setSid={(v) => { setSid(v); setEditing(null); }} reloadFiles={reloadFiles} canTrash={!!status?.drive} />
      {sid && (
        <Panel testId="ratecard-table" title={tabs?.title || "Ratecard"} action={
          <div className="flex items-center gap-2">
            {tabs?.tabs?.length > 1 && (
              <Select value={tab} onValueChange={setTab}><SelectTrigger className="h-8 w-40" data-testid="ratecard-tab-select"><SelectValue /></SelectTrigger>
                <SelectContent>{tabs.tabs.map((t) => <SelectItem key={t.title} value={t.title}>{t.title}</SelectItem>)}</SelectContent></Select>
            )}
            <Button size="sm" className="rounded-full" onClick={() => setEditing("new")} disabled={!data?.headers?.length} data-testid="ratecard-add-row-btn"><Plus size={13} /> Baris</Button>
          </div>}>
          {!data ? <Empty>Memuat…</Empty> : !data.headers.length ? <Empty>Sheet kosong. Isi baris pertama sebagai header (mis. Paket, Harga).</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>{data.headers.map((h, i) => <th key={h + i} className="px-4 py-2">{h}</th>)}<th /></tr></thead>
                <tbody>
                  {editing === "new" && <RowEditor headers={data.headers} onSave={(v) => saveRow("new", v)} onCancel={() => setEditing(null)} testId="ratecard-new-row" />}
                  {data.rows.map((r) => editing === r.row ? (
                    <RowEditor key={r.row} headers={data.headers} values={r.values} onSave={(v) => saveRow(r.row, v)} onCancel={() => setEditing(null)} testId={`ratecard-edit-row-${r.row}`} />
                  ) : (
                    <tr key={r.row} className="border-t border-slate-100" data-testid={`ratecard-row-${r.row}`}>
                      {r.values.map((v, i) => <td key={i} className={`px-4 py-2.5 ${i === 0 ? "font-medium" : ""}`}>{v}</td>)}
                      <td className="whitespace-nowrap px-2 py-2 text-right">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(r.row)} data-testid={`ratecard-edit-btn-${r.row}`}><Pencil size={13} /></Button>
                        <Button size="sm" variant="ghost" className="text-red-700" onClick={() => delRow(r.row)} data-testid={`ratecard-delete-btn-${r.row}`}><Trash2 size={13} /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
