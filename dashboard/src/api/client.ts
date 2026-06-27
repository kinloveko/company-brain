// Dev: Vite proxy routes /api/* → Lambda, so the browser never makes a
// cross-origin request. Prod: VITE_BRAIN_AI_URL is baked in at build time.
const BASE = import.meta.env.DEV
  ? "/api"
  : (import.meta.env.VITE_BRAIN_AI_URL ?? "").replace(/\/$/, "");

export class BrainAiBusyError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "BrainAiBusyError";
  }
}

export class BrainAiApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "BrainAiApiError";
  }
}

function extractDetail(body: unknown): string {
  if (
    typeof body === "object" &&
    body !== null &&
    "detail" in body &&
    typeof (body as Record<string, unknown>)["detail"] === "string"
  ) {
    return (body as Record<string, string>)["detail"];
  }
  return "service busy";
}

async function request<T>(
  path: string,
  init?: Omit<RequestInit, "headers">,
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });

  if (res.status === 503) {
    const body: unknown = await res.json().catch(() => ({}));
    throw new BrainAiBusyError(extractDetail(body));
  }

  if (!res.ok) {
    throw new BrainAiApiError(res.status, `${res.status} ${res.statusText}`);
  }

  const data: unknown = await res.json();
  return data as T;
}

export const api = {
  stats: () => request<unknown>("/stats"),

  recent: (limit = 10) => request<unknown>(`/recent?limit=${limit}`),

  search: (query: string, topK = 5) =>
    request<unknown>("/search", {
      method: "POST",
      body: JSON.stringify({ query, top_k: topK }),
    }),

  whoKnows: (topic: string, limit = 5) =>
    request<unknown>("/who-knows", {
      method: "POST",
      body: JSON.stringify({ topic, limit }),
    }),

  ask: (question: string, topK = 5) =>
    request<unknown>("/ask", {
      method: "POST",
      body: JSON.stringify({ question, top_k: topK }),
    }),
};
