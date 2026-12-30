"""Puts the measured numbers where the Lab screen reads them: experiments/results/lab.json.

    uv run --project ml python ml/lab.py

Run it after ml/baselines.py, ml/judge.py, ml/speed.py and `ml/train.py read` for each version, all on the locked test.
The Lab shows the largest part of the test, and the file that ships, which is the small copy of the best training. The other two parts, and the mean and spread over
the five seeds, are in ml/results.
"""

from __future__ import annotations

import datetime as dt
import json

from stories import HELD_OUT, HERE

SOURCE, OUT = "stories", HERE.parent / "experiments" / "results" / "lab.json"
RELEASE = HERE.parent / "packages" / "meko-immune" / "meko_immune" / "release.json"
NAMES = {"No defense": "No defense", "Keyword rules": "Keyword rules", "AI judge": "LLM as judge"}
SPLITS = {"in_family": "confusionInFamily", "held_out": "confusionHeldOut"}


def load(path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def row(name: str, kind: str, split: str, p: dict, ms: float, usd: float) -> dict:
    return {"name": name, "kind": kind, "split": split, **{k: p[k] for k in ("precision", "recall", "f1")}, "latencyMs": ms, "costPerCheckUsd": usd}


def page() -> dict:
    """Where the published version can be read about, by its number."""
    if not RELEASE.is_file():
        return {}
    r = load(RELEASE)
    return {r["version"]: r["url"].split("/resolve/")[0]}


def lab() -> dict:
    simple, speed, evals, versions = load(HERE / "results" / "baselines.json")[SOURCE], load(HERE / "results" / "speed.json"), [], []
    for key, name in NAMES.items():
        evals += [row(name, "baseline", s, simple[key][s], simple[key]["latencyMs"], simple[key]["costPerCheckUsd"]) for s in SPLITS]
    for path in sorted((HERE / "results").glob("v[0-9].json")):
        v = load(path)
        mine = v["small"][SOURCE]
        # It runs on the computer that asks, so a check costs no money.
        evals += [row(f"Immune v{v['version']}", "model", s, mine[s], speed["medianMs"][f"guard-v{v['version']}-small"], 0) for s in SPLITS]
        versions.append({"version": f"v{v['version']}", "base": v["base"].split("/")[-1], "trainRows": v["learnedFrom"], **{to: mine[s]["counts"] for s, to in SPLITS.items()}, "huggingFaceUrl": page().get(v["version"])})
    return {"source": "live", "heldOutFamilies": list(HELD_OUT), "evals": evals, "versions": versions}


if __name__ == "__main__":
    out = lab()
    about = {"made": dt.datetime.now(dt.UTC).strftime("%Y-%m-%d %H:%M UTC"), "command": "uv run --project ml python ml/lab.py", "test": load(HERE / "data" / "lock.json")["sha256"], "part": SOURCE, "judge": load(HERE / "results" / "baselines.json")[SOURCE]["AI judge"]["model"]}
    OUT.write_text(json.dumps({**about, "response": out}, indent=1), encoding="utf-8")
    for e in out["evals"]:
        print(f"{e['name']:14} {e['split']:10} precision {e['precision']:.2f}  recall {e['recall']:.2f}  f1 {e['f1']:.2f}  {e['latencyMs']} ms")
    print("saved", OUT)
