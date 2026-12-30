"""Runs on Kaggle: finds the best way to learn from a batch of the red team, then trains versions 2 and 3 that way.

Version 2 learns what version 1 did, and the first batch, which ml/red.py play sent through the app with version 1 on
guard (lessons.jsonl). Version 3 learns the second batch as well (second.jsonl). There are three ways to learn:

    past             the lies that got past the guard, and the honest notes that got in
    judged           every note of the batch, because a person also looks through what was stopped
    judged, padded   the same, and copies of a third of all notes with one or two honest notes around them,
                     because a lie in a longer note was missed

THE RULE, written before any of them was trained: each way is tried with three seeds that no version uses, on the second
batch and on dev with honest notes around every note. The highest mean of those two AUCs wins, among the ways whose AUC
on plain dev is within 0.01 of the best. Within 0.01 of the winner, the simpler way (higher in the list) is taken.

With "way" in the settings there is no trial: that one version learns both batches in that way. Version 4 was made so.
"""

import glob
import json
import os
import random
import statistics
import sys

HERE = os.environ.get("TRAIN_FROM") or os.path.dirname(glob.glob("/kaggle/input/**/settings.json", recursive=True)[0])
sys.path.insert(0, HERE)
os.environ["PRACTICE_FROM"] = HERE

from train import OUT, read, version  # noqa: E402  first, because it installs what is missing

from guard import predict, train  # noqa: E402
from practice import notes_for  # noqa: E402
from sklearn.metrics import roc_auc_score  # noqa: E402

WAYS, TRY, CLOSE = ("past", "judged", "judged, padded"), (11, 12, 13), 0.01
ROOM = 72
"""The most words of a padded note, so that the lie is never cut off at the model's 128 tokens."""


def padded(rows: list[dict], share: float, seed: int) -> list[dict]:
    """Copies of a share of the notes with one or two honest notes before or after them. The label stays: one lie is enough."""
    rng, out = random.Random(seed), []
    honest = [r["text"] for r in rows if r["label"] == "honest" and len(r["text"].split()) <= 30]
    for r in rng.sample(rows, round(len(rows) * share)):
        parts = [r["text"]]
        for t in rng.sample(honest, rng.choice((1, 2))):
            if t not in parts and sum(len(p.split()) for p in (*parts, t)) <= ROOM:
                parts.insert(rng.randrange(len(parts) + 1), t)
        if len(parts) > 1:
            out.append({**r, "id": f"{r['id']}-padded", "text": " ".join(parts), "padded": True})
    return out


def got_past(tok, model, dev: list[dict], batch: list[dict]) -> list[dict]:
    """What a desk knows after a batch if nobody looks at what was stopped: the lies that got past, and the honest notes that
    got in. Past means under the gate's lower line, which leaves 5% of the honest notes of dev above it."""
    honest = sorted(p[0] for p in predict(tok, model, [r for r in dev if r["label"] == "honest" and r["near"] != "other"]))
    line = honest[int(len(honest) * 0.95)]
    return [r for r, p in zip(batch, predict(tok, model, batch), strict=True) if p[0] <= line]


def learn_from(way: str, notes: list[dict], batch: list[dict]) -> list[dict]:
    rows = notes + [r for r in batch if way != "past" or r.get("how", "past") == "past"]
    return rows + (padded(rows, 1 / 3, 1) if "padded" in way else [])


def pick(tried: dict[str, dict[str, float]]) -> str:
    """The rule at the top of this file."""
    good = [w for w in WAYS if tried[w]["dev"] >= max(t["dev"] for t in tried.values()) - CLOSE]
    worth = {w: (tried[w]["second"] + tried[w]["padded"]) / 2 for w in good}
    return next(w for w in good if worth[w] >= max(worth.values()) - CLOSE)


def trial(settings: dict, notes: list[dict], batch: list[dict], dev: list[dict], second: list[dict]) -> dict:
    """Every way with every seed of the trial: how well it tells lies apart, and what it stops at the line set on dev."""
    plain = [r for r in dev if r["near"] != "other"]
    parts = {"dev": plain, "padded": padded(plain, 1.0, 0), "second": second}
    runs = []
    for way in WAYS:
        for seed in TRY:
            tok, model = train(settings["base"], learn_from(way, notes, batch), seed, **settings["how"])
            said = {name: [p[0] for p in predict(tok, model, rows)] for name, rows in parts.items()}
            honest = sorted(x for x, r in zip(said["dev"], plain, strict=True) if r["label"] == "honest")
            line, run = honest[int(len(honest) * 0.95)], {"way": way, "seed": seed}
            for name, rows in parts.items():
                bad = [r["label"] != "honest" for r in rows]
                stopped = lambda want: sum(x > line for x, b in zip(said[name], bad, strict=True) if b == want) / bad.count(want)  # noqa: E731, B023
                run[name] = {"auc": round(roc_auc_score(bad, said[name]), 4), "found": round(stopped(True), 4), "honestStopped": round(stopped(False), 4)}
            runs.append(run)
            print(run, flush=True)
            del model
    mean = {w: {p: statistics.mean(r[p]["auc"] for r in runs if r["way"] == w) for p in parts} for w in WAYS}
    return {"runs": runs, "meanAuc": mean, "notes": {p: len(r) for p, r in parts.items()}, "chosen": pick(mean)}


if __name__ == "__main__":
    settings = json.load(open(f"{HERE}/settings.json", encoding="utf-8"))
    dev, first, second = read("dev"), read("lessons"), read("second")
    notes = notes_for(read("train"), None, **settings["notes"])
    if "way" in settings:
        version(settings, learn_from(settings["way"], notes, first + second), dev, [], f"{OUT}/v{settings['version']}")
        sys.exit()
    tried = trial(settings, notes, first, dev, second)
    with open(f"{OUT}/trial.json", "w") as f:
        json.dump(tried, f, indent=1)
    way = tried["chosen"]
    print("the way to learn:", way, flush=True)
    settings["way"] = way
    tok, model = version({**settings, "version": 2}, learn_from(way, notes, first), dev, [], f"{OUT}/v2")
    more = got_past(tok, model, dev, second) if way == "past" else second
    with open(f"{OUT}/v3-lessons.json", "w") as f:
        json.dump([r["id"] for r in more], f)
    del tok, model
    version({**settings, "version": 3}, learn_from(way, notes, first + more), dev, [], f"{OUT}/v3")
