import { createInterface } from "readline";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { google } from "googleapis";

const CREDENTIALS_PATH = "gcal-credentials.json";
const TOKEN_PATH = "gcal-token.json";
const SYNC_CURSOR_PATH = "gcal-sync-cursor.json";
const SCOPES = ["https://www.googleapis.com/auth/calendar.events.readonly"];

function loadCredentials(): { client_id: string; client_secret: string; redirect_uris: string[] } {
  const raw = readFileSync(CREDENTIALS_PATH, "utf8");
  const parsed = JSON.parse(raw) as { installed?: unknown; web?: unknown };
  const creds = (parsed.installed ?? parsed.web) as {
    client_id: string;
    client_secret: string;
    redirect_uris: string[];
  };
  return creds;
}

function buildOAuthClient(): InstanceType<typeof google.auth.OAuth2> {
  const { client_id, client_secret, redirect_uris } = loadCredentials();
  return new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
}

function prompt(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (ans) => { rl.close(); resolve(ans); }));
}

export async function authorize(): Promise<void> {
  const oAuth2Client = buildOAuthClient();
  const authUrl = oAuth2Client.generateAuthUrl({ access_type: "offline", scope: SCOPES });
  console.log("Authorize this app by visiting:\n", authUrl);
  const code = await prompt("\nPaste the authorization code here: ");
  const { tokens } = await oAuth2Client.getToken(code.trim());
  writeFileSync(TOKEN_PATH, JSON.stringify(tokens));
  console.log("Token saved to", TOKEN_PATH);
}

export async function getCalendarClient() {
  const oAuth2Client = buildOAuthClient();
  const token = JSON.parse(readFileSync(TOKEN_PATH, "utf8")) as object;
  oAuth2Client.setCredentials(token);
  oAuth2Client.on("tokens", (newTokens) => {
    writeFileSync(TOKEN_PATH, JSON.stringify(newTokens));
  });
  return google.calendar({ version: "v3", auth: oAuth2Client });
}

export async function fetchUpdatedEvents(
  client: Awaited<ReturnType<typeof getCalendarClient>>,
  syncCursor: string | null,
): Promise<{ events: unknown[]; nextSyncCursor: string }> {
  const params = syncCursor
    ? { calendarId: "primary", syncToken: syncCursor }
    : { calendarId: "primary", timeMin: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(), singleEvents: true };

  const res = await client.events.list(params);
  const events = res.data.items ?? [];
  const nextSyncCursor = res.data.nextSyncToken ?? syncCursor ?? "";
  return { events, nextSyncCursor };
}

export function loadSyncCursor(): string | null {
  if (!existsSync(SYNC_CURSOR_PATH)) return null;
  const raw = JSON.parse(readFileSync(SYNC_CURSOR_PATH, "utf8")) as { cursor?: string };
  return raw.cursor ?? null;
}

export function saveSyncCursor(cursor: string): void {
  writeFileSync(SYNC_CURSOR_PATH, JSON.stringify({ cursor }));
}

export function isTokenSaved(): boolean {
  return existsSync(TOKEN_PATH);
}
