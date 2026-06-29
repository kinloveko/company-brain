import type { FormEvent } from "react";
import { useState } from "react";
import Markdown from "react-markdown";
import { api, BrainAiBusyError } from "../api/client";
import {
  AskResponseSchema,
  type AskResponse,
  type SourceCitation,
} from "../api/schemas";
import { JIRA_BASE_URL, jiraBrowseUrl } from "../api/urls";
import { ExtLinkIcon } from "./icons";

// "who" matched as whole word to avoid false positives ("whole", "whom", etc.)
const WHO_WORD_RE = /\bwho\b/i;
const PEOPLE_KEYWORDS = [
  "assignee",
  "assign",
  "best person",
  "owner",
  "responsible",
] as const;

function isPeopleQuery(q: string): boolean {
  if (WHO_WORD_RE.test(q)) return true;
  const lower = q.toLowerCase();
  return PEOPLE_KEYWORDS.some((kw) => lower.includes(kw));
}

function getCitationLink(s: SourceCitation): string | null {
  if (s.source === "jira" && s.key_properties.key !== null && JIRA_BASE_URL !== "") {
    return jiraBrowseUrl(s.key_properties.key);
  }
  return null;
}

function SourceCard({ s }: { s: SourceCitation }) {
  const { key, number, status, priority } = s.key_properties;
  const identifier = key ?? (number !== null ? `#${number}` : null);
  const link = getCitationLink(s);
  const isDone = status !== null && status.toLowerCase() === "done";

  return (
    <li className="source-card">
      <div className="source-card-top">
        {identifier !== null && (
          <span className="source-key">{identifier}</span>
        )}
        {link !== null && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="ext-link source-ext-link"
            aria-label="Open in Jira"
          >
            <ExtLinkIcon />
          </a>
        )}
      </div>
      <p className="source-label">{s.label}</p>
      <div className="source-meta">
        <span className="source-badge">{s.source}</span>
        <span className="source-badge">{s.type}</span>
        {status !== null && (
          <span className={`source-status${isDone ? " source-status--done" : ""}`}>
            {status}
          </span>
        )}
        {priority !== null && (
          <span className="source-priority">{priority}</span>
        )}
      </div>
    </li>
  );
}

function SourceSection({ label, sources }: { label: string; sources: SourceCitation[] }) {
  if (sources.length === 0) return null;
  return (
    <div className="ask-sources-section">
      <h4>{label}</h4>
      <ul className="source-list">
        {sources.map((s) => (
          <SourceCard key={s.id} s={s} />
        ))}
      </ul>
    </div>
  );
}

function renderSources(sources: AskResponse["sources"], submittedQuestion: string) {
  if (sources.length === 0) return null;

  const showPersons = isPeopleQuery(submittedQuestion);
  const persons = sources.filter((s) => s.type.toLowerCase() === "person");
  const tickets = sources.filter((s) => s.type.toLowerCase() !== "person");

  return (
    <div className="ask-sources">
      {showPersons ? (
        <>
          <SourceSection label="Sources" sources={tickets} />
          <SourceSection label="People" sources={persons} />
        </>
      ) : tickets.length > 0 ? (
        <SourceSection label="Sources" sources={tickets} />
      ) : (
        <p className="muted">No issue sources found.</p>
      )}
    </div>
  );
}

export interface AskTabState {
  question: string;
  setQuestion: (q: string) => void;
  submittedQuestion: string;
  result: AskResponse | null;
  error: string | null;
  loading: boolean;
  hasResults: boolean;
  handleSubmit: (e: FormEvent<HTMLFormElement>) => Promise<void>;
}

export function useAskTab(): AskTabState {
  const [question, setQuestion] = useState("");
  const [submittedQuestion, setSubmittedQuestion] = useState("");
  const [result, setResult] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;

    setSubmittedQuestion(q);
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

  return {
    question,
    setQuestion,
    submittedQuestion,
    result,
    error,
    loading,
    hasResults: result !== null || error !== null || loading,
    handleSubmit,
  };
}

export function AskInput({ tab }: { tab: AskTabState }) {
  return (
    <form onSubmit={tab.handleSubmit} className="ask-form">
      <textarea
        className="ask-textarea"
        value={tab.question}
        onChange={(e) => tab.setQuestion(e.target.value)}
        placeholder="Ask a question about your GitHub and Jira data…"
        rows={3}
        disabled={tab.loading}
      />
      <button
        type="submit"
        className="ask-submit"
        disabled={tab.loading || tab.question.trim() === ""}
      >
        {tab.loading ? "Thinking…" : "Ask"}
      </button>
    </form>
  );
}

export function AskResults({ tab }: { tab: AskTabState }) {
  if (tab.loading) return <p className="muted">Thinking…</p>;
  if (tab.error !== null) return <p className="error">{tab.error}</p>;
  if (tab.result === null) return null;

  return (
    <div className="ask-result">
      <div className="ask-answer-block">
        <h4 className="answer-label">Answer</h4>
        <div className="ask-answer">
          <Markdown>{tab.result.answer}</Markdown>
        </div>
      </div>
      {renderSources(tab.result.sources, tab.submittedQuestion)}
    </div>
  );
}
