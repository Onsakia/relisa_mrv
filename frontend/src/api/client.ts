import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

const BASE = import.meta.env.VITE_API_URL || "/api";
const ACCESS = "relisa-access";
const REFRESH = "relisa-refresh";

export const api = axios.create({ baseURL: BASE });

export const tokens = {
  get access() {
    return localStorage.getItem(ACCESS);
  },
  get refresh() {
    return localStorage.getItem(REFRESH);
  },
  set(access: string, refresh?: string) {
    localStorage.setItem(ACCESS, access);
    if (refresh) localStorage.setItem(REFRESH, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
  },
};

api.interceptors.request.use((cfg) => {
  const t = tokens.access;
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

let refreshing: Promise<string | null> | null = null;

api.interceptors.response.use(
  (r) => r,
  async (err: AxiosError) => {
    const cfg = err.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (err.response?.status === 401 && cfg && !cfg._retry && tokens.refresh) {
      cfg._retry = true;
      refreshing =
        refreshing ||
        axios
          .post(`${BASE}/auth/refresh/`, { refresh: tokens.refresh })
          .then((r) => {
            tokens.set(r.data.access);
            return r.data.access as string;
          })
          .catch(() => {
            tokens.clear();
            return null;
          })
          .finally(() => {
            refreshing = null;
          });
      const t = await refreshing;
      if (t) {
        cfg.headers.Authorization = `Bearer ${t}`;
        return api(cfg);
      }
      window.location.assign("/login");
    }
    return Promise.reject(err);
  },
);

export async function login(username: string, password: string) {
  const r = await axios.post(`${BASE}/auth/token/`, { username, password });
  tokens.set(r.data.access, r.data.refresh);
}

export function logout() {
  tokens.clear();
  window.location.assign("/login");
}

/** Turn a DRF error into one readable sentence. */
export function errorText(e: unknown): string {
  const ax = e as AxiosError<unknown>;
  const raw = ax?.response?.data;
  if (!raw) return ax?.message || "Something went wrong.";
  if (typeof raw === "string") return raw.slice(0, 200);
  const d = raw as Record<string, unknown>;
  if (typeof d.detail === "string") return d.detail;
  return Object.entries(d)
    .map(([k, v]) => `${k === "non_field_errors" ? "" : k + ": "}${Array.isArray(v) ? v.join(" ") : String(v)}`)
    .join(" · ");
}

export function downloadUrl(path: string, params: Record<string, string> = {}) {
  const q = new URLSearchParams(params).toString();
  return `${BASE}${path}${q ? `?${q}` : ""}`;
}

/** Fetch a protected file with the token and save it in the browser. */
export async function downloadFile(path: string, filename: string, params: Record<string, string> = {}) {
  const r = await api.get(path, { params, responseType: "blob" });
  const url = URL.createObjectURL(r.data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
