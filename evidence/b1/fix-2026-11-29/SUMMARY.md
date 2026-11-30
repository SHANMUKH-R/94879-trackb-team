# B1 fix and before/after comparison, 2026-11-29

Machine: Apple M4 Pro, macOS 27.2, Python 3.12.14, Docker Desktop 28.3.3.
Workload: `data/challenges/b1_long_ticks.jsonl` (15,640 raw messages -> 13,050 feature rows), `--rate 500`.
"Before" = the kit's featurizer, byte-identical copy in `experiments/kit_original/`. "After" = `features/featurizer.py` with one change:
`_append_parquet` writes only the 25 new rows as a new part file and never re-reads history. Flush size, Kafka settings and feature maths unchanged.
Predictions and the refutation test were written first: `00-PREDICTIONS-written-before-any-fix-run.md`.

## Result by condition (full table: `03-before-after-table.txt`)

| Condition | Before (kit code) | After (changed code) | Runs |
|---|---|---|---|
| A. 1,305,000 rows of history on disk, rate 500 (398-400 msg/s arriving) | lag grows +204 and +208 msg/s for the whole replay, peak 8,846 and 8,876, 46-47 s to drain afterwards, featurizer CPU 96-97%, 151-152 ms per 25 rows | lag flat (-1 and +1 msg/s), peak 1,947 and 1,936, drained 1-2 s after replay end, CPU 8-9%, 74 ms per 25 rows (waiting for input) | 2 + 2, interleaved |
| B. Documented clean start, rate 500 | lag flat, peak 1,930 / 1,939 / 1,669, CPU 15-16% | lag flat, peak 1,696 / 1,702 / 1,623, CPU 9-10% | 3 + 3 valid |
| C. Clean start, whole workload at once (rate 0) | 8,496 rows/s overall, slowing from 11,396 to 6,568 rows/s as the file grows | 31,012 rows/s overall, not slowing (28,290 then 32,908) | 1 + 1 |
| One flush measured alone (`01-flush-benchmark.txt`) | 1.4 ms at 0 rows, 4.0 ms at 13,050, 76 ms at 652,500, 153 ms at 1,305,000 | 0.53 to 0.56 ms at every size | 12 / 60 flushes |

Every prediction held, so the hypothesis (the full-file rewrite is the bottleneck) was not refuted.
Why the change works: before, the work per flush was proportional to the total history; at 1.3 M rows one flush took ~152 ms, which caps output at
25 / 0.152 = ~165 rows/s against ~333 rows/s arriving, so about half of the arrivals pile up (~200 msg/s). After, a flush costs ~0.5 ms regardless of history.

## Correctness checks
- Offline (`01-flush-benchmark.txt`): output identical to the kit's for 13,050 rows (values, order, types); 1,305,000 history rows preserved, new rows appended in order; a half-written temp file is ignored by readers.
- Live Kafka run (`04-downstream-read-check.txt`): 522 part files, 13,050 rows, identical to the kit's output. `monitoring/drift_report.py` and `models/train_baseline.py` both read the folder without changes.

## Tradeoffs measured
- Many small files: 522 files and 3.3 MB for 13,050 rows, against one 0.18 MB file. Reading them takes 42 ms against 2 ms; 5,220 parts take 428 ms and 33 MB. Needs periodic compaction (not built).
- `data/processed/features.parquet` is now a folder. Anything that expects a single file (a plain `rm -f`, `os.path.getsize`) must be adjusted; two of our own scripts needed that.

## Honest limits
- Condition A (a large history file already on disk) is OUR calibration of the starting state. On this laptop the kit's documented clean start (condition B) never falls behind, before or after. The instructor has not confirmed which starting state is intended.
- The seed history repeats the same 13,050 rows 100 times; real history compresses less well, so the tipping point in real use would come at fewer rows.
- Two runs per code version in condition A, one machine. The before runs agree with the Nov 19 run (peak 8,846, +205 msg/s).
- Arrival rate is not perfectly fixed by `--rate 500`: the first eight runs got 398-400 msg/s, the last four clean runs got 345-348 msg/s (the replay took 45.0 s instead of 39.2 s; cause not investigated). Compare `before-3` with `after-3/4/5` (all ~347 msg/s) and `before-1/2` with the Nov 19 clean run (~399 msg/s).
- An unrelated Docker container from another project (`natgas-local`) was running on the same machine during the whole series. The aged comparison was interleaved (replay times 39.1 to 39.3 s in all four runs), so it affects before and after alike.
- 14 full runs in total: 12 valid, 2 invalid.
- `INVALID-clean-rate500-after-1/-2`: our lag sampler crashed mid-run (it tried to read the size of a temp file that had just been renamed). The featurizer itself finished correctly (final CLI snapshot: lag 0, 13,050 rows). Sampler fixed, runs repeated as after-3/4/5. Kept for honesty; do not cite.
- Condition C is one run each, and at 1-second sampling the drain time cannot be resolved; the throughput figures come from the featurizer's own timestamped log. The "after" figure may be limited by how fast messages arrive, so read it as "at least 3.6 times faster".
