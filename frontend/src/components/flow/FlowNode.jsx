import { Handle, Position } from "@xyflow/react";
import { BLOCK, BRANCH_LABEL, buttonOpts, summary } from "@/components/flow/blocks";

export function FlowNode({ data, selected }) {
  const b = BLOCK[data.type] || { letter: "?", color: "#94A3B8", label: data.type };
  return (
    <div className={`w-[220px] rounded-xl border bg-[#111A2C] px-3 py-2.5 text-left shadow-lg transition-colors ${selected ? "border-[#F5A524]" : "border-[#243049]"}`}
      data-testid={`flow-node-${data.type}`}>
      {data.type !== "trigger" && <Handle type="target" position={Position.Top} className="!h-2.5 !w-2.5 !border-0 !bg-[#64748B]" />}
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold text-[#0A0F1C]" style={{ background: b.color }}>{b.letter}</span>
        <span className="truncate text-[12px] font-semibold text-slate-100">{data.label || b.label}</span>
      </div>
      <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-400">{summary(data.type, data.params)}</div>
      {data.type === "buttons" ? (
        <div className="mt-2 space-y-1">
          {buttonOpts(data.params).map((o, i) => (
            <div key={i} className="relative rounded bg-[#0A0F1C] px-2 py-1 text-[10px] text-slate-300">{o}
              <Handle id={`opt${i}`} type="source" position={Position.Right} className="!h-2.5 !w-2.5 !border-0 !bg-[#3B82F6]" />
            </div>
          ))}
          {!buttonOpts(data.params).length && <div className="text-[10px] text-slate-500">Tambah pilihan di panel kanan</div>}
        </div>
      ) : b.branches ? (
        <div className="mt-2 flex justify-between text-[10px] font-semibold">
          {b.branches.map((h, i) => (
            <span key={h} className={h === "yes" ? "text-emerald-400" : "text-red-400"}>
              {BRANCH_LABEL[h]}
              <Handle id={h} type="source" position={Position.Bottom} style={{ left: i === 0 ? "25%" : "75%", background: h === "yes" ? "#34D399" : "#F87171" }} className="!h-2.5 !w-2.5 !border-0" />
            </span>
          ))}
        </div>
      ) : data.type !== "stop" && data.type !== "handoff" && (
        <Handle type="source" position={Position.Bottom} className="!h-2.5 !w-2.5 !border-0 !bg-[#F5A524]" />
      )}
    </div>
  );
}
