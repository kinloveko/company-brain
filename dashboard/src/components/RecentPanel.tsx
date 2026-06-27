import { useEffect, useState } from "react";
import { api } from "../api/client";
import { RecentResponseSchema, type RecentNode } from "../api/schemas";
import { PanelShell } from "./PanelShell";

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RecentPanel() {
  const [nodes, setNodes] = useState<RecentNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const raw = await api.recent(10);
        const result = RecentResponseSchema.safeParse(raw);
        if (!result.success) {
          setError("Unexpected response shape from /recent");
          return;
        }
        setNodes(result.data);
      } catch {
        setError("Failed to load recent activity");
      }
    })();
  }, []);

  return (
    <PanelShell title="Recent Activity">
      {error !== null ? (
        <p className="error">{error}</p>
      ) : nodes === null ? (
        <p className="muted">Loading…</p>
      ) : nodes.length === 0 ? (
        <p className="muted">No recent nodes.</p>
      ) : (
        <ul className="node-list">
          {nodes.map((n) => (
            <li key={n.id}>
              <div className="node-row">
                <div className="node-badges">
                  <span className="badge">{n.source}</span>
                  <span className="badge badge--type">{n.type}</span>
                </div>
                <span className="ts">{fmtDate(n.created_at)}</span>
              </div>
              <p className="node-label">{n.label}</p>
            </li>
          ))}
        </ul>
      )}
    </PanelShell>
  );
}
