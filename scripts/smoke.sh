#!/usr/bin/env bash
# Opens a running KaguOs the way a signed-out visitor would. Reads only.
#
#   bash scripts/smoke.sh http://127.0.0.1:3000       a local server, database optional
#   bash scripts/smoke.sh https://<site> <commit>     production: waits until it runs
#                                                     that commit, and needs its database
set -euo pipefail

site="${1:?usage: smoke.sh <url> [commit]}"
commit="${2:-}"
site="${site%/}"
health="$(mktemp)"
trap 'rm -f "$health"' EXIT

fail() { echo "::error::$1"; exit 1; }
status() { curl -sS -m 20 -o /dev/null -w '%{http_code}' "$site$1" || true; }
# The health answer lands in $health; prints the status code.
probe() { curl -s -m 20 -o "$health" -w '%{http_code}' "$site/api/health" || true; }
version() { sed -n 's/.*"version":"\([^"]*\)".*/\1/p' "$health"; }

if [ -n "$commit" ]; then
  running=""
  for _ in $(seq 1 60); do # 15 minutes
    code="$(probe)"
    running="$(version)"
    [ "$running" != "$commit" ] || break
    newest="$(git ls-remote origin refs/heads/main | cut -f1 || true)"
    if [ -n "$newest" ] && [ "$newest" != "$commit" ]; then
      echo "::notice::main has moved on to $newest; its own run checks production."
      exit 0
    fi
    sleep 15
  done
  [ "$running" = "$commit" ] || fail "Production never switched to $commit (last answer: $code, version '${running:-none}'). Look at the deployment on Vercel."
  for _ in 1 2 3; do # one slow answer is not an outage
    [ "$code" != 200 ] || break
    sleep 10
    code="$(probe)"
  done
  [ "$code" = 200 ] || fail "Production is up but its database check answers $code."
else
  code=000
  for _ in $(seq 1 30); do
    code="$(probe)"
    [ "$code" = 000 ] || break
    sleep 1
  done
  case "$code" in 200 | 503) ;; *) fail "The server did not start (health: $code)." ;; esac
fi
echo "ok: /api/health answers $code"

expect() { # path wanted what
  got="$(status "$1")"
  [ "$got" = "$2" ] || fail "$3: $1 answered $got, expected $2."
  echo "ok: $3"
}
expect /login 200 "the login page opens"
expect /privacy 200 "public pages open"
expect / 307 "a signed-out visitor is sent to log in"
expect /api/assistant/chat 401 "a signed-out request to the API is refused"
# 503 = it has no CRON_SECRET, so Vercel's own calls are turned away too. Only a
# warning: the release is fine, and the admins are told by KaguOS.
if [ -n "$commit" ]; then
  for job in finance daily; do
    case "$(status "/api/cron/$job")" in
      401) echo "ok: the $job job is set up" ;;
      503) echo "::warning::The $job job can't run: CRON_SECRET is not set for Production on Vercel." ;;
      *) fail "The $job job gave an unexpected answer." ;;
    esac
  done
fi
