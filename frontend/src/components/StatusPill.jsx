const MAP = {
  connected: { label: "Terhubung", cls: "bg-emerald-50 text-emerald-800 border-emerald-200", dot: "bg-emerald-500", pulse: false },
  qr_ready: { label: "QR Siap", cls: "bg-cyan-50 text-cyan-800 border-cyan-200", dot: "bg-cyan-500", pulse: true },
  pairing: { label: "Pairing", cls: "bg-blue-50 text-blue-800 border-blue-200", dot: "bg-blue-500", pulse: true },
  reconnecting: { label: "Reconnecting", cls: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500", pulse: true },
  disconnected: { label: "Terputus", cls: "bg-red-50 text-red-800 border-red-200", dot: "bg-red-500", pulse: false },
  error: { label: "Error", cls: "bg-red-50 text-red-800 border-red-200", dot: "bg-red-600", pulse: false },
  new: { label: "Baru", cls: "bg-slate-100 text-slate-700 border-slate-200", dot: "bg-slate-400", pulse: false },
};

export const STATUS_KEYS = Object.keys(MAP);

export function StatusPill({ status, testId }) {
  const s = MAP[status] || MAP.new;
  return (
    <span data-testid={testId || "device-status-pill"} className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${s.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot} ${s.pulse ? "pulse-dot" : ""}`} />
      {s.label}
    </span>
  );
}

const LEVEL = {
  info: "bg-slate-100 text-slate-700",
  warn: "bg-amber-50 text-amber-800",
  error: "bg-red-50 text-red-800",
  success: "bg-emerald-50 text-emerald-800",
  failed: "bg-red-50 text-red-800",
  retrying: "bg-amber-50 text-amber-800",
  pending: "bg-blue-50 text-blue-800",
  completed: "bg-emerald-50 text-emerald-800",
  stopped: "bg-slate-100 text-slate-700",
  running: "bg-blue-50 text-blue-800",
  active: "bg-emerald-50 text-emerald-800",
  revoked: "bg-red-50 text-red-800",
};

export function LevelBadge({ value, testId }) {
  return (
    <span data-testid={testId} className={`inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${LEVEL[value] || LEVEL.info}`}>
      {value}
    </span>
  );
}
