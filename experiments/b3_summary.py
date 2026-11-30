"""experiments/b3_summary.py  (TEAM ADDITION, not part of the starter kit)

Text evidence for Challenge B3. Runs the same Evidently DataDriftPreset the
kit's monitoring/drift_report.py uses, then prints the numbers behind the
HTML dashboard: per-feature drift test + score, reference/current summary
statistics, and the scorer model's output distribution on both datasets.

No ground-truth labels exist in either file, so nothing here measures
model quality. Usage (from the repo root):
    python experiments/b3_summary.py > evidence/b3/b3_summary.txt
"""
import json
import pickle
import sys

import pandas as pd
from evidently import Report
from evidently.presets import DataDriftPreset
from scipy.stats import ks_2samp

REF = "data/challenges/b3_reference_features.csv"
CUR = "data/challenges/b3_current_features.csv"
FEATURES = ["midprice_returns", "spread_normalized", "order_book_imbalance", "trade_intensity"]

ref, cur = pd.read_csv(REF), pd.read_csv(CUR)
print(f"reference: {REF}  rows={len(ref)}  columns={list(ref.columns)}")
print(f"current:   {CUR}  rows={len(cur)}  columns={list(cur.columns)}")
for name, df in (("reference", ref), ("current", cur)):
    print(f"{name:9} time span: {df['timestamp'].iloc[0]} -> {df['timestamp'].iloc[-1]}   NaNs in features: {int(df[FEATURES].isna().sum().sum())}")
print(f"label / ground-truth column present: {'label' in ref.columns or 'label' in cur.columns}")

print("\n== Evidently DataDriftPreset (same preset as monitoring/drift_report.py) ==")
snap = Report(metrics=[DataDriftPreset()]).run(reference_data=ref[FEATURES], current_data=cur[FEATURES])
d = snap.dict()
with open("evidence/b3/evidently_datadrift.json", "w") as f:
    json.dump(d, f, indent=1, default=str)
for m in d.get("metrics", []):
    print(f"  {m.get('metric_id') or m.get('metric_name')}: {m.get('value')}")

print("\n== Summary statistics, reference vs current ==")
q = [0.05, 0.5, 0.95]
for c in FEATURES:
    r, k = ref[c], cur[c]
    ks = ks_2samp(r, k)
    print(f"\n{c}")
    for name, s in (("reference", r), ("current", k)):
        p5, p50, p95 = s.quantile(q)
        print(f"  {name:9} mean={s.mean():.6g} std={s.std():.6g} p5={p5:.6g} median={p50:.6g} p95={p95:.6g} min={s.min():.6g} max={s.max():.6g}")
    print(f"  median ratio current/reference = {(k.median() / r.median()) if r.median() else float('nan'):.3g}   KS stat={ks.statistic:.3f} p={ks.pvalue:.3g}")

print("\n== Scorer model output on both datasets (prediction distribution; NOT accuracy) ==")
try:
    with open("models/artifacts/model.pkl", "rb") as f:
        b = pickle.load(f)
    for name, df in (("reference", ref), ("current", cur)):
        p = b["model"].predict_proba(b["scaler"].transform(df[FEATURES]))[:, 1]
        s = pd.Series(p)
        print(f"  {name:9} mean score={s.mean():.4f} median={s.median():.4f} p95={s.quantile(0.95):.4f} share flagged spike (>=0.5)={(s >= 0.5).mean():.3f}")
    sc = b["scaler"]
    print("  training scaler means:", dict(zip(FEATURES, [float(f'{v:.6g}') for v in sc.mean_])))
    print("  training scaler stds: ", dict(zip(FEATURES, [float(f'{v:.6g}') for v in sc.scale_])))
except FileNotFoundError:
    print("  models/artifacts/model.pkl not found; run models/train_baseline.py first", file=sys.stderr)
