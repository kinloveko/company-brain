import { GithubRestIssueSchema, type GithubRestIssue } from "../schemas/github.js";

// Re-fetch fresh issue state for the worker (the SQS message carries only
// {repo, number, action}). Read-only-on-issues PAT.
export async function fetchGithubIssue(
  repo: string,
  issueNumber: number,
  token: string,
): Promise<GithubRestIssue> {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/issues/${issueNumber}`,
    {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "company-brain-ingest",
      },
    },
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
