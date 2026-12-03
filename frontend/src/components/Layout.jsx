import { useState } from "react";
import { NavLink } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { Archive, BarChart3, Bot, BrainCircuit, CalendarDays, FileText, Gauge, KeyRound, Inbox, Menu, Radio, Smartphone, Tag, Users, Webhook, Workflow, X } from "lucide-react";
import { useMember, isAdmin } from "@/components/MemberProvider";

const ADMIN_NAV = [
  { section: "Operasional" },
  { to: "/dashboard", label: "Dashboard", icon: Gauge },
  { to: "/devices", label: "Devices", icon: Smartphone },
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { section: "Bisnis" },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/ratecard", label: "Ratecard", icon: Tag },
  { section: "Otomasi" },
  { to: "/workflows", label: "AI Flow", icon: Workflow },
  { to: "/ai-agents", label: "AI Agents", icon: BrainCircuit },
  { to: "/ai-settings", label: "AI Settings", icon: Bot },
  { to: "/usage", label: "Usage Token", icon: BarChart3 },
  { section: "Integrasi" },
  { to: "/webhooks", label: "Webhooks", icon: Webhook },
  { to: "/tokens", label: "Tokens & API", icon: KeyRound },
  { section: "Sistem" },
  { to: "/logs", label: "Logs", icon: FileText },
  { to: "/users", label: "Pengguna", icon: Users },
  { to: "/backup", label: "Backup", icon: Archive },
];
const AGENT_NAV = [{ to: "/inbox", label: "Inbox", icon: Inbox }];

function Nav({ onNavigate }) {
  const member = useMember();
  const items = isAdmin(member) ? ADMIN_NAV : AGENT_NAV;
  return (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
      {items.map(({ to, label, icon: Icon, section }) => section ? (
        <div key={section} className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-widest text-slate-500">{section}</div>
      ) : (
        <NavLink
          key={to}
          to={to}
          onClick={onNavigate}
          data-testid={`nav-${to.slice(1)}`}
          className={({ isActive }) =>
            `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors ${
              isActive ? "bg-[#E6F4F0] font-semibold text-[#084C3B] shadow-[0_8px_24px_-10px_rgba(245,165,36,.7)]" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
        >
          <Icon size={16} /> {label}
        </NavLink>
      ))}
    </nav>
  );
}

function Sidebar({ onNavigate }) {
  const member = useMember();
  return (
    <div className="flex h-full flex-col bg-[#0C1322]">
      <div className="font-display flex items-center gap-2 px-5 py-5 text-2xl tracking-wide">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0D7A5F]"><Radio size={14} /></span>
        KONEKSI<span className="text-[#F5A524]">WA</span>
      </div>
      <Nav onNavigate={onNavigate} />
      <div className="flex items-center gap-3 border-t border-slate-200 px-4 py-4" data-testid="sidebar-user">
        <UserButton />
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{member?.name}</div>
          <div className="text-xs text-slate-500" data-testid="sidebar-role">{member?.role === "master_admin" ? "Master Admin" : "Agen"}</div>
        </div>
      </div>
    </div>
  );
}

export function Layout({ children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen bg-[#0A0F1C]">
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-slate-200 lg:block"><Sidebar /></aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-slate-200"><Sidebar onNavigate={() => setOpen(false)} /></aside>
        </div>
      )}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-[#0C1322] px-4 py-3 lg:hidden">
        <button data-testid="mobile-menu-btn" onClick={() => setOpen(!open)} className="rounded-md p-1.5 hover:bg-slate-100">
          {open ? <X size={18} /> : <Menu size={18} />}
        </button>
        <span className="text-sm font-semibold">KoneksiWA</span>
      </header>
      <main className="lg:pl-60">
        <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}
