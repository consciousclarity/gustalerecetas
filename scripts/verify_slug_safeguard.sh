#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://localhost:3000}"
BASELINE_FILE="scripts/baseline_slugs.txt"
FAILURES=0

while IFS= read -r slug; do
  [ -z "$slug" ] && continue
  url="${BASE_URL}/dishes/${slug}"
  code=$(curl -s -o /dev/null -w "%{http_code}" "$url")

  if [ "$code" = "200" ]; then
    continue
  elif [ "$code" = "301" ] || [ "$code" = "308" ]; then
    read -r final_code num_redirects final_url <<< "$(
      curl -s -L -o /dev/null -w "%{http_code} %{num_redirects} %{url_effective}" "$url"
    )"
    if [ "$final_code" != "200" ] || [ "$num_redirects" -gt 1 ]; then
      echo "FAIL [BAD REDIRECT]: $url -> $final_url (code=$final_code, hops=$num_redirects)"
      FAILURES=$((FAILURES + 1))
    fi
  else
    echo "FAIL [BROKEN URL]: $url returned HTTP $code"
    FAILURES=$((FAILURES + 1))
  fi
done < "$BASELINE_FILE"

if [ "$FAILURES" -gt 0 ]; then
  echo "Safeguard FAILED with $FAILURES broken slug(s)."
  exit 1
fi

echo "Safeguard PASSED: all $(wc -l < "$BASELINE_FILE") baseline slugs resolve to 200 or 1-hop 301->200."
