import { useCallback, useEffect, useMemo, useState } from "react";
import { ReactFlow, Background, Controls, MiniMap, addEdge, useEdgesState, useNodesState } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { LayoutGrid, Library, Plus, Save, Trash2, Check, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { FlowNode } from "@/components/flow/FlowNode";
import { BlockEditor } from "@/components/flow/BlockEditor";
import { BLOCKS, BLOCK, BRANCH_LABEL, GROUPS, TEMPLATES, buttonOpts, starterFlow, tidy } from "@/components/flow/blocks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const nodeTypes = { block: FlowNode };

function toGraph(wf) {
  if (wf?.nodes?.length) return { nodes: wf.nodes, edges: wf.edges || [] };
  const base = starterFlow();
  const t = base.nodes[0];
  t.data.params = { type: wf?.trigger?.type || "keyword", keywords: (wf?.trigger?.keywords || []).join(", "), match: wf?.trigger?.match || "contains" };
  const steps = (wf?.steps || []).map((s, i) => ({ id: `s${i}`, type: "block", position: { x: 250, y: 160 + i * 130 }, data: { type: s.type, label: BLOCK[s.type]?.label, params: s.params } }));
  const chain = [t, ...steps];
  return { nodes: chain, edges: chain.slice(1).map((n, i) => ({ id: `e${i}`, source: chain[i].id, target: n.id })) };
}

function Palette({ onAdd, hasTrigger }) {
  const [q, setQ] = useState("");
  const [g, setG] = useState("all");
  const list = BLOCKS.filter((b) => b.label.toLowerCase().includes(q.toLowerCase()) && (g === "all" || b.group === g) && !(b.unique && hasTrigger));
  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari blok…" className="rounded-xl" data-testid="palette-search" />
      <Select value={g} onValueChange={setG}>
        <SelectTrigger className="rounded-xl" data-testid="palette-group"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">Semua</SelectItem>{GROUPS.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
      </Select>
      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        {list.map((b) => (
          <button key={b.key || b.type} onClick={() => onAdd(b.type, b.preset)} data-testid={`palette-${b.key || b.type}`}
            className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-sm text-slate-800 transition-colors hover:border-[#5B4521]">
            <span className="flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold text-[#0A0F1C]" style={{ background: b.color }}>{b.letter}</span>
            {b.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Templates({ onUse }) {
  const [q, setQ] = useState("");
  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5" data-testid="workflow-templates">
      <h2 className="font-display text-2xl">WORKFLOW <span className="text-[#F5A524]">TEMPLATES</span></h2>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari template" className="mt-3 max-w-sm rounded-xl" data-testid="template-search" />
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {TEMPLATES.filter((t) => t.name.toLowerCase().includes(q.toLowerCase())).map((t) => (
          <div key={t.key} className="rounded-2xl border border-slate-200 bg-slate-50 p-5" data-testid={`template-${t.key}`}>
            <Library className="text-[#F5A524]" />
            <h3 className="font-display mt-3 text-2xl uppercase">{t.name}</h3>
            <p className="text-xs text-slate-500">{t.desc}</p>
            <div className="mt-3 flex flex-wrap gap-1">{t.tags.map((x) => <span key={x} className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600">{x}</span>)}</div>
            <Button className="mt-4 rounded-full" onClick={() => onUse(t)} data-testid={`template-use-${t.key}`}><Check size={14} /> Pakai template</Button>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function AIFlow() {
  const api = useApi();
  const { data: flows, reload } = useFetch("/workflows");
  const { data: agents } = useFetch("/inbox/agents");
  const [current, setCurrent] = useState(null);
  const [meta, setMeta] = useState({ name: "Flow baru", active: true, priority: 100, device_ids: [] });
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [sel, setSel] = useState(null);
  const [ver, setVer] = useState(0);

  const load = useCallback((wf) => {
    const g = wf ? toGraph(wf) : starterFlow();
    setCurrent(wf?.id || null);
    setMeta(wf ? { name: wf.name, active: wf.active, priority: wf.priority, device_ids: wf.device_ids || [] } : { name: "Flow baru", active: true, priority: 100, device_ids: [] });
    setNodes(g.nodes); setEdges(g.edges); setSel(null); setVer((v) => v + 1);
  }, [setNodes, setEdges]);

  useEffect(() => { if (flows && current === null && !nodes.length) load(flows[0]); }, [flows]); // eslint-disable-line react-hooks/exhaustive-deps

  const onConnect = useCallback((c) => {
    const src = nodes.find((n) => n.id === c.source);
    const opt = c.sourceHandle?.startsWith("opt") ? buttonOpts(src?.data?.params)[Number(c.sourceHandle.slice(3))] : undefined;
    setEdges((es) => addEdge({ ...c, label: opt || (c.sourceHandle ? BRANCH_LABEL[c.sourceHandle] : undefined) }, es));
  }, [nodes, setEdges]);
  const selected = useMemo(() => nodes.find((n) => n.id === sel), [nodes, sel]);
  const add = (type, preset) => {
    const id = `n${Date.now().toString(36)}`;
    const maxY = Math.max(0, ...nodes.map((n) => n.position.y));
    const label = preset?.type === "form" ? "Incoming Form" : BLOCK[type].label;
    setNodes((ns) => [...ns, { id, type: "block", position: { x: 250, y: maxY + 140 }, data: { type, label, params: type === "delay" ? { seconds: 5 } : { ...(preset || {}) } } }]);
    setSel(id);
  };
  const update = (patch) => setNodes((ns) => ns.map((n) => (n.id === sel ? { ...n, data: { ...n.data, ...patch } } : n)));
  const removeSel = () => { setNodes((ns) => ns.filter((n) => n.id !== sel)); setEdges((es) => es.filter((e) => e.source !== sel && e.target !== sel)); setSel(null); };

  const save = async () => {
    const trig = nodes.find((n) => n.data.type === "trigger");
    if (!trig) return toast.error("Flow butuh blok Incoming Message");
    const tp = trig.data.params || {};
    const body = {
      ...meta, description: "", conditions: [], steps: [],
      trigger: { type: tp.type || "keyword", match: tp.match || "contains", keywords: (tp.keywords || "").split(",").map((s) => s.trim()).filter(Boolean) },
      nodes: nodes.map(({ id, type, position, data }) => ({ id, type, position, data })),
      edges: edges.map(({ id, source, target, sourceHandle, label }) => ({ id, source, target, sourceHandle: sourceHandle || null, label })),
    };
    try {
      const r = current ? await api.put(`/workflows/${current}`, body) : await api.post("/workflows", body);
      setCurrent(r.data.id); reload(); toast.success("Flow tersimpan");
    } catch (e) { toast.error(errMsg(e)); }
  };
  const del = async () => {
    if (!current || !window.confirm(`Hapus flow "${meta.name}"?`)) return;
    try { await api.delete(`/workflows/${current}`); await reload(); load(null); toast.success("Flow dihapus"); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div>
      <PageHeader title="AI Flow" subtitle="Gambar alur percakapan langkah demi langkah: apa yang ditanyakan bot, apa yang ditawarkan, dan kapan chat diserahkan ke Anda.">
        <Select value={current || "new"} onValueChange={(v) => (v === "new" ? load(null) : load(flows.find((f) => f.id === v)))}>
          <SelectTrigger className="w-60 rounded-full" data-testid="flow-select"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(flows || []).map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
            <SelectItem value="new">+ Flow baru</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" className="rounded-full" onClick={() => load(null)} data-testid="flow-new-btn"><Plus size={14} /> Baru</Button>
      </PageHeader>
      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 md:flex-row md:items-center">
        <div className="flex-1">
          <Input value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} className="max-w-md border-0 bg-transparent px-0 text-base font-semibold focus-visible:ring-0" data-testid="workflow-name-input" />
          <div className="text-sm text-slate-500">{meta.active ? "Flow aktif" : "Flow nonaktif"} · prioritas
            <input type="number" value={meta.priority} onChange={(e) => setMeta({ ...meta, priority: Number(e.target.value) })} className="ml-2 w-16 rounded border border-slate-200 bg-transparent px-1 text-xs" data-testid="workflow-priority-input" /></div>
        </div>
        <Switch checked={meta.active} onCheckedChange={(v) => setMeta({ ...meta, active: v })} data-testid="workflow-active-switch" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
          <span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800" data-testid="flow-block-count">Blocks: {nodes.length}</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="rounded-full" onClick={() => setNodes((ns) => tidy(ns, edges))} data-testid="flow-tidy-btn"><LayoutGrid size={14} /> Tidy layout</Button>
            <Button variant="outline" size="sm" className="rounded-full" onClick={() => load(flows?.find((f) => f.id === current) || null)} data-testid="flow-reset-btn"><RotateCcw size={14} /> Reset</Button>
            {current && <Button variant="outline" size="sm" className="rounded-full text-red-700" onClick={del} data-testid="flow-delete-btn"><Trash2 size={14} /></Button>}
            <Button size="sm" className="rounded-full" onClick={save} data-testid="workflow-save-btn"><Save size={14} /> Save flow</Button>
          </div>
        </div>
        <div className="grid h-[640px] grid-cols-1 md:grid-cols-[220px_1fr] xl:grid-cols-[220px_1fr_300px]">
          <div className="hidden min-h-0 border-r border-slate-200 md:block"><Palette onAdd={add} hasTrigger={nodes.some((n) => n.data.type === "trigger")} /></div>
          <div className="min-h-0 bg-[#070B15]" data-testid="flow-canvas">
            <ReactFlow key={ver} nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
              onNodeClick={(_, n) => setSel(n.id)} onPaneClick={() => setSel(null)} colorMode="dark" fitView fitViewOptions={{ maxZoom: 1 }} deleteKeyCode={["Delete"]}
              defaultEdgeOptions={{ style: { stroke: "#475569", strokeWidth: 1.5 } }}>
              <Background color="#1E293B" gap={22} />
              <MiniMap pannable zoomable nodeColor="#F5A524" bgColor="#0C1322" maskColor="rgba(7,11,21,.6)" />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
          <div className="hidden min-h-0 overflow-y-auto border-l border-slate-200 xl:block"><BlockEditor node={selected} update={update} remove={removeSel} agents={agents} /></div>
        </div>
        {selected && <div className="border-t border-slate-200 xl:hidden"><BlockEditor node={selected} update={update} remove={removeSel} agents={agents} /></div>}
      </div>
      <Templates onUse={(t) => { const g = t.build({}); setNodes(g.nodes); setEdges(g.edges); setVer((v) => v + 1); setMeta((m) => ({ ...m, name: current ? m.name : t.name })); toast.message("Template dimuat, sesuaikan lalu Save flow"); }} />
    </div>
  );
}
