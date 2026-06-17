import { useState, type FormEvent } from "react";

import { api, JIRA_BASE_URL, type AskResponse, type Source } from "../api.js";

// ── inline markdown renderer ──────────────────────────────────────────────────
// Escapes HTML first so no raw LLM output reaches the DOM as markup.
// Then applies: **bold**, unordered lists (- item), paragraph breaks.

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applyInline(s: string): string {
  return s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function renderMarkdown(text: string): string {
  const blocks = escapeHtml(text).split(/\n{2,}/);
  return blocks
    .map((block) => {
      const lines = block.split("\n");
      const listLines = lines.filter((l) => /^- /.test(l));
      if (listLines.length === lines.length) {
        const items = lines
          .map((l) => `<li>${applyInline(l.replace(/^- /, ""))}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }
      return `<p>${applyInline(lines.join("<br/>"))}</p>`;
    })
    .join("");
}

// ── citation helpers ──────────────────────────────────────────────────────────

function statusPillClass(status: string): string {
  const s = status.toLowerCase();
  if (s === "done" || s === "closed" || s === "merged") return "pill--done";
  if (s.includes("progress")) return "pill--in-progress";
  return "pill--todo";
}

function CitationChip({ s }: { s: Source }) {
  const kp = s.key_properties;
  const href =
    s.source === "jira" && kp.key && JIRA_BASE_URL
      ? `${JIRA_BASE_URL}/browse/${kp.key}`
      : null;

  const inner = (
    <>
      <span className={`source-dot source-dot--${s.source}`} aria-hidden="true" />
      <span className="citation-label">{s.label}</span>
      {kp.key && <code className="citation-key">{kp.key}</code>}
      {kp.status && (
        <span className={`pill ${statusPillClass(kp.status)}`}>{kp.status}</span>
      )}
    </>
  );

  return (
    <li>
      {href ? (
        <a
          className="citation-chip citation-chip--link"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {inner}
        </a>
      ) : (
        <div className="citation-chip">{inner}</div>
      )}
    </li>
  );
}

// ── component ─────────────────────────────────────────────────────────────────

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
          {error.includes("503")
            ? "The AI is busy right now — wait a moment and try again."
            : error.includes("Cannot reach")
            ? "Can't reach the brain-ai service. Is it running on :8000?"
            : error}
        </p>
      )}

      {result && !pending && (
        <div className="ask-result">
          <div
            className="ask-answer"
            // Safe: HTML-escaped before pattern substitution; only <p><ul><li><strong><br/> generated
            dangerouslySetInnerHTML={{ __html: renderMarkdown(result.answer) }}
          />
          <div className="ask-sources">
            <h3 className="ask-sources-head">Sources</h3>
            {result.sources.length === 0 ? (
              <p className="muted">No graph nodes were cited for this answer.</p>
            ) : (
              <ul className="sources-list">
                {result.sources.map((s) => (
                  <CitationChip key={s.id} s={s} />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
