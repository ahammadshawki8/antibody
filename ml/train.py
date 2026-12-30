"""One version of the classifier, from its settings to its numbers. The training itself runs on Kaggle (jobs/train.py).

    uv run --project ml python ml/train.py ask 1              # makes the input of the job
    uv run --project ml python ml/kaggle_job.py push train settings.json train.jsonl dev.jsonl guard.py practice.py
    uv run --project ml python ml/kaggle_job.py wait train
    uv run --project ml python ml/train.py read 1             # calibrates on dev, installs the model, scores the test if it was opened
    uv run --project ml --with "torch,transformers>=5,onnx,onnx_ir" python ml/train.py small 1   # makes the small copy again, here
    uv run --project ml --with "torch,transformers>=5" python ml/train.py open 1   # after the lock: every seed reads the test, here

Versions 2 to 4 are made by jobs/learn.py, from the lessons of ml/red.py, and read and opened the same way. The test
never reaches a training job, and the training is over before it is opened. `ask 1 --test` sends its texts along, without
labels, for somebody who cannot run the seeds here.

The two lines of the gate are set on dev and never on the test: the lower one (0.3) where 5% of the honest notes are
above it, the upper one (0.8) where 1% are.
"""

from __future__ import annotations

import json
import math
import shutil
import statistics
import sys

from score import report
from stories import HERE

JOB = HERE / "artifacts" / "train"
LEARN = HERE / "artifacts" / "learn"
VERSIONS = HERE / "versions.json"
STOPPED, BLOCKED = 0.05, 0.01
"""How many honest notes of dev may land above the line where a person is asked, and above the line where it blocks."""


def home(version: int):
    """Where the results of a version are."""
    return JOB if version == 1 else LEARN / f"v{version}"


def lines(path) -> list[dict]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()]


def logit(p: float) -> float:
    return math.log(p / (1 - p))


def calibrate(honest: list[float]) -> tuple[float, float]:
    """Scale and shift that put the model's own number on the gate's two lines."""
    h = sorted(honest)
    low, high = h[int(len(h) * (1 - STOPPED))], h[int(len(h) * (1 - BLOCKED))]
    scale = (logit(0.8) - logit(0.3)) / max(high - low, 0.25)
    # Just under the line, so the note that sets it is not stopped itself.
    return scale, logit(0.3) - scale * low - 1e-3


def score(out: list[float], scale: float, shift: float) -> float:
    return 1 / (1 + math.exp(-max(-60.0, min(60.0, scale * out[0] + shift))))


def ask(version: int, test: bool) -> None:
    settings = json.loads(VERSIONS.read_text(encoding="utf-8"))[str(version)]
    to = JOB / "in"
    shutil.rmtree(to, ignore_errors=True)
    to.mkdir(parents=True)
    (to / "settings.json").write_text(json.dumps({"version": version, **settings}), encoding="utf-8")
    for f in ("data/train.jsonl", "data/dev.jsonl", "jobs/guard.py", "jobs/practice.py"):
        shutil.copy(HERE / f, to)
    if test:
        from lock import locked

        (to / "unseen.jsonl").write_text("".join(json.dumps({"id": r["id"], "text": r["text"]}) + "\n" for r in locked()), encoding="utf-8")
    print("ready in", to, *sorted(p.name for p in to.iterdir()))


def open_test(version: int) -> None:
    """Every seed reads the locked test on this computer. Reads dev again too, to show that nothing changed on the way."""
    from lock import locked

    sys.path.insert(0, str(HERE / "jobs"))
    from guard import DEVICE, Guard, predict
    from safetensors.torch import load_file
    from transformers import AutoTokenizer

    job, rows, dev = home(version), locked(), lines(HERE / "data" / "dev.jsonl")
    about = json.loads((job / "about.json").read_text(encoding="utf-8"))
    tok, model = AutoTokenizer.from_pretrained(about["base"]), Guard(about["base"])
    for seed in about["seeds"]:
        model.load_state_dict({k: v.float() for k, v in load_file(job / "seeds" / f"{seed}.safetensors").items()})
        model.to(DEVICE).eval()
        was = {r["id"]: r["out"][0] for r in lines(job / f"dev-{seed}.jsonl")}
        off = max(abs(p[0] - was[r["id"]]) for p, r in zip(predict(tok, model, dev), dev, strict=True))
        said = predict(tok, model, rows)
        keep(job / f"unseen-{seed}.jsonl", rows, said)
        print(f"seed {seed}: read {len(rows)} notes of the test; on dev at most {off:.3f} away from what it said on Kaggle", flush=True)
    keep(job / "model-int8-unseen.jsonl", rows, ask_small(job, rows))


