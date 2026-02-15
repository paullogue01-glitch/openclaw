#!/bin/bash
# compact-cron.sh — Host-side wrapper to trigger ByteFang session compaction.
#
# Install as a cron job:
#   # Compact every 6 hours:
#   0 */6 * * * /home/paullogue/agent-sandbox/openclaw/scripts/compact-cron.sh >> /tmp/compact-cron.log 2>&1
#
#   # Compact every 2 hours:
#   0 */2 * * * /home/paullogue/agent-sandbox/openclaw/scripts/compact-cron.sh >> /tmp/compact-cron.log 2>&1
#
# The script reads the gateway token from the .env file and passes it
# to the compaction script running inside the container.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${SCRIPT_DIR}/../.env"

# Load gateway token from .env
if [ -f "$ENV_FILE" ]; then
  OPENCLAW_GATEWAY_TOKEN=$(grep '^OPENCLAW_GATEWAY_TOKEN=' "$ENV_FILE" | cut -d'=' -f2)
  export OPENCLAW_GATEWAY_TOKEN
fi

if [ -z "${OPENCLAW_GATEWAY_TOKEN:-}" ]; then
  echo "[compact-cron] $(date -Iseconds) ERROR: OPENCLAW_GATEWAY_TOKEN not found in $ENV_FILE"
  exit 1
fi

CONTAINER="openclaw-openclaw-gateway-1"

# Check container is running
if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER}$"; then
  echo "[compact-cron] $(date -Iseconds) container ${CONTAINER} not running, skipping"
  exit 0
fi

# Check if there's an active agent run — skip compaction to avoid aborting it
ACTIVE_STATE=$(docker exec "${CONTAINER}" cat /home/node/.openclaw/agents/main/sessions/sessions.json 2>/dev/null \
  | python3 -c "import sys,json; d=json.load(sys.stdin); e=d.get('agent:main:main',{}); print(e.get('state','idle'))" 2>/dev/null || echo "unknown")

if [ "$ACTIVE_STATE" = "processing" ] || [ "$ACTIVE_STATE" = "active" ]; then
  echo "[compact-cron] $(date -Iseconds) session is $ACTIVE_STATE, skipping to avoid aborting a run"
  exit 0
fi

echo "[compact-cron] $(date -Iseconds) starting compaction"
docker exec \
  -e "OPENCLAW_GATEWAY_TOKEN=${OPENCLAW_GATEWAY_TOKEN}" \
  "${CONTAINER}" \
  node /home/node/.openclaw/compact-session.mjs \
  "be extremely concise — keep only key decisions, facts, and open tasks"

echo "[compact-cron] $(date -Iseconds) finished"
