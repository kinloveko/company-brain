import { env } from "../env.js";
import { upsertGraph } from "./upsert-graph.js";
import { runAutoEmbed } from "./embed.js";
import { runAutoTriage } from "./triage.js";
import { hasTriggered, recordTrigger } from "./triage-store.js";
import { createBrainClient } from "./brain-client.js";
import { createJiraIssue, fetchJiraIssue } from "./jira-client.js";
import { fetchGithubIssue, fetchGithubPR, fetchGithubPRReview } from "./github-client.js";
import type { ProcessDeps, ProcessLogger } from "./process-message.js";

// Wire the real process primitives from env. Shared by the SQS worker Lambda
// handler and the local SQS poller so both run identical logic.
export function buildProcessDeps(log: ProcessLogger): ProcessDeps {
  const brain = createBrainClient(env.BRAIN_AI_URL);
  return {
    fetchJiraIssue: (id) => fetchJiraIssue(id),
    fetchGithubIssue: (repo, issueNumber) => {
      if (!env.GITHUB_API_TOKEN) {
        throw new Error("GITHUB_API_TOKEN is not set");
      }
      return fetchGithubIssue(repo, issueNumber, env.GITHUB_API_TOKEN);
    },
    fetchGithubPR: (repo, prNumber) => {
      if (!env.GITHUB_API_TOKEN) {
        throw new Error("GITHUB_API_TOKEN is not set");
      }
      return fetchGithubPR(repo, prNumber, env.GITHUB_API_TOKEN);
    },
    fetchGithubPRReview: (repo, prNumber, reviewId) => {
      if (!env.GITHUB_API_TOKEN) {
        throw new Error("GITHUB_API_TOKEN is not set");
      }
      return fetchGithubPRReview(repo, prNumber, reviewId, env.GITHUB_API_TOKEN);
    },
    persist: (nodes, edges) => upsertGraph(nodes, edges),
    embed: (ids) => runAutoEmbed(ids, { embedNodes: brain.embedNodes, log }),
    triage: async (raw) => {
      await runAutoTriage(raw, {
        whoKnows: (topic, opts) => brain.whoKnows(topic, opts),
        createIssue: (input) => createJiraIssue(input),
        hasTriggered,
        recordTrigger,
        autoAssign: env.AUTO_ASSIGN,
        confidenceMinScore: env.WHO_KNOWS_MIN_CONFIDENT_SCORE,
        confidenceMargin: env.WHO_KNOWS_CONFIDENT_MARGIN,
        log,
      });
    },
    log,
  };
}
