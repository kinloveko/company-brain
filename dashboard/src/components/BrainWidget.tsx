import type { KeyboardEvent } from "react";
import { useState } from "react";
import { useAskTab, AskInput, AskResults } from "./AskBrainPanel";
import { useSearchTab, SearchInput, SearchResults } from "./SearchPanel";
import { useWhoKnowsTab, WhoKnowsInput, WhoKnowsResults } from "./WhoKnowsPanel";

type TabId = "search" | "whoknows" | "ask";

const TABS: { id: TabId; label: string }[] = [
  { id: "search", label: "Search" },
  { id: "whoknows", label: "Who Knows" },
  { id: "ask", label: "Ask" },
];

export function BrainWidget() {
  const [activeTab, setActiveTab] = useState<TabId>("search");

  // All three hooks called unconditionally — state persists across tab switches
  const search = useSearchTab();
  const whoKnows = useWhoKnowsTab();
  const ask = useAskTab();

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, id: TabId) => {
    const idx = TABS.findIndex((t) => t.id === id);
    let nextId: TabId | null = null;

    if (e.key === "ArrowRight") {
      const next = TABS[(idx + 1) % TABS.length];
      nextId = next?.id ?? null;
    } else if (e.key === "ArrowLeft") {
      const next = TABS[(idx + TABS.length - 1) % TABS.length];
      nextId = next?.id ?? null;
    }

    if (nextId !== null) {
      e.preventDefault();
      setActiveTab(nextId);
      document.getElementById(`tab-${nextId}`)?.focus();
    }
  };

  const inputNode =
    activeTab === "search" ? <SearchInput tab={search} />
    : activeTab === "whoknows" ? <WhoKnowsInput tab={whoKnows} />
    : <AskInput tab={ask} />;

  const resultsNode =
    activeTab === "search" ? <SearchResults tab={search} />
    : activeTab === "whoknows" ? <WhoKnowsResults tab={whoKnows} />
    : <AskResults tab={ask} />;

  const hasResults =
    activeTab === "search" ? search.hasResults
    : activeTab === "whoknows" ? whoKnows.hasResults
    : ask.hasResults;

  return (
    <div className="brain-widget">
      <div className="panel">
        <h3 className="panel-title">Query the Brain</h3>

        <div role="tablist" aria-label="Query mode" className="tab-bar">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              role="tab"
              id={`tab-${id}`}
              aria-selected={activeTab === id}
              aria-controls={`tabpanel-${id}`}
              tabIndex={activeTab === id ? 0 : -1}
              className="tab-btn"
              onClick={() => setActiveTab(id)}
              onKeyDown={(e) => handleKeyDown(e, id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          id={`tabpanel-${activeTab}`}
          aria-labelledby={`tab-${activeTab}`}
          className="tab-content"
        >
          {inputNode}
        </div>
      </div>

      {hasResults && (
        <div className="panel">
          <div className="tab-content">
            {resultsNode}
          </div>
        </div>
      )}
    </div>
  );
}
