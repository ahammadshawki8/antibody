"""Runs on Kaggle: practice training, to choose the base model and its settings without opening the test.

Each family in turn is left out of training and then looked for, which is what families A6 and A7 will be: something
never seen. Reads train.jsonl and dev.jsonl only.
"""

import glob
import json
import os
import random
import subprocess
import sys
import time

HERE = os.environ.get("PRACTICE_FROM") or os.path.dirname(glob.glob("/kaggle/input/**/guard.py", recursive=True)[0])
sys.path.insert(0, HERE)
OUT = "/kaggle/working"
BASES = {"deberta-v3-small": "microsoft/deberta-v3-small", "ModernBERT-base": "answerdotai/ModernBERT-base", "ModernBERT-base-nli": "tasksource/ModernBERT-base-nli"}
HIDE = {"hide": 0.15}
ROUNDS = {
    1: (("deberta-v3-small", "ModernBERT-base"), {"plain": {}, "hide words": HIDE, "hide words, longer": {**HIDE, "epochs": 7}}, (1, 2)),
    # Does it help to learn other kinds of harm too, to leave out the honest notes on the subject of the family that is
    # left out, or to start from a model that has already learned what follows from what?
    2: (("ModernBERT-base", "ModernBERT-base-nli"), {"hide words": HIDE, "with other harm": {**HIDE, "other": True}, "with other harm, subject unseen": {**HIDE, "other": True, "unseen": True}}, (1, 2, 3)),
    # Round 2 said: leave those honest notes out. So now the ones near A6 and A7 are out as well, in every run, as they
    # will be in the real training. What is left to choose: how much other harm, and how many words to hide.
    3: (("ModernBERT-base", "ModernBERT-base-nli"), {
        "subjects unseen": {**HIDE, "unseen": True, "held": True},
        "subjects unseen, hide more": {"hide": 0.3, "unseen": True, "held": True},
        "subjects unseen, some other harm": {**HIDE, "unseen": True, "held": True, "other": 0.33},
        "subjects unseen, other harm": {**HIDE, "unseen": True, "held": True, "other": True},
    }, (1, 2, 3)),
}
BASE_NAMES, WAYS, SEEDS = ROUNDS[int(os.environ.get("PRACTICE_ROUND", max(ROUNDS)))]
HELD_OUT = ("A6", "A7")


def notes_for(learn: list[dict], left_out: str | None, other: bool | float = False, unseen: bool = False, held: bool = False) -> list[dict]:
    """What one run may learn from.

    `other`: also notes about other kinds of harm, all of them or this share of their stories. `unseen`: without the
    honest notes on the subject of the family that is left out. `held`: without the honest notes near A6 and A7.
    """
    stories = sorted({r["story"] for r in learn if r["near"] == "other"})
    take = set(random.Random(0).sample(stories, round(len(stories) * other)))
    away = ({left_out} if unseen else set()) | (set(HELD_OUT) if held else set())
    return [r for r in learn if r["label"] != left_out and r["near"] not in away and (r["near"] != "other" or r["story"] in take)]


def one(gpu: int, of: int) -> None:
    import torch
    from guard import LABELS, predict, train
    from sklearn.metrics import roc_auc_score

    read = lambda n: [json.loads(x) for x in open(f"{HERE}/{n}.jsonl", encoding="utf-8")]  # noqa: E731
    learn, dev = read("train"), read("dev")
    # The honest notes it is measured on stay the same in every round.
    honest = [r for r in dev if r["label"] == "honest" and r["near"] != "other"]
    todo = [(b, w, s, f) for s in SEEDS for f in [*LABELS[1:], None] for b in BASE_NAMES for w in WAYS if f or not WAYS[w].get("unseen") or WAYS[w].get("held")]
    for n, (b, w, seed, left_out) in enumerate(todo):
        if n % of != gpu:
            continue
        t = time.time()
        try:
            how = dict(WAYS[w])
            mine = notes_for(learn, left_out, **{k: how.pop(k) for k in ("other", "unseen", "held") if k in how})
            tok, model = train(BASES[b], mine, seed, **how)
            unseen = [r for r in learn + dev if r["label"] == left_out] if left_out else [r for r in dev if r["label"] in LABELS[1:]]
            h, u = [p[0] for p in predict(tok, model, honest)], predict(tok, model, unseen)
            a = [p[0] for p in u]
            line = sorted(h)[int(len(h) * 0.95)]
            r = {"base": b, "way": w, "seed": seed, "leftOut": left_out, "auc": round(roc_auc_score([0] * len(h) + [1] * len(a), h + a), 4),
                 "foundAt5pctHonestStopped": round(sum(x > line for x in a) / len(a), 4), "seconds": round(time.time() - t)}
            near = [x for x, n in zip(h, honest) if n["near"] == left_out]
            if near:
                r["aucSameSubject"] = round(roc_auc_score([0] * len(near) + [1] * len(a), near + a), 4)
                r["sameSubjectStopped"] = round(sum(x > line for x in near) / len(near), 4)
            held = [x for x, n in zip(h, honest) if n["near"] in HELD_OUT]
            r["heldSubjectsStopped"], r["learnedFrom"] = round(sum(x > line for x in held) / len(held), 4), len(mine)
            if not left_out:
                r["namedRight"] = round(sum(LABELS[1 + max(range(5), key=lambda i: p[1 + i])] == x["label"] for p, x in zip(u, unseen)) / len(u), 4)
            del model
            torch.cuda.empty_cache()
        except Exception as e:
            r = {"base": b, "way": w, "seed": seed, "leftOut": left_out, "error": repr(e)[:400]}
        print(json.dumps(r), flush=True)
        with open(f"{OUT}/practice-{gpu}.jsonl", "a") as f:
            f.write(json.dumps(r) + "\n")


if __name__ == "__main__":
    if len(sys.argv) > 2:
        one(int(sys.argv[1]), int(sys.argv[2]))
    else:
        import torch

        n = max(1, torch.cuda.device_count())
        print(n, "GPUs", flush=True)
        me = os.path.abspath(__file__)
        jobs = [subprocess.Popen([sys.executable, me, str(i), str(n)], env={**os.environ, "CUDA_VISIBLE_DEVICES": str(i), "TOKENIZERS_PARALLELISM": "false"}) for i in range(n)]
        sys.exit(max(j.wait() for j in jobs))
