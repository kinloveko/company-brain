#!/usr/bin/env bash
set -euo pipefail

URL="http://localhost:3000/webhooks/github"
SECRET="change-me"

TMPFILE=$(mktemp)
trap 'rm -f "$TMPFILE"' EXIT

# Exact bytes written to file — same bytes used for HMAC and curl body
printf '{"action":"opened","issue":{"id":1,"number":42,"title":"Test issue","body":"Hello world","html_url":"https://github.com/owner/repo/issues/42","state":"open","assignee":{"id":101,"login":"octocat","avatar_url":"https://avatars.githubusercontent.com/u/101"}}}' > "$TMPFILE"

VALID_SIG="sha256=$(openssl dgst -sha256 -hmac "$SECRET" < "$TMPFILE" | awk '{print $NF}')"

pass() { echo "PASS"; }
fail() { echo "FAIL (got $1)"; }

echo "--- Test 1: valid signature (expect 200) ---"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
  -X POST "$URL" \
  -H "Content-Type: application/json" \
  -H "x-hub-signature-256: $VALID_SIG" \
  --data-binary "@$TMPFILE")
echo "Status: $STATUS"
[ "$STATUS" = "200" ] && pass || fail "$STATUS"

echo ""
echo "--- Test 2: bad signature (expect 401) ---"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
  -X POST "$URL" \
  -H "Content-Type: application/json" \
  -H "x-hub-signature-256: sha256=badbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbad" \
  --data-binary "@$TMPFILE")
echo "Status: $STATUS"
[ "$STATUS" = "401" ] && pass || fail "$STATUS"
