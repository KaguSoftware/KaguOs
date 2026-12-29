#!/usr/bin/env bash
# Tells KaguOS how a GitHub workflow went, so the admins hear about a failure.
# Needs `id-token: write`, and proves who it is with GitHub's own signed token:
# no secret to set up. Never fails the workflow itself.
#
#   bash scripts/report-check.sh <backup|deploy> <success|failure> [detail]
set -euo pipefail

ok=false
[ "$2" != success ] || ok=true
site="${SITE:-https://kagu-os.vercel.app}"

report() {
  token="$(curl -fsS -m 10 --retry 3 -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
    "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=kaguos" | jq -r .value)"
  jq -n --arg check "$1" --argjson ok "$ok" --arg detail "${3:-}" \
    --arg url "https://github.com/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" \
    '{check: $check, ok: $ok, url: $url} + (if $detail == "" then {} else {detail: $detail} end)' \
    | curl -fsS -m 60 --retry 3 -X POST -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d @- "$site/api/system/report"
}
report "$@" || echo "::warning::KaguOS could not be told that '$1' ended in $2."
