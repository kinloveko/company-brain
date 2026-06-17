import type { Stats } from "../api.js";
import type { AsyncState } from "../useAsync.js";
import { Panel } from "./Panel.js";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
}

export function StaleItems({ state }: { state: AsyncState<Stats> }) {
  const { data, loading, error } = state;
  const items = data?.stale_items ?? [];

  return (
    <Panel title="Stale items (no update in 14 days)">
      {loading && <p className="muted">Loading…</p>}
      {error && <p className="error">{error}</p>}
      {data && items.length === 0 && (
        <p className="muted">Nothing stale — every node was updated recently. ✓</p>
      )}
      {items.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Label</th>
              <th>Last updated</th>
            </tr>
          </thead>
          <tbody>
            {items.map((n) => (
              <tr key={n.id}>
                <td>
                  <span className={`badge badge-${n.source}`}>{n.source}</span>
                </td>
                <td>{n.label}</td>
                <td className="muted nowrap">{formatDate(n.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
