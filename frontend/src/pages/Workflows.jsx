import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtTime } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { LevelBadge } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { WorkflowEditor } from "@/components/workflow/WorkflowEditor";
import { STEP_TYPES } from "@/components/workflow/StepRow";

function WorkflowRow({ wf, onEdit, onToggle, onDelete }) {
  const trig = wf.trigger.type === "keyword" ? `Keyword (${wf.trigger.match}): ${wf.trigger.keywords.join(", ") || "-"}` : "Setiap pesan masuk";
  return (
    <div className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center" data-testid={`workflow-row-${wf.id}`}>
      <Switch checked={wf.active} onCheckedChange={onToggle} data-testid={`workflow-toggle-${wf.id}`} />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{wf.name} <span className="ml-1 text-xs font-normal text-slate-400">prioritas {wf.priority}</span></div>
        <div className="text-xs text-slate-500">{trig} · {wf.conditions.length} kondisi</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {wf.steps.map((s, i) => <span key={i} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{i + 1}. {STEP_TYPES[s.type]}</span>)}
        </div>
      </div>
      <div className="flex gap-1">
        <Button size="sm" variant="outline" onClick={onEdit} data-testid={`workflow-edit-btn-${wf.id}`}><Pencil size={13} /> Edit</Button>
        <Button size="sm" variant="ghost" className="text-red-700" onClick={onDelete} data-testid={`workflow-delete-btn-${wf.id}`}><Trash2 size={13} /></Button>
      </div>
    </div>
  );
}

function Runs() {
  const { data } = useFetch("/workflow-runs?limit=30", { interval: 8000 });
  return (
    <Panel title="Run Terakhir" testId="workflow-runs">
      {!data?.length ? <Empty>Belum ada run.</Empty> : (
        <ul className="divide-y divide-slate-100 text-sm">{data.map((r) => (
          <li key={r.id} className="px-4 py-2.5">
            <div className="flex items-center justify-between gap-2"><span className="font-medium">{r.workflow_name}</span><LevelBadge value={r.status} /></div>
            <div className="tnum text-xs text-slate-500">{fmtTime(r.started_at)} · {r.steps.length} langkah</div>
            {r.error && <div className="text-xs text-red-700">{r.error}</div>}
          </li>
        ))}</ul>
      )}
    </Panel>
  );
}

export default function Workflows() {
  const api = useApi();
  const { data, reload } = useFetch("/workflows");
  const { data: devices } = useFetch("/devices");
  const [editing, setEditing] = useState(null);
  const strip = ({ id, created_at, updated_at, ...rest }) => rest;
  const toggle = async (wf, v) => { try { await api.put(`/workflows/${wf.id}`, strip({ ...wf, active: v })); reload(); } catch (e) { toast.error(errMsg(e)); } };
  const del = async (wf) => { try { await api.delete(`/workflows/${wf.id}`); reload(); } catch (e) { toast.error(errMsg(e)); } };

  if (editing) {
    return (
      <div>
        <PageHeader title={editing.id ? `Edit: ${editing.name}` : "Workflow Baru"} subtitle="Trigger → Kondisi → Langkah aksi (berurutan)" />
        <WorkflowEditor initial={editing.id ? editing : null} devices={devices} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
      </div>
    );
  }
  return (
    <div>
      <PageHeader title="Workflows" subtitle="Workflow pertama yang cocok (urut prioritas) akan dijalankan untuk setiap pesan masuk">
        <Button onClick={() => setEditing({})} data-testid="add-workflow-btn"><Plus size={16} /> Workflow Baru</Button>
      </PageHeader>
      <div className="grid gap-5 xl:grid-cols-3">
        <Panel title="Daftar Workflow" className="xl:col-span-2" testId="workflows-list">
          {!data?.length ? <Empty testId="workflows-empty">Belum ada workflow.</Empty> : (
            <div className="divide-y divide-slate-100">{data.map((wf) => (
              <WorkflowRow key={wf.id} wf={wf} onEdit={() => setEditing(wf)} onToggle={(v) => toggle(wf, v)} onDelete={() => del(wf)} />
            ))}</div>
          )}
        </Panel>
        <Runs />
      </div>
    </div>
  );
}
