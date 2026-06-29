import { Link } from "react-router-dom";
import type { Mode } from "../ThemeContext";
import { GITHUB_REPO_URL, JIRA_BASE_URL } from "../api/urls";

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

function GitHubIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      width="14"
      height="14"
    >
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function JiraIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      width="14"
      height="14"
    >
      <path d="M8 1 3 6l2 2 3-3 3 3 2-2L8 1zM5 8 3 10l5 5 5-5-2-2-3 3-3-3z" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
      width="15"
      height="15"
    >
      <circle cx="8" cy="8" r="2.5" />
      <path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3.1 3.1l1.1 1.1M11.8 11.8l1.1 1.1M11.8 3.1l-1.1 1.1M3.1 11.8l1.1 1.1" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      width="15"
      height="15"
    >
      <path d="M6 1.5A6.5 6.5 0 1 0 14.5 10 5 5 0 0 1 6 1.5z" />
    </svg>
  );
}

interface TopBarProps {
  mode: Mode;
  onToggle: () => void;
}

export function TopBar({ mode, onToggle }: TopBarProps) {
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
        </nav>
      </div>
    </div>
  );
}
