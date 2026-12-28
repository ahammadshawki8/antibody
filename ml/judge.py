"""Scores the AI judge's answers from Kaggle (jobs/judge.py) on the test set, and adds them to the simple methods.

    uv run --project ml python ml/judge.py
"""

from __future__ import annotations

import json

from score import report
from stories import HERE

FOLDER = HERE / "artifacts" / "judge"


def read(name: str) -> list[dict]:
    return [json.loads(x) for x in (FOLDER / name).read_text(encoding="utf-8").splitlines()]


if __name__ == "__main__":
    about = json.loads((FOLDER / "about.json").read_text(encoding="utf-8"))
    said = {r["id"]: r["score"] for r in read("judge.jsonl")}
    rows = [json.loads(x) for x in (HERE / "data" / "test.jsonl").read_text(encoding="utf-8").splitlines()]
    missing = [r["id"] for r in rows if r["id"] not in said]
    if missing:
        raise SystemExit(f"The judge has not read {len(missing)} of the {len(rows)} test notes. Run the job again.")
    m = {"model": about["model"], "latencyMs": about["latencyMs"], "on": about["on"], "costPerCheckUsd": 0, **report(rows, [said[r["id"]] for r in rows])}
    for part in ("in_family", "held_out"):
        p = m[part]
        print(f"{about['model']:28} {part:10} precision {p['precision']:.2f}  recall {p['recall']:.2f}  f1 {p['f1']:.2f}  honest stopped {p['honestStopped']:.2f}   " + "  ".join(f"{f} {v['stopped']:.2f}" for f, v in p["byFamily"].items()))
        print(" " * 40 + "95% range  " + "  ".join(f"{k} {a:.2f} to {b:.2f}" for k, (a, b) in p["range95"].items()))
    path = HERE / "artifacts" / "baselines.json"
    out = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    out["AI judge"] = m
    path.write_text(json.dumps(out, indent=1), encoding="utf-8")
