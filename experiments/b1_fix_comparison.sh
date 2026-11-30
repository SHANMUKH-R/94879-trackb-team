#!/usr/bin/env bash
# experiments/b1_fix_comparison.sh  (TEAM ADDITION, not part of the starter kit)
# Before/after comparison for the B1 change. "before" runs the supplied featurizer
# (experiments/kit_original/featurizer.py, byte-identical to the kit), "after" runs
# the changed one (features/featurizer.py). Same workload, same --rate, same starting
# history; before and after are interleaved so machine conditions are comparable.
# Usage (from the repo root):  experiments/b1_fix_comparison.sh [day-label]
set -uo pipefail
DAY=${1:-fix-$(date +%Y-%m-%d)}
ORIG=experiments/kit_original/featurizer.py; NEW=features/featurizer.py
AGED=experiments/seeds/aged_1305000.parquet
run() { echo "===== $1 ($(date +%H:%M:%S))"; shift; "$@" 2>&1 | tail -4; }
for i in 1 2; do   # condition A: 1,305,000 rows of history already on disk, rate 500 (our calibration)
  run "aged before $i" env FEATURIZER=$ORIG SEED_PARQUET=$AGED experiments/b1_run.sh $DAY/aged1305k-rate500-before-$i 500
  run "aged after $i"  env FEATURIZER=$NEW  SEED_PARQUET=$AGED experiments/b1_run.sh $DAY/aged1305k-rate500-after-$i 500
done
for i in 1 2; do   # condition B: the documented clean start, rate 500
  run "clean before $i" env FEATURIZER=$ORIG experiments/b1_run.sh $DAY/clean-rate500-before-$i 500
  run "clean after $i"  env FEATURIZER=$NEW  experiments/b1_run.sh $DAY/clean-rate500-after-$i 500
done
# condition C: capacity. The whole workload sent with no delay (rate 0), clean start.
run "burst before" env FEATURIZER=$ORIG experiments/b1_run.sh $DAY/clean-burst-before 0
run "burst after"  env FEATURIZER=$NEW  experiments/b1_run.sh $DAY/clean-burst-after 0
echo "===== ALL RUNS DONE ($(date +%H:%M:%S))"
