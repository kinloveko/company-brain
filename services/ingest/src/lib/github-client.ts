import {
  GithubRestIssueSchema,
  GithubRestPullRequestSchema,
  GithubRestPullRequestReviewSchema,
  type GithubRestIssue,
  type GithubRestPullRequest,
  type GithubRestPullRequestReview,
} from "../schemas/github.js";

function githubHeaders(token: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "company-brain-ingest",
  };
}

// Re-fetch fresh issue state for the worker (the SQS message carries only
// {repo, number, action}). Read-only-on-issues PAT.
export async function fetchGithubIssue(
  repo: string,
  issueNumber: number,
  token: string,
): Promise<GithubRestIssue> {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/issues/${issueNumber}`,
    { headers: githubHeaders(token) },
  );
  if (!res.ok) {
    throw new Error(`GitHub issue fetch failed (HTTP ${res.status})`);
  }
  const parsed = GithubRestIssueSchema.safeParse(await res.json());
  if (!parsed.success) {
    throw new Error("GitHub issue response failed validation");
  }
  return parsed.data;
}

export async function fetchGithubPR(
  repo: string,
  prNumber: number,
  token: string,
): Promise<GithubRestPullRequest> {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/pulls/${prNumber}`,
    { headers: githubHeaders(token) },
  );
  if (!res.ok) {
    throw new Error(`GitHub PR fetch failed (HTTP ${res.status})`);
  }
  const parsed = GithubRestPullRequestSchema.safeParse(await res.json());
  if (!parsed.success) {
    throw new Error("GitHub PR response failed validation");
  }
  return parsed.data;
}

export async function fetchGithubPRReview(
  repo: string,
  prNumber: number,
  reviewId: number,
  token: string,
): Promise<GithubRestPullRequestReview> {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/pulls/${prNumber}/reviews/${reviewId}`,
    { headers: githubHeaders(token) },
  );
  if (!res.ok) {
    throw new Error(`GitHub PR review fetch failed (HTTP ${res.status})`);
  }
  const parsed = GithubRestPullRequestReviewSchema.safeParse(await res.json());
  if (!parsed.success) {
    throw new Error("GitHub PR review response failed validation");
  }
  return parsed.data;
}
