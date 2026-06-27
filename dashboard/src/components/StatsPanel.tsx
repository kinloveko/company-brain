import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, BrainAiBusyError } from "../api/client";
import { StatsResponseSchema, type StatsResponse } from "../api/schemas";
import { useMode } from "../ThemeContext";
import { PanelShell } from "./PanelShell";

export function StatsPanel() {
  const mode = useMode();
  const [data, setData] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const raw = await api.stats();
        const result = StatsResponseSchema.safeParse(raw);
        if (!result.success) {
          setError("Unexpected response shape from /stats");
          return;
        }
        setData(result.data);
      } catch (err: unknown) {
        setError(
          err instanceof BrainAiBusyError
            ? "Brain-AI busy — try refreshing"
            : "Failed to load stats",
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const isDark = mode === "dark";
  const gridColor = isDark ? "#2A332B" : "#E3E7E1";
  const axisColor = isDark ? "#8A9E8A" : "#8D9A8C";
  const tooltipBg = isDark ? "#171D18" : "#FFFFFF";
  const tooltipBorder = isDark ? "#2A332B" : "#E3E7E1";
  const tooltipLabel = isDark ? "#E8F0E8" : "#1A1C1A";

  const totalNodes =
    data?.by_type.reduce((sum, t) => sum + t.count, 0) ?? 0;

  if (loading) {
    return (
      <PanelShell title="Graph Stats">
        <p className="muted">Loading…</p>
      </PanelShell>
    );
  }

  if (error !== null) {
    return (
      <PanelShell title="Graph Stats">
        <p className="error">{error}</p>
      </PanelShell>
    );
  }

  if (data === null) return null;

  return (
    <PanelShell title="Graph Stats">
      <p className="stat-headline">
        {totalNodes} nodes &middot; {data.stale_items.length} stale
      </p>

      <h4>By type</h4>
      <ResponsiveContainer width="100%" height={160}>
        <BarChart
          data={data.by_type}
          margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis
            dataKey="type"
            tick={{ fontSize: 11, fill: axisColor, fontFamily: "Space Grotesk" }}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: axisColor, fontFamily: "JetBrains Mono" }}
          />
          <Tooltip
            contentStyle={{
              background: tooltipBg,
              border: `1px solid ${tooltipBorder}`,
              borderRadius: 5,
            }}
            labelStyle={{ color: tooltipLabel, fontFamily: "Space Grotesk" }}
            itemStyle={{ color: "#1D9E75" }}
          />
          <Bar dataKey="count" fill="#1D9E75" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>

      <h4>By source</h4>
      <ResponsiveContainer width="100%" height={120}>
        <BarChart
          data={data.by_source}
          margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis
            dataKey="source"
            tick={{ fontSize: 11, fill: axisColor, fontFamily: "Space Grotesk" }}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: axisColor, fontFamily: "JetBrains Mono" }}
          />
          <Tooltip
            contentStyle={{
              background: tooltipBg,
              border: `1px solid ${tooltipBorder}`,
              borderRadius: 5,
            }}
            labelStyle={{ color: tooltipLabel, fontFamily: "Space Grotesk" }}
            itemStyle={{ color: "#1D9E75" }}
          />
          <Bar dataKey="count" fill="#1D9E75" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </PanelShell>
  );
}
