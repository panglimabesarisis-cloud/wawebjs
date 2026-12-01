import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const evDay = (e) => (e.start?.date || e.start?.dateTime || "").slice(0, 10);
const evTime = (e) => (e.start?.dateTime ? e.start.dateTime.slice(11, 16) : "Seharian");
const MONTH = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" });

function EventDialog({ ev, onClose, onSaved }) {
  const api = useApi();
  const allDay0 = ev.id ? !!ev.start?.date : true;
  const [f, setF] = useState({
    summary: ev.summary || "", description: ev.description || "", location: ev.location || "", all_day: allDay0,
    start: ev.start?.dateTime?.slice(0, 16) || ev.start?.date || ev.day, end: ev.end?.dateTime?.slice(0, 16) || "",
  });
  const toIso = (v) => (v.length === 16 ? `${v}:00+07:00` : v);
  const save = async () => {
    const body = { ...f, start: f.all_day ? f.start.slice(0, 10) : toIso(f.start.length === 10 ? `${f.start}T09:00` : f.start),
      end: f.all_day ? f.start.slice(0, 10) : toIso(f.end || (f.start.length === 10 ? `${f.start}T10:00` : f.start)) };
    try { ev.id ? await api.patch(`/google/calendar/events/${ev.id}`, body) : await api.post("/google/calendar/events", body); onSaved(); toast.success("Acara tersimpan"); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async () => {
    if (!window.confirm("Hapus acara ini dari Google Calendar?")) return;
    try { await api.delete(`/google/calendar/events/${ev.id}`); onSaved(); toast.success("Acara dihapus"); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="event-dialog">
        <DialogHeader><DialogTitle>{ev.id ? "Edit acara" : "Acara baru"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Input value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} placeholder="Judul" data-testid="event-title-input" />
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.all_day} onCheckedChange={(v) => setF({ ...f, all_day: v, start: f.start.slice(0, 10) })} data-testid="event-allday-switch" /> Seharian</label>
          {f.all_day ? <Input type="date" value={f.start.slice(0, 10)} onChange={(e) => setF({ ...f, start: e.target.value })} data-testid="event-date-input" /> : (
            <div className="grid grid-cols-2 gap-2">
              <Input type="datetime-local" value={f.start.length === 10 ? `${f.start}T09:00` : f.start} onChange={(e) => setF({ ...f, start: e.target.value })} data-testid="event-start-input" />
              <Input type="datetime-local" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} data-testid="event-end-input" />
            </div>
          )}
          <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Lokasi" data-testid="event-location-input" />
          <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Catatan" rows={3} data-testid="event-desc-input" />
        </div>
        <DialogFooter className="gap-2">
          {ev.id && <Button variant="outline" className="mr-auto text-red-700" onClick={remove} data-testid="event-delete-btn"><Trash2 size={14} /> Hapus</Button>}
          <Button onClick={save} disabled={!f.summary.trim()} data-testid="event-save-btn">Simpan</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function CalendarPage() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [edit, setEdit] = useState(null);
  const { data: status } = useFetch("/google/status");
  const first = new Date(month); first.setDate(1 - ((month.getDay() + 6) % 7));
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; }), [month]); // eslint-disable-line react-hooks/exhaustive-deps
  const range = `time_min=${encodeURIComponent(`${ymd(days[0])}T00:00:00+07:00`)}&time_max=${encodeURIComponent(`${ymd(days[41])}T23:59:59+07:00`)}`;
  const { data: events, error, reload } = useFetch(status?.calendar ? `/google/calendar/events?${range}` : null, { enabled: !!status?.calendar });
  const byDay = useMemo(() => (events || []).reduce((m, e) => ({ ...m, [evDay(e)]: [...(m[evDay(e)] || []), e] }), {}), [events]);
  const today = ymd(new Date());
  const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <div>
      <PageHeader title="Calendar" subtitle="Google Calendar yang terhubung: lihat, tambah, edit, dan hapus jadwal. Dipakai juga oleh blok Check calendar & Booking ready.">
        <Button className="rounded-full" onClick={() => setEdit({ day: today })} disabled={!status?.calendar} data-testid="event-add-btn"><Plus size={14} /> Acara baru</Button>
      </PageHeader>
      {status && !status.calendar && <Panel><Empty testId="calendar-not-connected">Google Calendar belum terhubung. Hubungkan lewat chat dengan Emergent.</Empty></Panel>}
      {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700" data-testid="calendar-error">{error}</div>}
      {status?.calendar && (
        <Panel testId="calendar-grid">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <Button size="icon" variant="ghost" onClick={() => shift(-1)} data-testid="calendar-prev"><ChevronLeft size={16} /></Button>
            <div className="font-display w-48 text-center text-2xl uppercase" data-testid="calendar-month">{MONTH.format(month)}</div>
            <Button size="icon" variant="ghost" onClick={() => shift(1)} data-testid="calendar-next"><ChevronRight size={16} /></Button>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-slate-500">{["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => <div key={d} className="py-2">{d}</div>)}</div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const key = ymd(d);
              return (
                <div key={key} onClick={() => setEdit({ day: key })} className={`min-h-[104px] cursor-pointer border-t border-slate-100 p-1.5 hover:bg-slate-50 ${d.getMonth() !== month.getMonth() ? "opacity-40" : ""}`} data-testid={`calendar-day-${key}`}>
                  <div className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${key === today ? "bg-[#0D7A5F] font-bold" : "text-slate-600"}`}>{d.getDate()}</div>
                  {(byDay[key] || []).slice(0, 3).map((e) => (
                    <button key={e.id} onClick={(x) => { x.stopPropagation(); setEdit(e); }} className="mb-0.5 block w-full truncate rounded bg-amber-50 px-1.5 py-0.5 text-left text-[11px] text-amber-800" data-testid={`event-${e.id}`}>
                      {evTime(e)} {e.summary}{e.location && <MapPin size={9} className="ml-1 inline" />}
                    </button>
                  ))}
                  {(byDay[key] || []).length > 3 && <div className="text-[10px] text-slate-500">+{byDay[key].length - 3} lagi</div>}
                </div>
              );
            })}
          </div>
        </Panel>
      )}
      {edit && <EventDialog ev={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}
