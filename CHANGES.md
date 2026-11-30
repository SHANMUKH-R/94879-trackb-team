# CHANGES: what differs from the unmodified starter kit

Working copy of the 94-879 Track B starter kit. Everything not listed here is byte-identical to the kit.
The exact line-by-line difference is in `CHANGES.patch` (made with `diff -ru` against the untouched kit).

The changes, scripts and runs listed here are dated 2026-11-18, 2026-11-19 and 2026-11-29 and were all
made on one laptop (Apple M4 Pro, macOS 27.2, Python 3.12.14, Docker Desktop 28.3.3).

## 1. Kit files we modified (3 files)

| File | Challenge | What changed | Why |
|---|---|---|---|
| `features/featurizer.py` | B1 | `_append_parquet` now writes only the new 25 rows as one small part file inside a folder at the same path (`data/processed/features.parquet/`). It no longer re-reads and rewrites the whole history on every flush. One added `import time`. | The full rewrite made each flush slower as history grew; measured as the bottleneck. |
| `scoring/score_service.py` | B2 | New `GET /ready` endpoint: 200 only when the model loaded AND one self-test score succeeded at startup, otherwise 503 with the reason. Startup now records why it cannot score. `/health` and `/score` answer exactly as before. One behaviour difference at startup: the kit caught only a missing file; we catch any load or self-test error (for example a corrupt model file), so the container now stays up and reports not ready where the kit's would have crashed. Only the missing-file case has been run; the corrupt-file path is untested. | `/health` returned 200 even with no model, so a scorer that could not score looked healthy. |
| `docker/compose.yaml` | B2 | The scorer healthcheck calls `/ready` instead of `/health`. Intervals and retries unchanged. | So Docker reports "unhealthy" when the scorer cannot score. |

Not modified on purpose: `docker/compose.b2-broken.yaml` (the instructor's fault stays as our test case),
`models/train_baseline.py`, `monitoring/drift_report.py`, `scripts/replay.py`, the Dockerfile, `requirements.txt`, all data files.
B3 has no code change to the kit: the response is an operational decision supported by added analysis scripts.

## 2. Files we added (none of these replace kit files)

| Path | Purpose |
|---|---|
| `experiments/b1_run.sh` | One controlled B1 run from a clean Kafka state; saves lag samples, Kafka CLI snapshots, logs. `FEATURIZER=` picks the code, `SEED_PARQUET=` sets the starting history. |
| `experiments/b1_lag_sampler.py` | Samples CURRENT-OFFSET, LOG-END-OFFSET, LAG and featurizer CPU every second. |
| `experiments/b1_fix_comparison.sh` | The interleaved before/after series (10 runs). |
| `experiments/b1_flush_bench.py` | Times one flush at four history sizes for both versions; checks the output stays correct. |
| `experiments/b1_summarize.py` | Builds the before/after table from the raw run files. |
| `experiments/kit_original/featurizer.py` | Byte-identical copy of the kit's featurizer, used for the "before" runs. |
| `experiments/make_seed_parquet.py`, `experiments/seeds/` | Builds the history files used as controlled starting states. |
| `experiments/b2_capture.sh` | Deploys the scorer in base or broken config and records status, config, `/health`, `/ready`, a real `/score`, probes, logs. |
| `experiments/b3_summary.py` | Text version of the drift comparison (per-feature tests, statistics, score distribution). |
| `experiments/b3_response_check.py` | Evidence for the B3 decision: uniformity of the change, per-row score movement, proxy-label quality check, alert rules. |
| `evidence/` | Saved output of every run we cite. |

## 3. How to reproduce

Setup is the kit's own README (Python 3.11 or 3.12 venv, `pip install -r requirements.txt`, Docker running,
quickstart steps to train `models/artifacts/model.pkl`). Run everything from the repository root.

```bash
# B2: four states = {supplied code, changed code} x {base config, broken config}. The changed-code pair:
experiments/b2_capture.sh my-check-broken broken     # expect: unhealthy after ~55 s, /ready 503, /score 503
experiments/b2_capture.sh my-check-base base         # expect: healthy, /ready 200, /score 200
# (the supplied-code pair needs the kit's score_service.py and compose.yaml restored first)

# B3
python monitoring/drift_report.py --reference data/challenges/b3_reference_features.csv --current data/challenges/b3_current_features.csv
python experiments/b3_summary.py
python experiments/b3_response_check.py

# B1: flush timing without Kafka, then the full before/after series (about 25 minutes)
python experiments/b1_flush_bench.py
experiments/b1_fix_comparison.sh my-comparison
python experiments/b1_summarize.py evidence/b1/my-comparison/*/
```

## 4. Where the evidence is

| Challenge | Files |
|---|---|
| Baseline | `evidence/baseline/` (cite `06-smoke-test.txt`) |
| B1 diagnosis (Nov 19) | `evidence/b1/SUMMARY.md` and the run folders beside it |
| B1 fix (Nov 29) | `evidence/b1/fix-2026-11-29/`: `00-PREDICTIONS...md` (written before the fix ran), `01-flush-benchmark.txt`, `03-before-after-table.txt`, one folder per run |
| B2 diagnosis (Nov 19) | `evidence/b2/b2_symptom_and_diagnosis.txt` |
| B2 fix (Nov 29) | `evidence/b2/fix-2026-11-29/1-...txt` to `4-...txt` |
| B3 | `evidence/b3/b3_summary.txt`, `evidence/b3/b3_response_evidence.txt`, `evidence/b3/evidently_datadrift.json`, `reports/drift_report.html` |

## 5. Known limits of these changes

- B1: the output is now a folder of many small files (522 per 13,050 rows). It reads more slowly and takes more disk than one file, so it needs periodic compaction, which we have not built.
- B1: the backlog only appears on this laptop when the history file is already large. That starting state is our calibration, not the kit's documented clean start.
- B2: `/ready` proves the model can produce a score. It says nothing about whether the scores are good (that is B3).
- B2: Docker Compose only reports "unhealthy"; nothing here restarts or reroutes automatically.
- Everything was run on one machine. Repeat counts are in the evidence tables.
