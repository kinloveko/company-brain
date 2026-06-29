import { Link } from "react-router-dom";
import type { Mode } from "../ThemeContext";
import { GITHUB_REPO_URL, JIRA_BASE_URL } from "../api/urls";
import { GitHubIcon, JiraIcon, MoonIcon, SunIcon } from "./icons";

function GraphNodeIcon() {
  return (
    <svg
      viewBox="0 0 32 20"
      width="32"
      height="20"
      fill="none"
      aria-hidden="true"
      className="graph-icon"
    >
      <polyline
        points="2,17 9,11 17,14 28,3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="2" cy="17" r="2" fill="currentColor" />
      <circle cx="9" cy="11" r="2" fill="currentColor" />
      <circle cx="17" cy="14" r="2" fill="currentColor" />
      <circle cx="28" cy="3" r="2" fill="currentColor" />
    </svg>
  );
}

function HamburgerIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
      width="16"
      height="16"
    >
      <path d="M2 4h12M2 8h12M2 12h12" />
    </svg>
  );
}

interface TopBarProps {
  mode: Mode;
  onToggle: () => void;
  isDrawerOpen: boolean;
  onDrawerToggle: () => void;
}

export function TopBar({ mode, onToggle, isDrawerOpen, onDrawerToggle }: TopBarProps) {
  return (
    <div className="top-bar">
      <div className="top-bar-inner">
        <Link to="/" className="wordmark" aria-label="CompanyBrain home">
          <GraphNodeIcon />
          <span className="wordmark-text">
            <span className="wordmark-company">Company</span>
            <span className="wordmark-brain">Brain</span>
          </span>
        </Link>

        <nav className="top-bar-actions" aria-label="External links and settings">
          {/* Desktop-only controls */}
          <div className="top-bar-desktop-controls">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="action-btn"
            >
              <GitHubIcon />
              GitHub
            </a>
            <a
              href={JIRA_BASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="action-btn"
            >
              <JiraIcon />
              Jira
            </a>
            <button
              type="button"
              className="theme-toggle"
              onClick={onToggle}
              aria-label={
                mode === "light" ? "Switch to dark mode" : "Switch to light mode"
              }
            >
              {mode === "light" ? <MoonIcon /> : <SunIcon />}
            </button>
          </div>

          {/* Mobile-only hamburger */}
          <button
            type="button"
            className="hamburger-btn"
            onClick={onDrawerToggle}
            aria-label={isDrawerOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={isDrawerOpen}
          >
            <HamburgerIcon />
          </button>
        </nav>
      </div>
    </div>
  );
}
