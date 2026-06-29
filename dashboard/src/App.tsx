import { useState } from "react";
import { BrowserRouter, Outlet, Route, Routes } from "react-router-dom";
import { ThemeContext, type Mode } from "./ThemeContext";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { AskAIPage } from "./pages/AskAIPage";
import { DashboardPage } from "./pages/DashboardPage";

interface AppLayoutProps {
  mode: Mode;
  onToggle: () => void;
}

function AppLayout({ mode, onToggle }: AppLayoutProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const closeDrawer = () => setIsDrawerOpen(false);

  return (
    <ThemeContext.Provider value={mode}>
      <TopBar
        mode={mode}
        onToggle={onToggle}
        isDrawerOpen={isDrawerOpen}
        onDrawerToggle={() => setIsDrawerOpen((prev) => !prev)}
      />
      <div className="app-shell">
        <Sidebar
          isOpen={isDrawerOpen}
          onClose={closeDrawer}
          mode={mode}
          onToggle={onToggle}
        />
        <main className="page-content">
          <Outlet />
        </main>
        <div
          className={`sidebar-scrim${isDrawerOpen ? " sidebar-scrim--visible" : ""}`}
          onClick={closeDrawer}
          aria-hidden="true"
        />
      </div>
    </ThemeContext.Provider>
  );
}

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
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout mode={mode} onToggle={handleToggle} />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/ask" element={<AskAIPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