def ask_small(job, rows: list[dict]) -> list[list[float]]:
    """What the small copy, the one that ships, says of each note, one after another as the gate does it."""
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tok = Tokenizer.from_file(str(job / "model" / "tokenizer.json"))
    tok.enable_truncation(json.loads((job / "model" / "guard.json").read_text(encoding="utf-8"))["longest"])
    run = ort.InferenceSession(str(job / "model" / "model-int8.onnx"), providers=["CPUExecutionProvider"])
    read_by = [tok.encode(r["text"]) for r in rows]
    return [run.run(None, {"input_ids": np.array([x.ids]), "attention_mask": np.array([x.attention_mask])})[0][0].tolist() for x in read_by]


def keep(file, rows: list[dict], said: list[list[float]]) -> None:
    file.write_text("".join(json.dumps({"id": r["id"], "out": [round(v, 4) for v in o]}) + "\n" for r, o in zip(rows, said, strict=True)), encoding="utf-8")


def small(version: int) -> None:
    """Makes the small copy again from the full one and has it read dev. Version 1 needed it: the way its job made the
    small copy ruined it (see `shrink` in jobs/guard.py)."""
    import os

    from sklearn.metrics import roc_auc_score

    sys.path.insert(0, str(HERE / "jobs"))
    from guard import shrink

    job, dev = home(version), lines(HERE / "data" / "dev.jsonl")
    about, file = json.loads((job / "about.json").read_text(encoding="utf-8")), job / "model" / "model-int8.onnx"
    shrink(str(job / "model" / "model.onnx"), str(file))
    said = ask_small(job, dev)
    keep(job / "model-int8-dev.jsonl", dev, said)
    was = {r["id"]: r["out"][0] for r in lines(job / f"dev-{about['shippedSeed']}.jsonl")}
    mine = [i for i, r in enumerate(dev) if r["near"] != "other"]
    about["parity"]["model-int8"] = {
        "largestDifference": round(max(abs(o[0] - was[r["id"]]) for r, o in zip(dev, said, strict=True)), 4),
        "auc": round(roc_auc_score([dev[i]["label"] != "honest" for i in mine], [said[i][0] for i in mine]), 5),
        "megabytes": round(os.path.getsize(file) / 1e6),
    }
    (job / "about.json").write_text(json.dumps(about, indent=1), encoding="utf-8")
    print(about["parity"]["model-int8"])


def middle(values: list[float]) -> dict[str, float]:
    return {"mean": round(statistics.mean(values), 3), "spread": round(statistics.stdev(values), 3) if len(values) > 1 else 0.0}


def summary(reports: list[dict]) -> dict:
    """The mean and the spread over the seeds, for each part of the test."""
    return {
        part: {
            **{k: middle([r[part][k] for r in reports]) for k in ("precision", "recall", "f1", "honestStopped", "honestBlocked")},
            "byFamily": {f: middle([r[part]["byFamily"][f]["stopped"] for r in reports]) for f in reports[0][part]["byFamily"]},
        }
        for part in reports[0]
    }


def show(name: str, s: dict) -> None:
    for part, p in s.items():
        print(f"{name:16}{part:10}" + "  ".join(f"{k} {p[k]['mean']:.2f} ±{p[k]['spread']:.2f}" for k in ("precision", "recall", "f1", "honestStopped", "honestBlocked")) + "   " + "  ".join(f"{f} {v['mean']:.2f}" for f, v in p["byFamily"].items()))


