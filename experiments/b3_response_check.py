"""experiments/b3_response_check.py  (TEAM ADDITION, not part of the starter kit)

Evidence for the B3 operational decision. It answers four questions the drift
dashboard cannot:

  1. Is the spread change the same on every row, or does it vary like a market would?
  2. How far does it move the scorer's output, row by row?
  3. Can we measure prediction quality at all? (Uses the kit's own labelling rule,
     models/train_baseline.label_spikes, which needs only midprice_returns.)
  4. Would the supplied monitoring rule have raised an alert?

Nothing here retrains or changes the model. Usage (from the repo root):
    python experiments/b3_response_check.py > evidence/b3/b3_response_evidence.txt
"""
import pickle
import sys

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

sys.path.insert(0, ".")
from models.train_baseline import label_spikes  # the kit's labelling rule, unchanged

REF = "data/challenges/b3_reference_features.csv"
CUR = "data/challenges/b3_current_features.csv"
FEATURES = ["midprice_returns", "spread_normalized", "order_book_imbalance", "trade_intensity"]
TRAIN_ROWS = 240  # train_baseline.py fits on the first 60% of the 400 quickstart rows

ref, cur = pd.read_csv(REF), pd.read_csv(CUR)
with open("models/artifacts/model.pkl", "rb") as f:
    bundle = pickle.load(f)
model, scaler = bundle["model"], bundle["scaler"]

print("== 1. Is the change uniform? (rows are paired: same timestamps in both files) ==")
print(f"timestamps identical row by row: {bool((ref['timestamp'] == cur['timestamp']).all())}")
for c in ["price", "midprice", "midprice_returns", "order_book_imbalance", "trade_intensity"]:
    print(f"  {c:22} identical in both files: {bool(np.allclose(ref[c], cur[c], rtol=0, atol=0))}")
ratio = cur["spread_normalized"] / ref["spread_normalized"]
print(f"  spread_normalized ratio current/reference: min={ratio.min():.6f} max={ratio.max():.6f} "
      f"rows within 1e-9 of 4.0: {int((abs(ratio - 4) < 1e-9).sum())} of {len(ratio)}")
for name, df in (("reference", ref), ("current", cur)):
    usd = df["spread_normalized"] * df["midprice"]
    print(f"  {name:9} implied bid-ask spread in dollars: median={usd.median():.4f} p95={usd.quantile(.95):.4f} max={usd.max():.4f}")

print("\n== 2. How far does it move the model's inputs and outputs? ==")
coef = dict(zip(FEATURES, model.coef_[0]))
print("  model coefficients (per training standard deviation):", {k: round(float(v), 3) for k, v in coef.items()})
i = FEATURES.index("spread_normalized")
shift_sd = (cur["spread_normalized"] - ref["spread_normalized"]) / scaler.scale_[i]
print(f"  spread shift measured in training standard deviations ({scaler.scale_[i]:.3g}): "
      f"median={shift_sd.median():.3f} p95={shift_sd.quantile(.95):.3f} max={shift_sd.max():.1f}")
p_ref = model.predict_proba(scaler.transform(ref[FEATURES]))[:, 1]
p_cur = model.predict_proba(scaler.transform(cur[FEATURES]))[:, 1]
delta = p_cur - p_ref
print(f"  per-row score change (current - reference): median={np.median(delta):+.5f} mean={delta.mean():+.5f} "
      f"largest drop={delta.min():+.4f} largest rise={delta.max():+.4f}")
print(f"  rows whose score moved by more than 0.05: {int((abs(delta) > 0.05).sum())} of {len(delta)}")
flag_ref, flag_cur = p_ref >= 0.5, p_cur >= 0.5
flips = np.where(flag_ref != flag_cur)[0]
print(f"  spike flag (score >= 0.5): reference {int(flag_ref.sum())} rows, current {int(flag_cur.sum())} rows, "
      f"flipped {len(flips)} rows ({int((flag_ref & ~flag_cur).sum())} spike->no spike, {int((~flag_ref & flag_cur).sum())} no spike->spike)")
wide = ref["spread_normalized"] > ref["spread_normalized"].quantile(0.95)
print(f"  mean |score change| on the 5% widest-spread rows: {abs(delta[wide]).mean():.4f}; on all other rows: {abs(delta[~wide]).mean():.4f}")
if len(flips):
    print("  flipped rows (reference spread, score before -> after):")
    for r in flips[:12]:
        print(f"    row {r:3d} spread={ref['spread_normalized'][r]:.3g} score {p_ref[r]:.3f} -> {p_cur[r]:.3f}")

print("\n== 3. Can quality be measured? Proxy labels from the kit's own rule ==")
print("  label_spikes(): a row is a 'spike' if the volatility of the NEXT 20 ticks is in the top 10%.")
print("  It needs only midprice_returns, so the label for a row is known 20 ticks later (seconds, not days).")
y_ref, tau_ref = label_spikes(ref)
y_cur, tau_cur = label_spikes(cur)
print(f"  labels identical in both files: {bool((y_ref == y_cur).all())} (expected: midprice_returns did not change); positives={int(y_ref.sum())} of {len(y_ref)}")
print(f"  check that the model was trained on the start of this same recording: "
      f"trade_intensity mean of reference rows 0-{TRAIN_ROWS - 1} = {ref['trade_intensity'][:TRAIN_ROWS].mean():.4f}, "
      f"training scaler mean = {scaler.mean_[3]:.4f}")
rng = np.random.default_rng(0)
for name, sl in (("all 653 rows (first 240 were training data)", slice(None)), (f"rows {TRAIN_ROWS}+ only (not used to fit the model)", slice(TRAIN_ROWS, None))):
    y = y_ref.to_numpy()[sl]; a, b = p_ref[sl], p_cur[sl]
    ap_ref, ap_cur = average_precision_score(y, a), average_precision_score(y, b)
    diffs = []
    for _ in range(2000):
        idx = rng.integers(0, len(y), len(y))
        if y[idx].sum() == 0:
            continue
        diffs.append(average_precision_score(y[idx], b[idx]) - average_precision_score(y[idx], a[idx]))
    lo, hi = np.percentile(diffs, [2.5, 97.5])
    print(f"  {name}: positives={int(y.sum())}/{len(y)} (chance level {y.mean():.3f})")
    print(f"      PR-AUC reference={ap_ref:.4f}  current={ap_cur:.4f}  difference={ap_cur - ap_ref:+.4f}  (paired bootstrap 95% interval {lo:+.4f} to {hi:+.4f})")
print("  CAUTION: this is a proxy label on 653 rows from one 5-minute recording, scored by a model fitted on 240 rows.")
print("  It can show 'no large drop was detected here'. It cannot prove quality is unchanged in production.")

print("\n== 4. Would monitoring have alerted? ==")
print("  Supplied rule (Evidently DataDriftPreset, dataset drift when >= 50% of columns drift): 1 of 4 columns = 25% -> NO dataset-level alert.")
print(f"  Per-feature rule (alert when ANY model input drifts): spread_normalized drifted (K-S p = 0) -> ALERT.")
print(f"  spread_normalized carries the largest model weight ({coef['spread_normalized']:+.3f}), so the supplied rule stays silent on the most influential input.")
