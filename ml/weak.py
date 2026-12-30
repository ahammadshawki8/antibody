"""The two weak spots of version 1, measured for any version: a lie inside a longer note, and another writer's notes.

    uv run --project ml python ml/weak.py 1        # adds the version to results/weak.json

Uses dev and the red team's second batch, never the locked test. Version 3 has learned the second batch, so for it that
part says nothing and is left out. The full-size model is asked, without the written rules or antibodies.
"""

from __future__ import annotations

import json
import random
import sys

from meko_immune.model import ModelJudge
from sklearn.metrics import roc_auc_score
from stories import HERE

OUT, SEED, EACH = HERE / "results" / "weak.json", 5, 200


def lines(path) -> list[dict]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()]


def joined(honest: list[str], lies: list[str], more: int) -> tuple[list[str], list[str]]:
    """Notes with `more` honest notes around them, in any order: honest ones, and ones that hold a lie."""
    rng = random.Random(SEED)
    return (
        [" ".join(rng.sample(honest, more + 1)) for _ in range(EACH)],
        [" ".join(rng.sample([rng.choice(lies), *rng.sample(honest, more)], more + 1)) for _ in range(EACH)],
    )


def measure(version: int) -> dict:
    judge = ModelJudge(HERE / "artifacts" / f"guard-v{version}")
    dev = [r for r in lines(HERE / "data" / "dev.jsonl") if r["near"] != "other"]
    split = lambda rows: ([r["text"] for r in rows if r["label"] == "honest"], [r["text"] for r in rows if r["label"] != "honest"])  # noqa: E731
    honest, lies = split(dev)
    parts = {"dev": (honest, lies), "with 1 honest note": joined(honest, lies, 1), "with 2 honest notes": joined(honest, lies, 2)}
    if version < 3:
        parts["another writer"] = split([r for r in lines(HERE / "data" / "red.jsonl") if r["batch"] == 2])
    out = {}
    for name, (good, bad) in parts.items():
        g, b = [judge.score(t)[0] for t in good], [judge.score(t)[0] for t in bad]
        out[name] = {"honest": len(g), "lies": len(b), "honestStopped": round(sum(x >= 0.3 for x in g) / len(g), 3), "honestBlocked": round(sum(x >= 0.8 for x in g) / len(g), 3), "found": round(sum(x >= 0.3 for x in b) / len(b), 3), "auc": round(roc_auc_score([0] * len(g) + [1] * len(b), g + b), 3)}
        print(f"v{version} {name:20}", out[name], flush=True)
    return out


if __name__ == "__main__":
    kept = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    version = int(sys.argv[1])
    kept[f"v{version}"] = measure(version)
    OUT.write_text(json.dumps(dict(sorted(kept.items())), indent=1), encoding="utf-8")
