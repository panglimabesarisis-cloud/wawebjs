import { useState } from "react";
import { useFetch } from "@/lib/api";
import { ConversationList } from "@/components/inbox/ConversationList";
import { Thread } from "@/components/inbox/Thread";
import { Inspector } from "@/components/inbox/Inspector";

export default function Inbox() {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(null);
  const list = useFetch(`/inbox/conversations?filter=${filter}${q ? `&q=${encodeURIComponent(q)}` : ""}`, { interval: 4000 });
  const conv = useFetch(sel ? `/inbox/conversations/${sel}` : null, { interval: 3000, enabled: !!sel });
  const refresh = () => { conv.reload(); list.reload(); };
  const current = sel && conv.data?.id === sel ? conv.data : null;

  return (
    <div className="-mx-4 -my-6 sm:-mx-6 lg:-mx-8">
      <div className="grid h-[calc(100vh-57px)] grid-cols-1 bg-white lg:h-screen lg:grid-cols-[320px_1fr_280px]" data-testid="inbox-page">
        <div className={`border-r border-slate-200 ${sel ? "hidden lg:block" : ""} min-h-0`}>
          <ConversationList items={list.data} selected={sel} onSelect={setSel} filter={filter} setFilter={setFilter} q={q} setQ={setQ} />
        </div>
        <div className={`${sel ? "" : "hidden lg:flex"} min-h-0 flex-col`}>
          {current ? <Thread conv={current} onBack={() => setSel(null)} onChanged={refresh} /> : (
            <div className="flex h-full items-center justify-center text-sm text-slate-500" data-testid="inbox-no-selection">Pilih percakapan untuk mulai.</div>
          )}
        </div>
        <div className="hidden min-h-0 overflow-y-auto border-l border-slate-200 lg:block">
          {current && <Inspector conv={current} onChanged={refresh} />}
        </div>
      </div>
    </div>
  );
}
