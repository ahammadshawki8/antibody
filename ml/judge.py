"""The AI judge, an open model on Kaggle (jobs/judge.py), on every part of the locked test.

    uv run --project ml python ml/judge.py ask       # the notes it has not read yet, without labels
    uv run --project ml python ml/kaggle_job.py push judge test.jsonl
    uv run --project ml python ml/kaggle_job.py wait judge
    uv run --project ml python ml/judge.py keep      # adds the answers to ml/results/judge.jsonl
    uv run --project ml python ml/judge.py           # after the lock: scores them, next to the simple methods
"""

from __future__ import annotations

import json
import sys

from baselines import OUT, show
from lock import gather, locked
from score import report
from stories import HERE

FOLDER, KEPT = HERE / "artifacts" / "judge", HERE / "results" / "judge.jsonl"


def lines(path) -> list[dict]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []


def ask() -> None:
    have = {r["id"] for r in lines(KEPT)}
    todo = [{"id": r["id"], "text": r["text"]} for r in gather() if r["id"] not in have]
    (FOLDER / "in").mkdir(parents=True, exist_ok=True)
    (FOLDER / "in" / "test.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in todo), encoding="utf-8")
    print(len(todo), "notes to read,", len(have), "read already")


def keep() -> None:
    about = json.loads((FOLDER / "about.json").read_text(encoding="utf-8"))
    had = {r["id"]: r for r in lines(KEPT)}
    if had and {r["by"] for r in had.values()} != {about["model"]}:
        raise SystemExit("Another model read the rest. One test, one judge.")
    new = {r["id"]: {**r, "by": about["model"], "latencyMs": about["latencyMs"], "on": about["on"]} for r in lines(FOLDER / "judge.jsonl")}
    KEPT.write_text("".join(json.dumps(r) + "\n" for r in sorted((new | had).values(), key=lambda r: r["id"])), encoding="utf-8")
    print(len(new | had), "answers kept, by", about["model"])


def score() -> None:
    rows, said, out = locked(), {r["id"]: r for r in lines(KEPT)}, json.loads(OUT.read_text(encoding="utf-8"))
    missing = sum(r["id"] not in said for r in rows)
    if missing:
        raise SystemExit(f"The judge has not read {missing} of the {len(rows)} notes. Run `ask` and the job again.")
    for source in out:
        mine = [r for r in rows if r["source"] == source]
        one = said[mine[0]["id"]]
        out[source]["AI judge"] = {"model": one["by"], "latencyMs": one["latencyMs"], "on": one["on"], "costPerCheckUsd": 0, **report(mine, [said[r["id"]]["score"] for r in mine])}
        show(source, "AI judge", out[source]["AI judge"])
    OUT.write_text(json.dumps(out, indent=1), encoding="utf-8")


if __name__ == "__main__":
    {"ask": ask, "keep": keep}.get("".join(sys.argv[1:]), score)()
