"""
scoring/score_service.py

A minimal HTTP scoring service. Loads the pickled model produced by
models/train_baseline.py and exposes two endpoints:

  GET  /health          -> {"status": "ok", "model_loaded": bool}   (liveness: the process answers)
  GET  /ready           -> 200 {"ready": true} only when the service can score;
                            503 {"ready": false, "reason": ...} otherwise   [TEAM CHANGE, B2]
  POST /score           -> {"score": float, "spike": bool}
                            body: {"midprice_returns": .., "spread_normalized": ..,
                                    "order_book_imbalance": .., "trade_intensity": ..}

Deliberately framework-light (Flask) and single-file so the whole thing
can be read in one sitting.
"""
import os
import pickle

import pandas as pd
from flask import Flask, jsonify, request

MODEL_PATH = os.environ.get("MODEL_PATH", "models/artifacts/model.pkl")
FEATURE_COLUMNS = ["midprice_returns", "spread_normalized", "order_book_imbalance", "trade_intensity"]

app = Flask(__name__)
_state = {"model": None, "scaler": None}
# TEAM CHANGE (B2): readiness is tracked separately from "the process is up".
_ready = {"ok": False, "reason": "startup not finished"}


def load_model():
    with open(MODEL_PATH, "rb") as f:
        bundle = pickle.load(f)
    _state["model"] = bundle["model"]
    _state["scaler"] = bundle["scaler"]
    print(f"[score_service] loaded model from {MODEL_PATH}")


def self_test():
    """TEAM CHANGE (B2): score one synthetic row, once, right after loading.

    Proves the whole path load -> scale -> predict works, not just that a file
    was opened. It runs at startup only, so the readiness probe itself stays a
    cheap flag check and cannot slow down or overload the service.
    """
    x = pd.DataFrame([{c: 0.0 for c in FEATURE_COLUMNS}])
    prob = float(_state["model"].predict_proba(_state["scaler"].transform(x))[0, 1])
    if not 0.0 <= prob <= 1.0:
        raise ValueError(f"self-test score out of range: {prob}")


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model_loaded": _state["model"] is not None})


@app.route("/ready", methods=["GET"])
def ready():
    """TEAM CHANGE (B2): readiness. 200 only if a scoring request would work.

    /health above is left exactly as supplied: it answers "is the process alive".
    This endpoint answers "should traffic be sent here". The Compose healthcheck
    now calls this one, so a scorer that cannot score is reported unhealthy.
    """
    if _ready["ok"]:
        return jsonify({"ready": True, "model_path": MODEL_PATH})
    return jsonify({"ready": False, "reason": _ready["reason"], "model_path": MODEL_PATH}), 503


@app.route("/score", methods=["POST"])
def score():
    if _state["model"] is None:
        return jsonify({"error": "model not loaded"}), 503

    payload = request.get_json(force=True)
    missing = [c for c in FEATURE_COLUMNS if c not in payload]
    if missing:
        return jsonify({"error": f"missing fields: {missing}"}), 400

    x = pd.DataFrame([{c: payload[c] for c in FEATURE_COLUMNS}])
    x_scaled = _state["scaler"].transform(x)
    prob = float(_state["model"].predict_proba(x_scaled)[0, 1])
    return jsonify({"score": prob, "spike": prob >= 0.5})


if __name__ == "__main__":
    # TEAM CHANGE (B2): the supplied code caught FileNotFoundError, printed a
    # warning and carried on with /health still answering 200. We keep the
    # process up (a restart cannot fix a wrong path, and a live process can
    # still be inspected), but record WHY it cannot score so /ready returns 503.
    try:
        load_model()
        self_test()
        _ready.update(ok=True, reason=None)
        print("[score_service] READY: model loaded and self-test score succeeded")
    except Exception as exc:  # missing file, unreadable pickle, or a model that cannot predict
        _state.update(model=None, scaler=None)
        _ready.update(ok=False, reason=f"{type(exc).__name__}: {exc}")
        print(f"[score_service] NOT READY: cannot score with MODEL_PATH={MODEL_PATH} "
              f"({_ready['reason']}). /health stays 200 (process alive); /ready returns 503.")
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 8000)))
