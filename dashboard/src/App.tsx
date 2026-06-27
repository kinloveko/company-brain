import { useState } from "react";
import { ThemeContext, type Mode } from "./ThemeContext";
import { TopBar } from "./components/TopBar";
import { BrainWidget } from "./components/BrainWidget";
import { RecentPanel } from "./components/RecentPanel";
import { StatsPanel } from "./components/StatsPanel";

export function App() {
  const [mode, setMode] = useState<Mode>(() => {
    const saved = localStorage.getItem("cb-theme") as Mode | null;
    const resolved = saved ?? "light";
    document.documentElement.dataset["mode"] = resolved;
    return resolved;
  });

  const handleToggle = () => {
    setMode((prev) => {
      const next: Mode = prev === "light" ? "dark" : "light";
      document.documentElement.dataset["mode"] = next;
      localStorage.setItem("cb-theme", next);
      return next;
    });
  };

  return (
    <ThemeContext.Provider value={mode}>
      <TopBar mode={mode} onToggle={handleToggle} />
      <div className="app">
        <main>
          <BrainWidget />
          <div className="data-grid">
            <StatsPanel />
            <RecentPanel />
          </div>
        </main>
      </div>
    </ThemeContext.Provider>
  );
}
