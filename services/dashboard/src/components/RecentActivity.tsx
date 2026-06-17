import { api } from "../api.js";
import { useAsync } from "../useAsync.js";
import { Panel } from "./Panel.js";

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function RecentActivity() {
  const { data, loading, error } = useAsync(() => api.getRecent(15), []);

  return (
    <Panel title="Recent activity">
      {loading && <p className="muted">Loading…</p>}
      {error && <p className="error">{error}</p>}
      {data && data.length === 0 && <p className="muted">No nodes yet.</p>}
      {data && data.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Type</th>
              <th>Label</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {data.map((n) => (
              <tr key={n.id}>
                <td>
                  <span className={`badge badge-${n.source}`}>{n.source}</span>
                </td>
                <td className="muted">{n.type}</td>
                <td>{n.label}</td>
                <td className="muted nowrap">{formatTime(n.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
