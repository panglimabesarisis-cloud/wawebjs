import { toast } from "sonner";
import { useApi, useFetch, errMsg, fmtTime } from "@/lib/api";
import { PageHeader, Panel, Empty } from "@/components/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const LABEL = { master_admin: "Master Admin", agent: "Agen", pending: "Menunggu (tanpa akses)" };

export default function Users() {
  const api = useApi();
  const { data, reload } = useFetch("/users");
  const change = async (u, role) => {
    try { await api.patch(`/users/${u.user_id}/role`, { role }); toast.success("Role diubah"); reload(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div>
      <PageHeader title="Pengguna" subtitle="Pengguna baru mendaftar sendiri lalu menunggu persetujuan. Jadikan Agen agar bisa membuka Inbox." />
      <Panel testId="users-table">
        {!data?.users?.length ? <Empty>Belum ada pengguna.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-4 py-2">Nama</th><th className="px-4 py-2">Email</th><th className="px-4 py-2">Terdaftar</th><th className="px-4 py-2">Role</th></tr></thead>
              <tbody>{data.users.map((u) => (
                <tr key={u.user_id} className="border-t border-slate-100" data-testid={`user-row-${u.user_id}`}>
                  <td className="px-4 py-2.5 font-medium">{u.name || "-"}</td>
                  <td className="px-4 py-2.5">{u.email || "-"}</td>
                  <td className="tnum px-4 py-2.5 text-xs text-slate-500">{fmtTime(u.created_at)}</td>
                  <td className="px-4 py-2.5">
                    <Select value={u.role} onValueChange={(v) => change(u, v)}>
                      <SelectTrigger className="w-56" data-testid={`user-role-select-${u.user_id}`}><SelectValue /></SelectTrigger>
                      <SelectContent>{data.roles.map((r) => <SelectItem key={r} value={r}>{LABEL[r] || r}</SelectItem>)}</SelectContent>
                    </Select>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
