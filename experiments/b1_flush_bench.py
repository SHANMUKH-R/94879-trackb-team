"""experiments/b1_flush_bench.py  (TEAM ADDITION, not part of the starter kit)

Measures ONE thing in isolation, with no Kafka involved: how long a single
25-row flush takes at different history sizes, for the supplied featurizer
(experiments/kit_original/featurizer.py) and the changed one
(features/featurizer.py). Then checks that the changed flush keeps the data
correct: history preserved, new rows identical and in order.

Works on copies in a temporary folder; it never touches data/processed.
Usage (from the repo root):
    python experiments/b1_flush_bench.py > evidence/b1/fix-2026-11-29/01-flush-benchmark.txt
"""
import importlib.util
import os
import shutil
import statistics
import tempfile
import time

import pandas as pd


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


original = load("experiments/kit_original/featurizer.py", "featurizer_original")
changed = load("features/featurizer.py", "featurizer_changed")

CLEAN = "experiments/seeds/clean_run_13050.parquet"
SEEDS = [("0", None), ("13,050", CLEAN),
         ("652,500", "experiments/seeds/aged_652500.parquet"),
         ("1,305,000", "experiments/seeds/aged_1305000.parquet")]
rows = pd.read_parquet(CLEAN).to_dict("records")
batches = [rows[i:i + 25] for i in range(0, len(rows), 25)]

print("== Time for one 25-row flush, by rows of history already on disk (median of N flushes) ==")
print(f"{'history rows':>14} | {'supplied flush':>16} | {'changed flush':>16}")
for label, seed in SEEDS:
    cells = []
    for mod, n in ((original, 12), (changed, 60)):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "features.parquet")
            if seed:
                shutil.copy(seed, path)
            times = []
            for b in batches[:n]:
                t = time.perf_counter()
                mod._append_parquet(b, path)
                times.append((time.perf_counter() - t) * 1000)
            # first call of the changed flush on an existing single file also moves it into the folder
            cells.append(f"{statistics.median(times):8.2f} ms (N={n})")
    print(f"{label:>14} | {cells[0]:>16} | {cells[1]:>16}")

print("\n== Correctness of the changed flush ==")
expected = pd.read_parquet(CLEAN)
with tempfile.TemporaryDirectory() as d:
    path = os.path.join(d, "features.parquet")
    for b in batches:
        changed._append_parquet(b, path)
    got = pd.read_parquet(path)
    print(f"clean start: {len(os.listdir(path))} part files, {len(got)} rows; identical to the supplied featurizer's output "
          f"(values, order, column types): {got.equals(expected) and list(got.dtypes) == list(expected.dtypes)}")
    open(os.path.join(path, ".tmp-part-half-written.parquet"), "wb").write(b"garbage from a killed flush")
    print(f"with a half-written temp file left by a killed flush: still reads {len(pd.read_parquet(path))} rows")
    t = time.perf_counter(); pd.read_parquet(path); one = time.perf_counter() - t
    t = time.perf_counter(); pd.read_parquet(CLEAN); single = time.perf_counter() - t
    print(f"TRADEOFF, read time for the same 13,050 rows: {len(batches)} part files = {one * 1000:.0f} ms; one file = {single * 1000:.0f} ms")

with tempfile.TemporaryDirectory() as d:
    path = os.path.join(d, "features.parquet")
    seed = "experiments/seeds/aged_1305000.parquet"
    shutil.copy(seed, path)
    for b in batches:
        changed._append_parquet(b, path)
    got = pd.read_parquet(path)
    hist = pd.read_parquet(seed)
    print(f"aged start: {len(got)} rows = {len(hist)} history + {len(got) - len(hist)} new; "
          f"history preserved first and unchanged: {got.iloc[:len(hist)].reset_index(drop=True).equals(hist)}; "
          f"new rows identical and in order: {got.iloc[len(hist):].reset_index(drop=True).equals(expected)}")

print("\n== TRADEOFF: many small files. Read time as part files accumulate (25 rows each) ==")
with tempfile.TemporaryDirectory() as d:
    path = os.path.join(d, "features.parquet")
    done = 0
    for target in (522, 2088, 5220):
        while done < target:
            changed._append_parquet(batches[done % len(batches)], path)
            done += 1
        t = time.perf_counter(); n = len(pd.read_parquet(path)); dt = time.perf_counter() - t
        size = sum(e.stat().st_size for e in os.scandir(path))
        print(f"  {target:5d} part files, {n:7d} rows: read {dt * 1000:7.0f} ms, {size / 1e6:6.1f} MB on disk")
print(f"  for comparison, one file with 1,305,000 rows: {os.path.getsize('experiments/seeds/aged_1305000.parquet') / 1e6:.1f} MB on disk")
