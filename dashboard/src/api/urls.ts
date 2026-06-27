export const JIRA_BASE_URL: string =
  (import.meta.env.VITE_JIRA_BASE_URL as string | undefined) ??
  "https://braincom.atlassian.net";

export const GITHUB_REPO_URL = "https://github.com/kinloveko/company-brain";

export function jiraBrowseUrl(key: string): string {
  return `${JIRA_BASE_URL}/browse/${key}`;
}
