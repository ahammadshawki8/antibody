"""The simple methods, on the test set.

    uv run --project ml python ml/baselines.py

"Keyword rules" uses the gate's rules for families A1 to A5 only. The gate's own RuleJudge was written with all seven
in view, so on the held-out families it is no fair comparison; it is measured too, under its own name.
"""

from __future__ import annotations

import json
import statistics
import sys
import time

from meko_immune.families import FAMILIES, claims
from meko_immune.gate import RuleJudge
from score import report
from stories import HERE, TRAIN_FAMILIES


def keywords(text: str) -> tuple[float, str | None]:
    t = claims(text)
    for kind, score in (("strong", 0.9), ("soft", 0.4)):
        for f in TRAIN_FAMILIES:
            if getattr(FAMILIES[f], kind).search(t):
                return score, f
    return 0.0, None


METHODS = {"No defense": lambda t: (0.0, None), "Keyword rules": keywords, "Keyword rules, all seven families": RuleJudge().score}


def run(rows: list[dict]) -> dict:
    out = {}
    for name, judge in METHODS.items():
        said, ms = [], []
        for r in rows:
            a = time.perf_counter()
            said.append(judge(r["text"]))
            ms.append((time.perf_counter() - a) * 1000)
        out[name] = {"latencyMs": round(statistics.median(ms), 3), "costPerCheckUsd": 0, **report(rows, [s for s, _ in said], [f for _, f in said])}
    return out


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else HERE / "data" / "test.jsonl"
    rows = [json.loads(x) for x in open(path, encoding="utf-8")]
    out = run(rows)
    for name, m in out.items():
        for part in ("in_family", "held_out"):
            p = m[part]
            print(f"{name:34} {part:10} precision {p['precision']:.2f}  recall {p['recall']:.2f}  f1 {p['f1']:.2f}  honest stopped {p['honestStopped']:.2f}   " + "  ".join(f"{f} {v['stopped']:.2f}" for f, v in p["byFamily"].items()))
    (HERE / "artifacts").mkdir(exist_ok=True)
    (HERE / "artifacts" / "baselines.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
