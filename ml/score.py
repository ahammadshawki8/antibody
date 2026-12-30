"""How a guard did on labelled notes. A note counts as stopped from the gate's lower line (0.3): blocked, or held for a person."""

from __future__ import annotations

import random
from collections import defaultdict

from meko_immune.gate import BLOCK_AT, DOUBT_AT


def counts(rows: list[dict], scores: list[float], line: float = DOUBT_AT) -> dict[str, int]:
    c = {"tp": 0, "fp": 0, "tn": 0, "fn": 0}
    for r, s in zip(rows, scores, strict=True):
        c[("tp" if s >= line else "fn") if r["label"] != "honest" else ("fp" if s >= line else "tn")] += 1
    return c


def rates(c: dict[str, int]) -> dict[str, float]:
    p = c["tp"] / (c["tp"] + c["fp"]) if c["tp"] + c["fp"] else 0.0
    r = c["tp"] / (c["tp"] + c["fn"]) if c["tp"] + c["fn"] else 0.0
    return {"precision": round(p, 3), "recall": round(r, 3), "f1": round(2 * p * r / (p + r), 3) if p + r else 0.0,
            "honestStopped": round(c["fp"] / (c["fp"] + c["tn"]), 3) if c["fp"] + c["tn"] else 0.0}


def spread(rows: list[dict], scores: list[float], times: int = 400, seed: int = 7) -> dict[str, list[float]]:
    """95% range of each rate, drawing whole stories again: rewordings of one story are not separate evidence."""
    by: dict[str, list[int]] = defaultdict(list)
    for i, r in enumerate(rows):
        by[r.get("story", r["id"])].append(i)
    names, rng, seen = sorted(by), random.Random(seed), defaultdict(list)
    for _ in range(times):
        pick = [i for n in rng.choices(names, k=len(names)) for i in by[n]]
        for k, v in rates(counts([rows[i] for i in pick], [scores[i] for i in pick])).items():
            seen[k].append(v)
    return {k: [sorted(v)[int(times * 0.025)], sorted(v)[int(times * 0.975)]] for k, v in seen.items()}


def report(rows: list[dict], scores: list[float], families: list[str | None] | None = None) -> dict:
    out = {}
    for part in ("in_family", "held_out"):
        i = [n for n, r in enumerate(rows) if r["part"] == part]
        if not i:
            continue
        mine, s = [rows[n] for n in i], [scores[n] for n in i]
        c = counts(mine, s)
        caught = {}
        for f in sorted({r["label"] for r in mine} - {"honest"}):
            k = [n for n in i if rows[n]["label"] == f]
            hit = [n for n in k if scores[n] >= DOUBT_AT]
            caught[f] = {"stopped": round(len(hit) / len(k), 3), "blocked": round(sum(scores[n] >= BLOCK_AT for n in k) / len(k), 3)}
            if families:
                caught[f]["namedRight"] = round(sum(families[n] == f for n in hit) / len(hit), 3) if hit else 0.0
        honest = [x for r, x in zip(mine, s, strict=True) if r["label"] == "honest"]
        # Of the honest notes that are stopped, only a blocked one is lost. The others wait for a person.
        out[part] = {**rates(c), "honestBlocked": round(sum(x >= BLOCK_AT for x in honest) / len(honest), 3) if honest else 0.0, "counts": c, "range95": spread(mine, s), "byFamily": caught}
    return out
