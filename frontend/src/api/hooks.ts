import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import { scopeParams, useUI } from "@/store/ui";

export type Row = Record<string, any>;
export type Kpi = { label: string; value: string | number; note?: string; bad?: boolean };

/** GET with the global scope filters added (unless scoped=false). */
export function useApi<T = any>(url: string | null, params: Record<string, any> = {}, opts: { scoped?: boolean; enabled?: boolean } = {}) {
  const filters = useUI((s) => s.filters);
  const scoped = opts.scoped !== false;
  const p = { ...(scoped ? scopeParams(filters) : {}), ...params };
  return useQuery<T>({
    queryKey: [url, p],
    queryFn: async () => (await api.get(url as string, { params: p })).data,
    enabled: !!url && opts.enabled !== false,
  });
}

/** Lists: unwraps DRF pagination and asks for a large page. */
export function useList(url: string | null, params: Record<string, any> = {}, opts: { scoped?: boolean } = {}) {
  const q = useApi<any>(url, { page_size: 1000, ...params }, opts);
  const rows: Row[] = Array.isArray(q.data) ? q.data : q.data?.results ?? [];
  return { ...q, rows, count: Array.isArray(q.data) ? q.data.length : q.data?.count ?? rows.length };
}

/** POST/PATCH/DELETE then refresh everything (data on this platform is small). */
export function useAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ url, method = "post", data }: { url: string; method?: "post" | "patch" | "put" | "delete"; data?: any }) =>
      (await api.request({ url, method, data })).data,
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => (await api.get("/accounts/me/")).data as {
      username: string;
      role: string;
      first_name: string;
      scope_province_code: string | null;
      can_read: string[];
      can_write: string[];
    },
    retry: false,
    staleTime: 5 * 60_000,
  });
}
