import { useState, type FormEvent } from "react";

import { api, type AskResponse } from "../api.js";

export function AskBrain() {
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResponse | null>(null);

  async function onSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    const q = question.trim();
    if (!q || pending) return;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.ask(q));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="ask">
      <div className="ask-head">
        <h2 className="ask-head-title">Ask the brain</h2>
        <p className="ask-sub">
          Answers are generated only from the knowledge graph, with cited sources.
        </p>
      </div>

      <form className="ask-form" onSubmit={onSubmit}>
        <input
          className="ask-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Who reported KAN-7 and what's its current status?"
          aria-label="Question"
          disabled={pending}
        />
        <button
          className="ask-button"
          type="submit"
          disabled={pending || question.trim().length === 0}
        >
          {pending ? "Thinking…" : "Ask"}
        </button>
      </form>

      {pending && (
        <div className="ask-loading" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>
            Searching the graph and reasoning over it — this usually takes a few
            seconds.
          </span>
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {result && !pending && (
        <div className="ask-result">
          <p className="ask-answer">{result.answer}</p>
          <div className="ask-sources">
            <h3 className="ask-sources-head">Sources</h3>
            {result.sources.length === 0 ? (
              <p className="muted">No sources cited.</p>
            ) : (
              <ul className="sources-list">
                {result.sources.map((s) => (
                  <li key={s.id} className="source">
                    <span className="source-label">{s.label}</span>
                    <code className="source-id">{s.id}</code>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
