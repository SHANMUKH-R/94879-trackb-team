"""experiments/make_seed_parquet.py  (TEAM ADDITION, not part of the starter kit)

Builds an "aged" features.parquet: the 13,050 feature rows a clean run of the
supplied B1 workload produces, repeated N times. It stands in for the history
file of a featurizer that has been running for a long time. The featurizer
never reads this history to compute features; it only re-reads and rewrites
it on every flush, so only its SIZE matters for the experiment.

Usage: python experiments/make_seed_parquet.py <source.parquet> <copies> <out.parquet>
"""
import sys
import pandas as pd

src, copies, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
base = pd.read_parquet(src)
pd.concat([base] * copies, ignore_index=True).to_parquet(out, engine="pyarrow", index=False)
print(f"wrote {out}: {len(base)} rows x {copies} = {len(base) * copies} rows")
