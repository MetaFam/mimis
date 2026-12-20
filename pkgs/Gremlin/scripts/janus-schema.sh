#!/usr/bin/env bash
# Applies config/janusgraph/schema.groovy to a running JanusGraph through
# the Gremlin Server’s HTTP endpoint, then waits for its indexes to be
# enabled. Safe to run again: what exists is left alone.
#
#   scripts/janus-schema.sh [URL]
#
# URL defaults to $JANUS_URL, or http://localhost:8182. A `ws://` or
# `wss://` URL, such as PUBLIC_JANUSGRAPH_URL, works too: it’s turned
# into its HTTP twin, without the `/gremlin` path.
#
# Environment:
#   JANUS_USER, JANUS_PASSWORD  Basic auth, if the server requires it.
#   JANUS_WAIT                  Seconds to wait for the indexes (600).
#   JANUS_DRY_RUN=1             Print the request rather than send it.
#
# Needs curl & jq.

set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
schema="${here}/../config/janusgraph/schema.groovy"

url="${1:-${JANUS_URL:-http://localhost:8182}}"
url="${url/#wss:/https:}"
url="${url/#ws:/http:}"
url="${url%/gremlin}"
url="${url%/}"
wait_for="${JANUS_WAIT:-600}"

for tool in curl jq; do
  command -v "$tool" > /dev/null || { echo "¡$tool is needed!" >&2; exit 1; }
done
[[ -r "$schema" ]] || { echo "¡No schema at ${schema}!" >&2; exit 1; }

auth=()
if [[ -n "${JANUS_USER:-}" ]]; then
  auth=(--user "${JANUS_USER}:${JANUS_PASSWORD:-}")
fi

# Runs the schema script in `$1` mode & prints its lines.
run() {
  local body response
  body="$(jq -n --rawfile gremlin "$schema" --arg mode "$1" \
    '{ gremlin: $gremlin, bindings: { mode: $mode } }')"
  if [[ -n "${JANUS_DRY_RUN:-}" ]]; then
    echo "POST ${url}" >&2
    jq '.gremlin |= "\(length) characters of Groovy"' <<< "$body" >&2
    return
  fi
  response="$(curl --silent --show-error --fail-with-body "${auth[@]}" \
    --header 'Content-Type: application/json' \
    --data-binary "$body" "$url")" || {
    echo "¡The server refused it!" >&2
    # Its message quotes the whole script; the start is enough.
    { jq -r '.message // .status.message // .' <<< "$response" 2> /dev/null \
      || echo "$response"; } | head -c 400 >&2
    echo >&2
    exit 1
  }
  # GraphSON 3 wraps the list; GraphSON 1 doesn’t.
  jq -r '.result.data | if type == "object" then ."@value" else . end | .[]' \
    <<< "$response"
}

echo "⚙️ Defining the schema at ${url}…"
run define | sed 's/^/  /'
[[ -n "${JANUS_DRY_RUN:-}" ]] && exit 0

echo "🔎 Enabling indexes…"
run register | sed 's/^/  /'
deadline=$(( SECONDS + wait_for ))
while :; do
  lines="$(run enable)"
  pending="$(grep '^index ' <<< "$lines" | grep -v ' ENABLED$' || true)"
  if [[ -z "$pending" ]]; then
    sed 's/^/  /' <<< "$lines"
    echo "✅ Every index is enabled."
    exit 0
  fi
  if grep -q ' DISABLED$' <<< "$pending"; then
    sed 's/^/  /' <<< "$lines"
    echo "¡An index is disabled; re-enabling it is a manual job!" >&2
    exit 1
  fi
  if (( SECONDS >= deadline )); then
    sed 's/^/  /' <<< "$lines"
    echo "¡Gave up after ${wait_for}s; run this again to carry on!" >&2
    if grep -q ' INSTALLED$' <<< "$pending"; then
      # JanusGraph registers an index only once every transaction that
      # was open when it was asked to has closed.
      echo "An INSTALLED index is waiting on open transactions. Those left by" >&2
      echo "dead sessions never close; this lists them, or ends them with --rollback:" >&2
      echo "  node --experimental-strip-types scripts/rollback-orphans.ts" >&2
    fi
    exit 1
  fi
  sed 's/^/  ⏳ /' <<< "$pending"
  sleep 5
done
