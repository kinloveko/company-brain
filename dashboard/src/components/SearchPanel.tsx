import type { FormEvent } from "react";
import { useState } from "react";
import { api, BrainAiBusyError } from "../api/client";
import { SearchResponseSchema, type SearchResult } from "../api/schemas";
import { JIRA_BASE_URL, jiraBrowseUrl } from "../api/urls";
import { ExtLinkIcon } from "./icons";

function getDeepLink(r: SearchResult): string | null {
  if (r.source === "github") {
    const url = r.properties["html_url"];
    return typeof url === "string" ? url : null;
  }
  if (r.source === "jira" && JIRA_BASE_URL !== "") {
    const key = r.properties["key"];
    return typeof key === "string" ? jiraBrowseUrl(key) : null;
  }
  return null;
}

export interface SearchTabState {
  query: string;
  setQuery: (q: string) => void;
  results: SearchResult[] | null;
  error: string | null;
  loading: boolean;
  hasResults: boolean;
  handleSearch: (e: FormEvent<HTMLFormElement>) => Promise<void>;
}

export function useSearchTab(): SearchTabState {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSearch = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    setResults(null);

    try {
      const raw = await api.search(q, 5);
      const result = SearchResponseSchema.safeParse(raw);
      if (!result.success) {
        setError("Unexpected response shape from /search");
        return;
      }
      setResults(result.data);
    } catch (err: unknown) {
      setError(
        err instanceof BrainAiBusyError
          ? "Brain-AI busy — try again shortly"
          : "Search failed",
      );
    } finally {
      setLoading(false);
    }
  };

  return {
    query,
    setQuery,
    results,
    error,
    loading,
    hasResults: results !== null || error !== null || loading,
    handleSearch,
  };
}

export function SearchInput({ tab }: { tab: SearchTabState }) {
  return (
    <form onSubmit={tab.handleSearch} className="input-row">
      <input
        type="text"
        value={tab.query}
        onChange={(e) => tab.setQuery(e.target.value)}
        placeholder="Search nodes by meaning…"
        disabled={tab.loading}
      />
      <button type="submit" disabled={tab.loading || tab.query.trim() === ""}>
        {tab.loading ? "…" : "Search"}
      </button>
    </form>
  );
}

export function SearchResults({ tab }: { tab: SearchTabState }) {
  if (tab.loading) return <p className="muted">Searching…</p>;
  if (tab.error !== null) return <p className="error">{tab.error}</p>;
  if (tab.results === null) return null;
  if (tab.results.length === 0) return <p className="muted">No results.</p>;

  return (
    <ul className="result-list">
      {tab.results.map((r) => {
        const link = getDeepLink(r);
        return (
          <li key={r.id} className="result-card">
            <div className="result-header">
              <span className="badge">{r.source}</span>
              <span className="badge badge--type">{r.type}</span>
              <span className="score">{(r.score * 100).toFixed(1)}%</span>
              {link !== null && (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ext-link"
                  aria-label={`Open in ${r.source}`}
                >
                  <ExtLinkIcon />
                </a>
              )}
            </div>
            <p className="result-label">{r.label}</p>
          </li>
        );
      })}
    </ul>
  );
}
