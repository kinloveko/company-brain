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

export function WhoKnowsContent() {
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
      setError(
        err instanceof BrainAiBusyError
          ? "Brain-AI busy — try again shortly"
          : "Query failed",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="input-row">
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Topic or problem description…"
          disabled={loading}
        />
        <button type="submit" disabled={loading || topic.trim() === ""}>
          {loading ? "…" : "Find"}
        </button>
      </form>

      {error !== null && <p className="error">{error}</p>}

      {results !== null && results.length === 0 && (
        <p className="muted">No matching experts found.</p>
      )}

      {results !== null && results.length > 0 && (
        <ol className="rank-list">
          {results.map((r, i) => {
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
      )}
    </>
  );
}
