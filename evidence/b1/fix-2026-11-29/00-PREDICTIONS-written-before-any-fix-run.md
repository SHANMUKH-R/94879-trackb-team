# B1 fix: predictions written BEFORE the first run of the changed featurizer

Written 2026-11-29T19:46:33Z, before the change was coded or run.

## Hypothesis under test
The bottleneck is `_append_parquet` in `features/featurizer.py`: every 25 rows it re-reads and
rewrites the whole history file, so the cost of one flush grows with the size of the history.

## The one bounded change
`_append_parquet` writes only the 25 new rows, as a new small part file inside a
`features.parquet/` folder. It never re-reads history. Nothing else changes: same flush size (25),
same Kafka settings, same feature maths, same output path.

## What would refute the hypothesis
With 1,305,000 rows of history and the same workload at `--rate 500`, if the changed featurizer
STILL shows lag growing through the replay (peak lag above about 3,000, or featurizer CPU still
above 50%), the full-file rewrite was not the bottleneck and the hypothesis is wrong.

## Predicted numbers
| Condition | Before (measured Nov 19) | Predicted after |
|---|---|---|
| Aged start (1,305,000 rows), rate 500 | lag grows ~200 msg/s to ~8,800; CPU ~97%; ~43 s to drain | lag bounded, peak at most ~2,200; CPU under 25%; drained within ~6 s of replay end |
| Clean start (0 rows), rate 500 | lag bounded, peak ~1,900; CPU ~16% | lag the same (already limited by arrival rate); CPU same or lower |
| Clean start, burst (rate 0) | whole workload drains in ~1.6 s; throughput falls ~10,400 -> ~5,700 rows/s as the file grows | drains in at most 1.6 s; throughput does not fall as the file grows |
| One flush, measured alone | 4 ms at 13k rows, 74 ms at 652k rows | under 5 ms at every history size |
