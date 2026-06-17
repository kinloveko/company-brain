import { api } from "./api.js";
import { AskBrain } from "./components/AskBrain.js";
import { RecentActivity } from "./components/RecentActivity.js";
import { StaleItems } from "./components/StaleItems.js";
import { StatsPanel } from "./components/StatsPanel.js";
import { useAsync } from "./useAsync.js";

export function App() {
  // Fetch /stats once and share it between the stats charts and the stale panel
  // so the dashboard makes one request, not two.
  const stats = useAsync(() => api.getStats(14), []);

  return (
    <div className="app">
      <header className="header">
        <h1 className="header-brand">
          Company Brain<span className="header-brand-accent">.</span>
        </h1>
        <span className="header-subtitle">knowledge graph dashboard</span>
      </header>

      <main className="layout">
        <AskBrain />
        <div className="grid">
          <StatsPanel state={stats} />
          <RecentActivity />
          <StaleItems state={stats} />
        </div>
      </main>
    </div>
  );
}
