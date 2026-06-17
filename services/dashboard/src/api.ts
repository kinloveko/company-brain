// Public base URL only — no secrets in the frontend. Override per-deployment
// with the VITE_BRAIN_AI_URL build-time env var.
const BASE_URL = (
  (import.meta.env.VITE_BRAIN_AI_URL as string | undefined) ??
  "http://localhost:8000"
).replace(/\/+$/, "");

export const JIRA_BASE_URL = (
  (import.meta.env.VITE_JIRA_BASE_URL as string | undefined) ?? ""
).replace(/\/+$/, "");

export interface TypeCount {
  type: string;
  count: number;
}

export interface SourceCount {
  source: string;
  count: number;
}

export interface StaleItem {
  id: string;
  source: string;
  type: string;
  label: string;
  updated_at: string;
}

export interface Stats {
  by_type: TypeCount[];
  by_source: SourceCount[];
  stale_items: StaleItem[];
}

export interface RecentNode {
  id: string;
  source: string;
  type: string;
  label: string;
  created_at: string;
}

export interface KeyProperties {
  status: string | null;
  priority: string | null;
  key: string | null;
  number: string | null;
}

export interface Source {
  id: string;
  label: string;
  type: string;
  source: string;
  key_properties: KeyProperties;
}

export interface AskResponse {
  answer: string;
  sources: Source[];
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, init);
  } catch {
    throw new Error(
      `Cannot reach brain-ai at ${BASE_URL}. Is the service running?`,
    );
  }
  if (!res.ok) {
    throw new Error(`Request to ${path} failed (HTTP ${res.status}).`);
  }
  return (await res.json()) as T;
}

export const api = {
  baseUrl: BASE_URL,
  getStats: (staleDays = 14): Promise<Stats> =>
    request<Stats>(`/stats?stale_days=${staleDays}`),
  getRecent: (limit = 15): Promise<RecentNode[]> =>
    request<RecentNode[]>(`/recent?limit=${limit}`),
  ask: (question: string): Promise<AskResponse> =>
    request<AskResponse>("/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question }),
    }),
};
