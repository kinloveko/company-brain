import "dotenv/config";
import { createJiraIssue } from "../lib/jira-client.js";

// Manual one-off: proves a real ticket lands on the board before any
// auto-trigger logic exists. Reads credentials by name via validated env.
async function main(): Promise<void> {
  const result = await createJiraIssue({
    summary: "Company Brain test ticket (manual create-jira.ts)",
    description:
      "Created by services/ingest/src/scripts/create-jira.ts to prove the " +
      "outbound Jira write path works end to end. Safe to close.",
  });

  if (result.ok) {
    console.log("Created Jira issue:");
    console.log(`  key: ${result.key}`);
    console.log(`  url: ${result.url}`);
    return;
  }

  console.error("Failed to create Jira issue:");
  console.error(`  status:  ${result.status ?? "n/a"}`);
  console.error(`  message: ${result.message}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
