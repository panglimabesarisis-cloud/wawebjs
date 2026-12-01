import { useState } from "react";
import { toast } from "sonner";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { useMember, isAdmin } from "@/components/MemberProvider";
import { ChatList } from "@/components/inbox/ChatList";
import { Thread } from "@/components/inbox/Thread";
import { Inspector } from "@/components/inbox/Inspector";

export default function Inbox() {
  const api = useApi();
  const admin = isAdmin(useMember());
  const [mode, setMode] = useState("all");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(null);
  const [checked, setChecked] = useState([]);
  const list = useFetch(`/inbox/conversations?filter=${filter}&mode=${mode}${q ? `&q=${encodeURIComponent(q)}` : ""}`, { interval: 4000 });
  const conv = useFetch(sel ? `/inbox/conversations/${sel}` : null, { interval: 3000, enabled: !!sel });
  const refresh = () => { conv.reload(); list.reload(); };
  const current = sel && conv.data?.id === sel ? conv.data : null;
  const remove = async (ids) => {
    if (!window.confirm(`Hapus ${ids.length} percakapan beserta pesannya?`)) return;
    try {
      await api.post("/inbox/conversations/delete", { ids });
      if (ids.includes(sel)) setSel(null);
      setChecked([]);
      list.reload();
      toast.success("Percakapan dihapus");
    } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="grid h-[calc(100vh-110px)] grid-cols-1 gap-4 lg:h-[calc(100vh-48px)] lg:grid-cols-[360px_1fr] 2xl:grid-cols-[360px_1fr_280px]" data-testid="inbox-page">
      <div className={`${sel ? "hidden lg:block" : ""} min-h-0 overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        <ChatList items={list.data} selected={sel} onSelect={setSel} mode={mode} setMode={setMode} filter={filter} setFilter={setFilter}
          q={q} setQ={setQ} checked={checked} setChecked={setChecked} onDelete={() => remove(checked)} canDelete={admin} />
      </div>
      <div className={`${sel ? "flex" : "hidden lg:flex"} min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        {current ? <Thread conv={current} onBack={() => setSel(null)} onChanged={refresh} onDelete={admin ? () => remove([current.id]) : null} /> : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500" data-testid="inbox-no-selection">Pilih percakapan untuk mulai.</div>
        )}
      </div>
      <div className="hidden min-h-0 overflow-y-auto rounded-2xl border border-slate-200 bg-white 2xl:block">
        {current && <Inspector conv={current} onChanged={refresh} />}
      </div>
    </div>
  );
}
