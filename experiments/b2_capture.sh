#!/usr/bin/env bash
# experiments/b2_capture.sh  (TEAM ADDITION, not part of the starter kit)
# Deploy the scorer in one configuration and record everything the B2 brief
# asks for: container status over time, effective configuration, health and
# readiness responses, one REAL scoring request, the last health probes, logs.
#
# Usage (from the repo root):  experiments/b2_capture.sh <label> <base|broken>
#   base   = docker/compose.yaml
#   broken = docker/compose.yaml + docker/compose.b2-broken.yaml (instructor fault)
# Output: evidence/b2/<label>.txt
set -uo pipefail
LABEL=${1:?label}; MODE=${2:?base or broken}
OUT=evidence/b2/$LABEL.txt; mkdir -p "$(dirname "$OUT")"
dc() {
  if [ "$MODE" = broken ]; then docker compose -f docker/compose.yaml -f docker/compose.b2-broken.yaml "$@"
  else docker compose -f docker/compose.yaml "$@"; fi
}
# A realistic request: values taken from the middle of the B3 reference data.
PAYLOAD='{"midprice_returns": 0.0, "spread_normalized": 9.84e-08, "order_book_imbalance": -0.60, "trade_intensity": 237}'
{
  echo "# B2 capture  label=$LABEL  mode=$MODE  utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "# code under test (sha256):"; shasum -a 256 scoring/score_service.py docker/compose.yaml docker/compose.b2-broken.yaml
  echo; echo "## 1. deploy (image is rebuilt so the container runs the code hashed above)"
  dc up -d --build --force-recreate scorer 2>&1 | grep -vE '^#|^$' | tail -6
  echo; echo "## 2. container state over time (docker inspect, every 5 s until healthy/unhealthy or 120 s)"
  for i in $(seq 0 24); do
    S=$(docker inspect -f '{{.State.Status}} health={{.State.Health.Status}} failing_streak={{.State.Health.FailingStreak}}' scorer 2>&1)
    printf 't=%3ss  %s\n' $((i*5)) "$S"
    case "$S" in *health=healthy*|*health=unhealthy*) break;; esac
    sleep 5
  done
  echo; echo "## 3. docker compose ps"; dc ps scorer 2>&1
  echo; echo "## 4. effective configuration"
  echo "MODEL_PATH in the container: $(docker exec scorer printenv MODEL_PATH 2>&1)"
  echo "healthcheck command: $(docker inspect -f '{{json .Config.Healthcheck.Test}}' scorer 2>&1)"
  echo "files in /app/models/artifacts:"; docker exec scorer ls -la /app/models/artifacts 2>&1
  echo; echo "## 5. GET /health (liveness)"; curl -s -m 5 -w '\nHTTP %{http_code}\n' localhost:8000/health
  echo; echo "## 6. GET /ready (readiness; does not exist in the unmodified kit)"; curl -s -m 5 -w '\nHTTP %{http_code}\n' localhost:8000/ready | grep -vE '^<|^$'
  echo; echo "## 7. POST /score, a real scoring request"; echo "request: $PAYLOAD"
  curl -s -m 5 -w '\nHTTP %{http_code}\n' -X POST -H 'Content-Type: application/json' -d "$PAYLOAD" localhost:8000/score
  echo; echo "## 8. last health probes run by Docker (exit code 0 = pass)"
  docker inspect -f '{{range .State.Health.Log}}exit={{.ExitCode}} {{.Output}}{{println}}{{end}}' scorer 2>&1 | grep -E 'exit=|Error|error' | cut -c1-200 | tail -6
  echo; echo "## 9. scorer logs"; docker logs scorer 2>&1 | grep -v 'GET /health\|GET /ready' | tail -15
} > "$OUT" 2>&1
echo "[b2] wrote $OUT"; grep -E '^t=|^HTTP|^\{|model_loaded|ready' "$OUT" | tail -12
