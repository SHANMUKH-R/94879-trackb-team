# B1 diagnosis runs, 2026-11-19 (unmodified featurizer, no fix applied yet)

Machine: Apple M4 Pro, macOS 27.2, Python 3.12.14, Docker Desktop 28.3.3. One run per condition (no repeats yet).
Workload: `data/challenges/b1_long_ticks.jsonl` (15,640 raw messages -> 13,050 feature rows), `--rate 500`.
Achieved arrival rate: 15,640 messages in 39.2 s = about 399 msg/s (the `--rate` flag is a sleep, not a guarantee).
Every run starts clean: containers recreated (Kafka log wiped), `features.parquet` deleted or replaced by the stated seed.
Runner: `experiments/b1_run.sh`; sampler: `experiments/b1_lag_sampler.py` (1 s interval) plus Kafka CLI snapshots every ~12 s.

| Run folder | Rows already in features.parquet at start | Featurizer CPU | Time per 25-row batch | Lag behaviour | Peak lag |
|---|---|---|---|---|---|
| `baseline-rate500` | 0 | ~16% | 74 ms (waiting for input) | stable sawtooth, drains to 0 right after replay ends | 1,931 |
| `aged652k-rate500` | 652,500 | ~92% | 75 ms (saturated) | still bounded, at the tipping point | 2,209 |
| `aged1305k-rate500` | 1,305,000 | ~97% | 151 ms | **grows ~200 msg/s for the whole replay**, then drains at ~197 msg/s for ~43 s | 8,846 |
| `calib-burst-rate0` | 0 (whole workload sent in 1.4 s) | ~100% | 2.2 ms rising to 4.4 ms | drains in ~1.6 s | 15,640 |

Supporting measurements
- `profile-burst/profile_summary.txt`: cProfile of the unmodified featurizer. `_append_parquet` = 1.93 s over 522 calls; parse + feature computation about 0.1 s; Kafka produce 0.02 s. (`poll` shows 3.19 s but that includes waiting for the group join at startup.)
- One isolated read + rewrite of the history file: 13,050 rows = 4.1 ms; 652,500 rows = 74.4 ms. At 25 rows per flush that caps throughput near 336 rows/s, which is the arrival rate of this workload (13,050 rows / 39.2 s = 333 rows/s).
- Burst run: throughput fell from ~10,400 to ~5,700 rows/s as the file grew from 0 to 13,050 rows.

What this supports
- On this machine the documented condition (clean start, rate 500) does NOT produce a growing backlog. The featurizer has roughly 20x headroom.
- The featurizer's cost per flush grows with the size of `features.parquet`, because `_append_parquet` re-reads and rewrites the entire file every 25 rows. Holding code, Kafka, workload and arrival rate fixed and changing only the size of that file moves the system from idle (16% CPU) to saturated (97% CPU, lag growing).
- Kafka, the network and the feature math are not the bottleneck in these runs.

Limits and open points
- The aged start is OUR calibration of the initial condition, not the instructor's documented one. Needs instructor/TA confirmation.
- The seed files repeat the same 13,050 rows, which compress better than real history; a real file would probably reach the tipping point with fewer rows.
- Lag here is LOG-END minus the COMMITTED offset. Commits happen about every 5 s, so at ~400 msg/s a sawtooth of up to ~2,000 is commit staleness, not backlog. Read the trend across samples, never one value.
- No fix has been applied or validated. No teammate machine has been tested.
