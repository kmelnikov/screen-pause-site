#!/usr/bin/env bash
set -euo pipefail

# Query aggregate zero-PII pageview logs from Cloudflare Workers Analytics Engine.
# Usage: CF_ACCOUNT_ID=... CF_API_TOKEN=... ./scripts/cf-traffic.sh [days]

DAYS="${1:-7}"
: "${CF_ACCOUNT_ID:?Set CF_ACCOUNT_ID (Cloudflare Dashboard -> Account Home -> Account ID)}"
: "${CF_API_TOKEN:?Set CF_API_TOKEN (Token with Account -> Account Analytics: Read)}"

SQL="SELECT blob1 AS path, blob2 AS referer, blob3 AS utm_source, blob4 AS utm_campaign, blob5 AS country, SUM(_sample_interval * double1) AS views FROM screen_pause_views WHERE timestamp >= NOW() - INTERVAL '${DAYS}' DAY GROUP BY path, referer, utm_source, utm_campaign, country ORDER BY views DESC LIMIT 50"

curl -sS -X POST \
  "https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/analytics_engine/sql" \
  -H "Authorization: Bearer ${CF_API_TOKEN}" \
  --data "${SQL}"
echo
