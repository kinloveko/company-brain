import { RecentPanel } from "../components/RecentPanel";
import { StatsPanel } from "../components/StatsPanel";

export function DashboardPage() {
  return (
    <div className="page-content-inner">
      <div className="page-header">
        <p className="page-tagline">
          From raw issue to right owner. Automatically.
        </p>
      </div>
      <div className="data-grid">
        <StatsPanel />
        <RecentPanel />
      </div>
    </div>
  );
}
