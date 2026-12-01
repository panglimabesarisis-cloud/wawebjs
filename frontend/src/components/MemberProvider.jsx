import { createContext, useContext } from "react";
import { useFetch } from "@/lib/api";

const MemberCtx = createContext(null);

export function MemberProvider({ children }) {
  const { data, error, loading } = useFetch("/me");
  if (loading) return <div className="p-10 text-sm text-slate-500" data-testid="member-loading">Memuat akun…</div>;
  if (error) return <div className="p-10 text-sm text-red-700" data-testid="member-error">Gagal memuat akun: {error}</div>;
  return <MemberCtx.Provider value={data}>{children}</MemberCtx.Provider>;
}

export const useMember = () => useContext(MemberCtx);
export const isAdmin = (m) => m?.role === "master_admin";
