import { useState } from "react";
import { NavLink } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { Bot, FileText, Gauge, KeyRound, Inbox, Menu, Radio, Smartphone, Users, Webhook, Workflow, X } from "lucide-react";
import { useMember, isAdmin } from "@/components/MemberProvider";

const ADMIN_NAV = [
  { to: "/dashboard", label: "Dashboard", icon: Gauge },
  { to: "/devices", label: "Devices", icon: Smartphone },
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { to: "/workflows", label: "Workflows", icon: Workflow },
  { to: "/webhooks", label: "Webhooks", icon: Webhook },
  { to: "/tokens", label: "Tokens & API", icon: KeyRound },
  { to: "/ai-settings", label: "AI Settings", icon: Bot },
  { to: "/logs", label: "Logs", icon: FileText },
  { to: "/users", label: "Pengguna", icon: Users },
];
const AGENT_NAV = [{ to: "/inbox", label: "Inbox", icon: Inbox }];

function Nav({ onNavigate }) {
  const member = useMember();
  const items = isAdmin(member) ? ADMIN_NAV : AGENT_NAV;
  return (
    <nav className="flex-1 space-y-0.5 px-3">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onNavigate}
          data-testid={`nav-${to.slice(1)}`}
          className={({ isActive }) =>
            `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors ${
              isActive ? "bg-[#E6F4F0] font-semibold text-[#084C3B]" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center gap-2 px-5 py-5 text-[15px] font-semibold">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0D7A5F] text-white"><Radio size={14} /></span>
        KoneksiWA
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
    <div className="min-h-screen bg-[#F8FAFC]">
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-slate-200 lg:block"><Sidebar /></aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-slate-200"><Sidebar onNavigate={() => setOpen(false)} /></aside>
        </div>
      )}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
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
