import type { Mode } from "../ThemeContext";
import { GITHUB_REPO_URL, JIRA_BASE_URL } from "../api/urls";

function BrainIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      className="logo-icon"
    >
      <path d="M10 3a3.5 3.5 0 0 0-3.18 2.04A3 3 0 0 0 4 8a3 3 0 0 0 1.5 2.6V13a3 3 0 0 0 3 3h3a3 3 0 0 0 3-3v-2.4A3 3 0 0 0 16 8a3 3 0 0 0-2.82-2.96A3.5 3.5 0 0 0 10 3zm0 1.5a2 2 0 0 1 1.94 1.5H8.06A2 2 0 0 1 10 4.5zM7.5 7.5h5A1.5 1.5 0 0 1 14 9a1.5 1.5 0 0 1-1 1.42V13a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 7 13v-2.58A1.5 1.5 0 0 1 6 9a1.5 1.5 0 0 1 1.5-1.5z" />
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
        <a href="/" className="wordmark" aria-label="Company Brain">
          <span className="logo-badge">
            <BrainIcon />
          </span>
          <span className="wordmark-text">Company Brain</span>
          <span className="version-tag">v1</span>
        </a>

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
