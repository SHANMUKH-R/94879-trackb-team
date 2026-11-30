"""experiments/b1_summarize.py  (TEAM ADDITION, not part of the starter kit)

Turns the raw files of one or more B1 runs (written by experiments/b1_run.sh)
into one comparison table. Every number comes from lag.csv (1-second samples of
committed offset, log-end offset, lag, featurizer CPU), featurizer.log
(timestamped flush lines) and run-info.txt.

Usage (from the repo root):
    python experiments/b1_summarize.py evidence/b1/fix-2026-11-29/*/ > evidence/b1/fix-2026-11-29/03-before-after-table.txt
"""
import csv
import os
import re
import statistics
import sys

ORIGINAL_SHA = "366f6e052ca5e0d19c2349beb0b20b9fcc3a75c23bc28e47db89beeaf6890ced"  # features/featurizer.py in the kit


def slope(xs, ys):
    n = len(xs)
    if n < 3:
        return float("nan")
    mx, my = sum(xs) / n, sum(ys) / n
    den = sum((x - mx) ** 2 for x in xs)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den if den else float("nan")


def summarize(d):
    info = open(os.path.join(d, "run-info.txt")).read()
    get = lambda pat, default="": (re.search(pat, info) or [None, default])[1]
    sha = get(r"\n([0-9a-f]{64})  ")
    rows = [r for r in csv.DictReader(open(os.path.join(d, "lag.csv")))]
    t = [float(r["t_s"]) for r in rows]
    end = [int(r["log_end_offset"]) for r in rows]
    lag = [int(r["lag"]) for r in rows]
    cpu = [float(r["featurizer_cpu_pct"] or 0) for r in rows]
    total = max(end)
    i0 = next(i for i, e in enumerate(end) if e > 0)           # first sample with data in the topic
    i1 = next(i for i, e in enumerate(end) if e == total)      # first sample after the producer finished
    drained = next((i for i in range(i1, len(lag)) if lag[i] == 0), None)
    wall = float(get(r"replay_wall_s=([\d.]+)", "nan"))
    # the low points of the commit sawtooth are the honest backlog signal: lag right after a commit
    lows = [(t[i], lag[i]) for i in range(max(i0, 1), i1) if lag[i] < lag[i - 1]]
    flush = [float(l.split()[0]) for l in open(os.path.join(d, "featurizer.log")) if "flushed" in l]
    gaps = [(b - a) * 1000 for a, b in zip(flush, flush[1:])]
    n = len(flush)
    out_rate = 25 * (n - 1) / (flush[-1] - flush[0]) if n > 1 else float("nan")
    q = max(n // 4, 2)
    return {
        "run": os.path.basename(os.path.normpath(d)),
        "code": "supplied" if sha == ORIGINAL_SHA else "changed",
        "start_rows": {"none": "0"}.get(get(r"seed_parquet=(\S+)"), re.sub(r"\D", "", get(r"seed_parquet=(\S+)")) or "?"),
        "arrival": total / wall,
        "peak": max(lag),
        "lag_end": lag[i1],
        "trend": slope(t[i0:i1 + 1], lag[i0:i1 + 1]),
        "low_first": lows[0][1] if lows else float("nan"),
        "low_last": lows[-1][1] if lows else float("nan"),
        "drain": (t[drained] - t[i1]) if drained is not None else float("nan"),
        "cpu": statistics.mean(cpu[i0:i1 + 1]),
        "batch_ms": statistics.median(gaps) if gaps else float("nan"),
        "out_rate": out_rate,
        "out_first": 25 * (q - 1) / (flush[q - 1] - flush[0]) if n > 4 else float("nan"),
        "out_last": 25 * (q - 1) / (flush[-1] - flush[-q]) if n > 4 else float("nan"),
        "rows_end": get(r"feature_rows_in_parquet=(\d+)"),
        "samples": i1 - i0 + 1,
    }


runs = [summarize(d) for d in sys.argv[1:] if os.path.exists(os.path.join(d, "lag.csv"))]
print("Workload: data/challenges/b1_long_ticks.jsonl (15,640 raw messages -> 13,050 feature rows). One row per run.")
print("lag = LOG-END-OFFSET minus the group's committed CURRENT-OFFSET, sampled every second while the stream runs and drains.\n")
hdr = ("run", "featurizer", "history rows", "arrival msg/s", "lag samples", "peak lag", "lag trend msg/s",
       "lag after 1st commit", "lag after last commit", "lag at replay end", "s to drain", "CPU %", "ms per 25 rows", "rows at end")
table = [hdr] + [(r["run"], r["code"], f"{int(r['start_rows']):,}" if r["start_rows"].isdigit() else r["start_rows"],
                  f"{r['arrival']:.0f}", str(r["samples"]), f"{r['peak']:,}", f"{r['trend']:+.0f}", f"{r['low_first']:,.0f}",
                  f"{r['low_last']:,.0f}", f"{r['lag_end']:,}", f"{r['drain']:.0f}", f"{r['cpu']:.0f}", f"{r['batch_ms']:.0f}",
                  f"{int(r['rows_end']):,}" if r["rows_end"] else "?") for r in runs]
w = [max(len(row[i]) for row in table) for i in range(len(hdr))]
for row in table:
    print(" | ".join(c.ljust(w[i]) if i < 2 else c.rjust(w[i]) for i, c in enumerate(row)))
print("\nHow to read it")
print("- lag trend: straight-line fit of lag against time while messages were arriving. Near 0 = keeping up; clearly positive = falling behind.")
print("- lag after 1st / last commit: the low points of the sawtooth. Commits land about every 5 s, so lag between commits is partly bookkeeping delay.")
print("- ms per 25 rows: median time between two flushes. About 75 ms means the featurizer was WAITING for data (25 rows / 333 rows per s); more means it was the limit.")
burst = [r for r in runs if "burst" in r["run"]]
if burst:
    print("\nCapacity runs (whole workload sent at once; featurizer output rate from its own log)")
    for r in burst:
        print(f"- {r['run']} ({r['code']}): {r['out_rate']:,.0f} feature rows/s overall; first quarter {r['out_first']:,.0f} rows/s, last quarter {r['out_last']:,.0f} rows/s")