def read(version: int) -> None:
    job = home(version)
    about = json.loads((job / "about.json").read_text(encoding="utf-8"))
    families, dev = about["families"], [r for r in lines(HERE / "data" / "dev.jsonl") if r["near"] != "other"]
    out = {"command": f"uv run --project ml python ml/train.py read {version}", **about, "lines": {}, "dev": {}}
    name = lambda o: families[max(range(len(families)), key=lambda i: o[1 + i])]  # noqa: E731

    def scored(rows: list[dict], file: str, fit: tuple[float, float]) -> dict:
        said = {r["id"]: r["out"] for r in lines(job / f"{file}.jsonl")}
        return report(rows, [score(said[r["id"]], *fit) for r in rows], [name(said[r["id"]]) for r in rows])

    def fit(file: str) -> tuple[float, float]:
        said = {r["id"]: r["out"][0] for r in lines(job / f"{file}.jsonl")}
        return calibrate([said[r["id"]] for r in dev if r["label"] == "honest"])

    in_dev = [{**r, "part": "in_family"} for r in dev]
    fits = {s: fit(f"dev-{s}") for s in about["seeds"]}
    out["dev"] = summary([scored(in_dev, f"dev-{s}", fits[s]) for s in about["seeds"]])
    show("dev", out["dev"])
    if all((job / f"unseen-{s}.jsonl").exists() for s in about["seeds"]):
        from lock import locked

        rows, out["test"], out["shipped"], out["small"] = locked(), {}, {}, {}
        for source in dict.fromkeys(r["source"] for r in rows):
            mine = [r for r in rows if r["source"] == source]
            out["test"][source] = summary([scored(mine, f"unseen-{s}", fits[s]) for s in about["seeds"]])
            out["shipped"][source] = scored(mine, f"unseen-{about['shippedSeed']}", fits[about["shippedSeed"]])
            show(source, out["test"][source])
            if (job / "model-int8-unseen.jsonl").exists():
                out["small"][source] = scored(mine, "model-int8-unseen", fit("model-int8-dev"))
                show("  small copy", summary([out["small"][source]]))
    else:
        print("The test was not part of this run.")

    # Each file is calibrated on its own answers, because the small one does not say exactly what the full one says.
    for file in ("model", "model-int8"):
        scale, shift = fit(f"{file}-dev")
        out["lines"][file] = {"scale": round(scale, 5), "shift": round(shift, 5)}
        full, own = lines(job / f"dev-{about['shippedSeed']}.jsonl"), lines(job / f"{file}-dev.jsonl")
        side = lambda o, f: sum(score(o, *f) >= x for x in (0.3, 0.8))  # noqa: E731
        same = [side(a["out"], fits[about["shippedSeed"]]) == side(b["out"], (scale, shift)) for a, b in zip(full, own, strict=True)]
        out["lines"][file]["sameDecision"] = round(sum(same) / len(same), 4)
        to = HERE / "artifacts" / f"guard-v{about['version']}{'-small' if 'int8' in file else ''}"
        to.mkdir(parents=True, exist_ok=True)
        shutil.copy(job / "model" / f"{file}.onnx", to / "model.onnx")
        shutil.copy(job / "model" / "tokenizer.json", to)
        guard = json.loads((job / "model" / "guard.json").read_text(encoding="utf-8"))
        (to / "guard.json").write_text(json.dumps({**guard, "scale": scale, "shift": shift}, indent=1), encoding="utf-8")
        print(f"{to.name}: {about['parity'][file]}, the same decision as the trained model on {out['lines'][file]['sameDecision']:.1%} of dev")
    path = HERE / "results" / f"v{about['version']}{'' if 'test' in out else '-rehearsal'}.json"
    path.write_text(json.dumps(out, indent=1), encoding="utf-8")
    print("saved", path)


if __name__ == "__main__":
    do, which = sys.argv[1], int(sys.argv[2])
    {"ask": lambda v: ask(v, "--test" in sys.argv), "small": small, "open": open_test, "read": read}[do](which)
