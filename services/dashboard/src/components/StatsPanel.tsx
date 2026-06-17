import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { Stats } from "../api.js";
import type { AsyncState } from "../useAsync.js";
import { Panel } from "./Panel.js";

interface Datum {
  name: string;
  count: number;
}

function Chart({ title, data }: { title: string; data: Datum[] }) {
  return (
    <div className="chart">
      <h3 className="chart-title">{title}</h3>
      {data.length === 0 ? (
        <p className="muted">No data.</p>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={data} margin={{ top: 4, right: 8, bottom: 4, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis dataKey="name" fontSize={11} tick={{ fill: "#8a93a3" }} />
            <YAxis allowDecimals={false} fontSize={11} tick={{ fill: "#8a93a3" }} />
            <Tooltip
              contentStyle={{
                background: "#0b0e14",
                border: "1px solid rgba(255,255,255,0.07)",
                borderRadius: 6,
                color: "#edeff2",
                fontSize: 12,
              }}
              cursor={{ fill: "rgba(79,209,197,0.06)" }}
            />
            <Bar dataKey="count" fill="#4fd1c5" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export function StatsPanel({ state }: { state: AsyncState<Stats> }) {
  const { data, loading, error } = state;
  return (
    <Panel title="Nodes by type & source">
      {loading && <p className="muted">Loading…</p>}
      {error && <p className="error">{error}</p>}
      {data && (
        <div className="charts">
          <Chart
            title="By type"
            data={data.by_type.map((d) => ({ name: d.type, count: d.count }))}
          />
          <Chart
            title="By source"
            data={data.by_source.map((d) => ({ name: d.source, count: d.count }))}
          />
        </div>
      )}
    </Panel>
  );
}
