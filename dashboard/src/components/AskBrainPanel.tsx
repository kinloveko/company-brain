import type { FormEvent } from "react";
import { useState } from "react";
import { api, BrainAiBusyError } from "../api/client";
import {
  AskResponseSchema,
  type AskResponse,
  type SourceCitation,
} from "../api/schemas";
import { JIRA_BASE_URL, jiraBrowseUrl } from "../api/urls";
import { ExtLinkIcon } from "./icons";

function buildPills(kp: SourceCitation["key_properties"]): string[] {
  const pills: string[] = [];
  if (kp.key !== null) pills.push(kp.key);
  else if (kp.number !== null) pills.push(`#${kp.number}`);
  if (kp.status !== null) pills.push(kp.status);
  if (kp.priority !== null) pills.push(kp.priority);
  return pills;
}

function getCitationLink(s: SourceCitation): string | null {
  if (s.source === "jira" && s.key_properties.key !== null && JIRA_BASE_URL !== "") {
    return jiraBrowseUrl(s.key_properties.key);
  }
  return null;
}

function SourceCard({ s }: { s: SourceCitation }) {
  const pills = buildPills(s.key_properties);
  const link = getCitationLink(s);
  return (
    <li className="source-card">
      <div className="source-header">
        <span className="badge">{s.source}</span>
        <span className="badge badge--type">{s.type}</span>
        <span className="source-label">{s.label}</span>
        {link !== null && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="ext-link"
            aria-label="Open in Jira"
          >
            <ExtLinkIcon />
          </a>
        )}
      </div>
      {pills.length > 0 && (
        <div className="source-pills">
          {pills.map((p) => (
            <span key={p} className="source-pill">
              {p}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

export function AskBrainContent() {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const raw = await api.ask(q);
      const parsed = AskResponseSchema.safeParse(raw);
      if (!parsed.success) {
        setError("Unexpected response shape from /ask");
        return;
      }
      setResult(parsed.data);
    } catch (err: unknown) {
      setError(
        err instanceof BrainAiBusyError
          ? "Brain-AI busy (LLM or embedder overloaded) — try again"
          : "Request failed",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="ask-form">
        <textarea
          className="ask-textarea"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question about your GitHub and Jira data…"
          rows={3}
          disabled={loading}
        />
        <button
          type="submit"
          className="ask-submit"
          disabled={loading || question.trim() === ""}
        >
          {loading ? "Thinking…" : "Ask"}
        </button>
      </form>

      {error !== null && <p className="error">{error}</p>}

      {result !== null && (
        <div className="ask-result">
          <p className="ask-answer">{result.answer}</p>
          {result.sources.length > 0 && (
            <div className="ask-sources">
              <h4>Sources</h4>
              <ul className="source-list">
                {result.sources.map((s) => (
                  <SourceCard key={s.id} s={s} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  );
}
