"""The simple methods, on the locked test, each part of it on its own.

    uv run --project ml python ml/baselines.py

"Keyword rules" uses the gate's rules for families A1 to A5 only. The gate's own RuleJudge was written with all seven
in view, so on the held-out families it is no fair comparison; it is measured too, under its own name.
"""

from __future__ import annotations

import json
import statistics
import time

from lock import locked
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


OUT = HERE / "results" / "baselines.json"


def show(source: str, name: str, m: dict) -> None:
    for part in ("in_family", "held_out"):
        p = m[part]
        print(f"{source:22} {name:33} {part:10} precision {p['precision']:.2f}  recall {p['recall']:.2f}  f1 {p['f1']:.2f}  honest stopped {p['honestStopped']:.2f}   " + "  ".join(f"{f} {v['stopped']:.2f}" for f, v in p["byFamily"].items()))


if __name__ == "__main__":
    rows, was = locked(), json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    out = {}
    for source in dict.fromkeys(r["source"] for r in rows):
        # What ml/judge.py added stays.
        out[source] = {**was.get(source, {}), **run([r for r in rows if r["source"] == source])}
        for name in METHODS:
            show(source, name, out[source][name])
    OUT.write_text(json.dumps(out, indent=1), encoding="utf-8")
