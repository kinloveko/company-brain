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

export function SearchContent() {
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

  return (
    <>
      <form onSubmit={handleSearch} className="input-row">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search nodes by meaning…"
          disabled={loading}
        />
        <button type="submit" disabled={loading || query.trim() === ""}>
          {loading ? "…" : "Search"}
        </button>
      </form>

      {error !== null && <p className="error">{error}</p>}

      {results !== null && results.length === 0 && (
        <p className="muted">No results.</p>
      )}

      {results !== null && results.length > 0 && (
        <ul className="result-list">
          {results.map((r) => {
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
      )}
    </>
  );
}
