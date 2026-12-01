import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { useAuth } from "@clerk/react";

export const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export function useApi() {
  const { getToken } = useAuth();
  return useMemo(() => {
    const inst = axios.create({ baseURL: API });
    inst.interceptors.request.use(async (cfg) => {
      const t = await getToken();
      if (t) cfg.headers.Authorization = `Bearer ${t}`;
      return cfg;
    });
    return inst;
  }, [getToken]);
}

// Fetch + optional polling; returns { data, error, loading, reload }
export function useFetch(path, { interval = 0, enabled = true } = {}) {
  const api = useApi();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);

  const reload = useCallback(async () => {
    if (!path || !enabled) return;
    try {
      const r = await api.get(path);
      if (alive.current) { setData(r.data); setError(null); }
    } catch (e) {
      if (alive.current) setError(errMsg(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [api, path, enabled]);

  useEffect(() => {
    alive.current = true;
    reload();
    let id;
    if (interval) id = setInterval(reload, interval);
    return () => { alive.current = false; if (id) clearInterval(id); };
  }, [reload, interval]);

  return { data, error, loading, reload, setData };
}

export function errMsg(e) {
  const d = e?.response?.data?.detail;
  if (!d) return e?.message || "Terjadi kesalahan";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => x.msg).join(", ");
  return d.message || JSON.stringify(d);
}

const dtf = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const tf = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });

export const fmtTime = (iso) => (iso ? dtf.format(new Date(iso)) : "-");
export const fmtClock = (iso) => (iso ? tf.format(new Date(iso)) : "");

export function fmtAgo(iso) {
  if (!iso) return "belum pernah";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.max(s, 0)} dtk lalu`;
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
}

export const fmtPhone = (p) => (p && /^\d+$/.test(p) ? `+${p}` : p || "-");
