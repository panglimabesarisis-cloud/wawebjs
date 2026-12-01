import { Radio, ShieldCheck, Webhook, Workflow } from "lucide-react";

export function AuthShell({ children }) {
  return (
    <div className="flex min-h-screen bg-[#0A0F1C]">
      <aside className="hidden w-[460px] flex-col justify-between border-r border-slate-200 bg-[#0C1322] p-10 text-white lg:flex">
        <div>
          <div className="flex items-center gap-2 text-lg font-semibold">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#0D7A5F]"><Radio size={16} /></span>
            KoneksiWA Internal
          </div>
          <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 pulse-dot" /> Gateway console
          </span>
          <h1 className="font-display mt-8 text-6xl leading-none">Satu konsol, <span className="text-[#F5A524]">semua device.</span></h1>
          <p className="mt-4 text-sm text-emerald-100/70">Kelola koneksi, token API, webhook, workflow, dan inbox agen dari satu tempat.</p>
        </div>
        <ul className="space-y-3 text-sm text-emerald-100/80">
          <li className="flex items-center gap-2"><ShieldCheck size={16} /> Token per device & webhook bertanda tangan</li>
          <li className="flex items-center gap-2"><Workflow size={16} /> Workflow step-based dengan handoff ke agen</li>
          <li className="flex items-center gap-2"><Webhook size={16} /> Log delivery & retry otomatis</li>
        </ul>
      </aside>
      <main className="flex flex-1 items-center justify-center p-4" data-testid="auth-page">{children}</main>
    </div>
  );
}
