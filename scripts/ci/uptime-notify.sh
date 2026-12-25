#!/usr/bin/env bash
# One Telegram message when the site goes down and one when it is back.
# The last finished run of this workflow is the memory: no file, no
# database. If that cannot be read, a failure is reported anyway --
# a repeated alarm is better than a missing one.
set -euo pipefail

send() {
  if [ -z "${TELEGRAM_BOT_TOKEN:-}" ] || [ -z "${TELEGRAM_CHAT_ID:-}" ]; then
    echo "::warning::Telegram secrets are not set, so nobody was told: $1"
    return 0
  fi
  # -f: a refused message must not look sent.
  curl -fsS -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
    -d chat_id="${TELEGRAM_CHAT_ID}" \
    -d disable_web_page_preview=true \
    --data-urlencode "text=$1" \
    --retry 3 --max-time 15 >/dev/null \
    || echo "::warning::the Telegram message could not be sent"
}

before=$(gh api "repos/${GITHUB_REPOSITORY}/actions/workflows/uptime.yml/runs?branch=main&status=completed&per_page=10" \
  --jq '[.workflow_runs[] | .conclusion | select(. == "success" or . == "failure")][0] // "none"' 2>/dev/null || echo "none")
echo "before: $before, now: $NOW"

if [ "$NOW" = "failure" ] && [ "$before" != "failure" ]; then
  send "🔴 Gustale is DOWN
${SUMMARY:-The check itself failed.}
${RUN_URL}"
elif [ "$NOW" = "success" ] && [ "$before" = "failure" ]; then
  send "🟢 Gustale is back up
${RUN_URL}"
fi

if [ "${TEST_ALERT:-false}" = "true" ]; then
  send "🔔 Gustale uptime: test message, nothing is wrong
${RUN_URL}"
fi
