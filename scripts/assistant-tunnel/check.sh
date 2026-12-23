#!/usr/bin/env bash
# Checks the assistant's public address from outside, one line each:
#   1. without the gate key, the gate refuses (the brain never sees it)
#   2. with it, /health answers
#   3. with it but without a Kagu OS login, /v1/status is refused by the brain
#   4. paths other than /health and /v1/ are not let through
#   5. a WebSocket without a ticket, or with a made-up one, is refused
#
# Usage: ASSISTANT_BRAIN_URL=... ASSISTANT_BRAIN_KEY=... bash scripts/assistant-tunnel/check.sh
set -uo pipefail
: "${ASSISTANT_BRAIN_URL:?set ASSISTANT_BRAIN_URL}" "${ASSISTANT_BRAIN_KEY:?set ASSISTANT_BRAIN_KEY}"

code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@"; }
auth=(-H "X-Assistant-Gate-Key: $ASSISTANT_BRAIN_KEY")
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1 (got $2, want $3)"; fail=1; fi; }

check "no gate key: the gate refuses" "$(code "$ASSISTANT_BRAIN_URL/health")" 403
check "gate key: /health answers" "$(code "${auth[@]}" "$ASSISTANT_BRAIN_URL/health")" 200
check "gate key, no Kagu OS login: brain refuses /v1/status" "$(code "${auth[@]}" "$ASSISTANT_BRAIN_URL/v1/status")" 401
check "other paths: 404 at the gate" "$(code "${auth[@]}" "$ASSISTANT_BRAIN_URL/egress")" 404

# HTTP/1.1 because an upgrade is an HTTP/1.1 thing; the made-up ticket is the right shape, so the brain refuses it.
knock=(--http1.1 -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" -H "Origin: https://kagu-os.vercel.app")
check "socket without a ticket: the gate refuses" "$(code "${knock[@]}" "$ASSISTANT_BRAIN_URL/v1/socket")" 403
check "socket with a made-up ticket: the brain refuses" "$(code "${knock[@]}" -H "Sec-WebSocket-Protocol: assistant.v1, ticket.$(printf 'x%.0s' {1..43})" "$ASSISTANT_BRAIN_URL/v1/socket")" 401
exit $fail
