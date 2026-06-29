import type { FormEvent } from "react";
import { useState } from "react";
import { api, BrainAiBusyError } from "../api/client";
import { WhoKnowsResponseSchema, type PersonRank } from "../api/schemas";
import { ExtLinkIcon } from "./icons";

function getPersonLink(person: PersonRank["person"]): string | null {
  if (person.source === "github") {
    return `https://github.com/${person.label}`;
  }
  return null;
}

export interface WhoKnowsTabState {
  topic: string;
  setTopic: (t: string) => void;
  results: PersonRank[] | null;
  error: string | null;
  loading: boolean;
  hasResults: boolean;
  handleSubmit: (e: FormEvent<HTMLFormElement>) => Promise<void>;
}

export function useWhoKnowsTab(): WhoKnowsTabState {
  const [topic, setTopic] = useState("");
  const [results, setResults] = useState<PersonRank[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const t = topic.trim();
    if (!t) return;

    setLoading(true);
    setError(null);
    setResults(null);

    try {
      const raw = await api.whoKnows(t, 5);
      const result = WhoKnowsResponseSchema.safeParse(raw);
      if (!result.success) {
        setError("Unexpected response shape from /who-knows");
        return;
      }
      setResults(result.data);
    } catch (err: unknown) {
      if (err instanceof BrainAiBusyError) {
        setError("Brain-AI busy — try again shortly");
      } else {
        setResults([]);
      }
    } finally {
      setLoading(false);
    }
  };

  return {
    topic,
    setTopic,
    results,
    error,
    loading,
    hasResults: results !== null || error !== null || loading,
    handleSubmit,
  };
}

export function WhoKnowsInput({ tab }: { tab: WhoKnowsTabState }) {
  return (
    <form onSubmit={tab.handleSubmit} className="input-row">
      <input
        type="text"
        value={tab.topic}
        onChange={(e) => tab.setTopic(e.target.value)}
        placeholder="Topic or problem description…"
        disabled={tab.loading}
      />
      <button type="submit" disabled={tab.loading || tab.topic.trim() === ""}>
        {tab.loading ? "…" : "Find"}
      </button>
    </form>
  );
}

export function WhoKnowsResults({ tab }: { tab: WhoKnowsTabState }) {
  if (tab.loading) return <p className="muted">Looking up experts…</p>;
  if (tab.error !== null) return <p className="error">{tab.error}</p>;
  if (tab.results === null) return null;
  if (tab.results.length === 0) return <p className="muted">No matching experts found.</p>;

  return (
    <ol className="rank-list">
      {tab.results.map((r, i) => {
        const personLink = getPersonLink(r.person);
        return (
          <li key={r.person.id} className="rank-item">
            <span className="rank-num">{i + 1}</span>
            <div className="rank-body">
              <div className="rank-header">
                <span className="rank-name">{r.person.label}</span>
                {personLink !== null && (
                  <a
                    href={personLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ext-link"
                    aria-label={`Open ${r.person.label} on GitHub`}
                  >
                    <ExtLinkIcon />
                  </a>
                )}
                <span className="score">{r.score.toFixed(3)}</span>
              </div>
              <p className="via">via: {r.via.join(", ")}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
