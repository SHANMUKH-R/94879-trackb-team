#!/usr/bin/env bash
# experiments/b1_run.sh  (TEAM ADDITION, not part of the starter kit)
# One controlled B1 run from a clean start:
#   wipe Kafka (recreate containers) + delete the features parquet, start the
#   featurizer, replay the supplied extended workload at a fixed rate, sample
#   lag until the backlog drains (or a timeout), save everything under
#   evidence/b1/<label>/.
# Usage (from the repo root):  experiments/b1_run.sh <label> [rate] [timeout_s]
set -uo pipefail
LABEL=${1:?label}; RATE=${2:-500}; TIMEOUT=${3:-420}
FEATURIZER=${FEATURIZER:-features/featurizer.py}
WORKLOAD=data/challenges/b1_long_ticks.jsonl
OUT=evidence/b1/$LABEL; mkdir -p "$OUT"; rm -f "$OUT"/*
PY=./venv/bin/python
dc() { docker compose -f docker/compose.yaml "$@"; }
kexec() { dc exec -T broker "$@"; }

echo "[run] clean start"
dc down > "$OUT/compose-down.log" 2>&1          # broker has no volume: its log dies with the container
rm -rf data/processed/features.parquet   # a file (supplied featurizer) or a folder of parts (append-only featurizer)
# Optional aged-state start: SEED_PARQUET=<file> copies an existing feature history into place,
# standing in for a featurizer that has already been running for a long time.
[ -n "${SEED_PARQUET:-}" ] && mkdir -p data/processed && cp "$SEED_PARQUET" data/processed/features.parquet && echo "[run] seeded features.parquet from $SEED_PARQUET"
dc up -d --wait > "$OUT/compose-up.log" 2>&1
for t in ticks.raw ticks.features; do
  kexec /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --if-not-exists --topic $t --partitions 1 --replication-factor 1 2>&1 | tail -1
done
{ echo "seed_parquet=${SEED_PARQUET:-none}"; echo "label=$LABEL rate_flag=$RATE featurizer=$FEATURIZER workload=$WORKLOAD lines=$(wc -l < $WORKLOAD | tr -d ' ')"
  echo "started_utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)"; sysctl -n machdep.cpu.brand_string; shasum -a 256 "$FEATURIZER"; } > "$OUT/run-info.txt"

$PY -u "$FEATURIZER" > >(perl -MTime::HiRes=time -ne 'BEGIN{$|=1} printf "%.3f %s", time, $_' > "$OUT/featurizer.log") 2>&1 &
FPID=$!
sleep 10   # let the consumer join the group before any load arrives
$PY experiments/b1_lag_sampler.py --pid $FPID --done-file "$OUT/replay.done" --timeout "$TIMEOUT" --out "$OUT/lag.csv" > "$OUT/sampler.log" 2>&1 &
SPID=$!
( while kill -0 $SPID 2>/dev/null; do echo "--- $(date -u +%H:%M:%S)Z"; kexec /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group featurizer_group 2>&1 | grep -E "TOPIC|ticks.raw" | cut -c1-110; sleep 12; done ) > "$OUT/kafka-cli-snapshots.txt" 2>&1 &

echo "[run] replay at --rate $RATE"
R0=$(perl -MTime::HiRes=time -e 'printf "%.3f", time')
$PY scripts/replay.py --file $WORKLOAD --rate "$RATE" > "$OUT/replay.log" 2>&1
R1=$(perl -MTime::HiRes=time -e 'printf "%.3f", time')
touch "$OUT/replay.done"
echo "replay_wall_s=$(echo "$R1 - $R0" | bc) replay_start_epoch=$R0 replay_end_epoch=$R1" >> "$OUT/run-info.txt"
tail -1 "$OUT/replay.log"

wait $SPID; cat "$OUT/sampler.log"
sleep 13   # let the CLI snapshot loop notice and finish
kill $FPID 2>/dev/null; wait $FPID 2>/dev/null
echo "--- final $(date -u +%H:%M:%S)Z" >> "$OUT/kafka-cli-snapshots.txt"
kexec /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group featurizer_group 2>&1 | grep -E "TOPIC|ticks.raw" | cut -c1-110 >> "$OUT/kafka-cli-snapshots.txt"
echo "feature_rows_in_parquet=$($PY -c "import pandas as pd; print(len(pd.read_parquet('data/processed/features.parquet')))")" >> "$OUT/run-info.txt"
cat "$OUT/run-info.txt"
