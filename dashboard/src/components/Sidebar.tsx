import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import type { Mode } from "../ThemeContext";
import { GITHUB_REPO_URL, JIRA_BASE_URL } from "../api/urls";
import {
  AskIcon,
  CloseIcon,
  GitHubIcon,
  GridIcon,
  JiraIcon,
  MoonIcon,
  SunIcon,
} from "./icons";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  mode: Mode;
  onToggle: () => void;
}

export function Sidebar({ isOpen, onClose, mode, onToggle }: SidebarProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeRef.current?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [isOpen, onClose]);

  return (
    <nav
      className={`sidebar${isOpen ? " sidebar--open" : ""}`}
      aria-label="Main navigation"
    >
      {/* Close button — visible on mobile only */}
      <div className="drawer-header">
        <button
          ref={closeRef}
          type="button"
          className="drawer-close"
          onClick={onClose}
          aria-label="Close navigation"
        >
          <CloseIcon />
        </button>
      </div>

      {/* Nav links */}
      <NavLink
        to="/"
        end
        className={({ isActive }) =>
          `sidebar-link${isActive ? " sidebar-link--active" : ""}`
        }
        onClick={onClose}
      >
        <GridIcon />
        <span className="sidebar-label">Dashboard</span>
      </NavLink>
      <NavLink
        to="/ask"
        className={({ isActive }) =>
          `sidebar-link${isActive ? " sidebar-link--active" : ""}`
        }
        onClick={onClose}
      >
        <AskIcon />
        <span className="sidebar-label">Ask AI</span>
      </NavLink>

      {/* Mobile-only controls — same theme state as TopBar, CSS hides on desktop */}
      <div className="drawer-controls">
        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="drawer-action-btn"
        >
          <GitHubIcon size={13} />
          GitHub
        </a>
        <a
          href={JIRA_BASE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="drawer-action-btn"
        >
          <JiraIcon size={13} />
          Jira
        </a>
        <button
          type="button"
          className="drawer-theme-btn"
          onClick={onToggle}
          aria-label={
            mode === "light" ? "Switch to dark mode" : "Switch to light mode"
          }
        >
          {mode === "light" ? <MoonIcon /> : <SunIcon />}
          {mode === "light" ? "Dark mode" : "Light mode"}
        </button>
      </div>
    </nav>
  );
}
