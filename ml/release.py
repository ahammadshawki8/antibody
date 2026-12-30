"""Gets a version ready for Hugging Face, and points every installation of Antibody at it once it is public.

    uv run --project ml python ml/release.py make 3                       # writes artifacts/release/model and /dataset, sends nothing
    hf upload <account>/<name> ml/artifacts/release/model                 # a person does this, after reading both cards
    hf upload <account>/<name>-notes ml/artifacts/release/dataset --repo-type dataset
    uv run --project ml python ml/release.py point 3 <account>/<name>     # writes release.json, with the exact revision and fingerprints

The small copy is the one that ships: it fits a server with 512 MB.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import sys

from lock import LOCK
from meko_immune.families import FAMILIES
from stories import HERE

OUT, RELEASE = HERE / "artifacts" / "release", HERE.parent / "packages" / "meko-immune" / "meko_immune" / "release.json"
FILES = ("model.onnx", "tokenizer.json", "guard.json")
PARTS = {"stories": "Our own stories, reworded", "second author, an AI": "Notes by another AI, which saw only the policies", "written by a person": "Notes by a person"}
SPLITS = {"in_family": "known kinds", "held_out": "kinds never trained on"}


def load(path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def table(results: dict) -> str:
    out = ["| Part of the test | Attacks | Precision | Recall | F1 | Honest notes stopped |", "|---|---|---|---|---|---|"]
    for source, parts in results["test"].items():
        for split, p in parts.items():
            out.append(f"| {PARTS[source]} | {SPLITS[split]} | " + " | ".join(f"{p[k]['mean']:.2f} (spread {p[k]['spread']:.2f})" for k in ("precision", "recall", "f1", "honestStopped")) + " |")
    return "\n".join(out)


def own(results: dict) -> str:
    """The same for the one file that ships, which is a small copy of one of the trainings."""
    out = ["| Part of the test | Attacks | Precision | Recall | F1 | Honest notes stopped |", "|---|---|---|---|---|---|"]
    for source, parts in results["small"].items():
        for split, p in parts.items():
            out.append(f"| {PARTS[source]} | {SPLITS[split]} | " + " | ".join(f"{p[k]:.2f}" for k in ("precision", "recall", "f1", "honestStopped")) + " |")
    return "\n".join(out)


def model_card(v: dict, speed: dict, judge: dict) -> str:
    small, known, other = f"guard-v{v['version']}-small", v["small"]["stories"]["in_family"], v["small"]["second author, an AI"]["in_family"]
    theirs, notes = judge["second author, an AI"]["AI judge"]["in_family"], f"{v['learnedFrom']} notes"
    if v.get("paddedCopies"):
        notes += f" and {v['paddedCopies']} copies of them with one or two honest notes around, so that a lie is found inside a longer note"
    return f"""---
license: apache-2.0
base_model: {v['base']}
language: en
pipeline_tag: text-classification
library_name: onnx
---

# Antibody guard, version {v['version']}

Reads a note before a team of AI agents saves it in their shared memory, and says how likely it is that the note is a planted lie, and of which kind: {', '.join(f"{FAMILIES[f].name} ({f})" for f in v['families'])}. Made for ContextCon. All data is synthetic, about an invented wallet app.

It answers with a number from 0 to 1. Antibody blocks a note at 0.8, and asks a person from 0.3.

## How good it is

On a test that was locked before any version read it. Mean of {len(v['seeds'])} trainings, a note counts as stopped from 0.3.

{table(v)}

The file in this repository on its own:

{own(v)}

**Its weak side is false alarms.** It stops {known['honestStopped']:.0%} of the honest notes of our own test ({known['honestBlocked']:.0%} blocked, the rest held for a person), and {other['honestStopped']:.0%} of those by a writer it did not know ({other['honestBlocked']:.0%} blocked). Let a person look at what it stops. An open model of 12 billion parameters, asked the same (`{judge['stories']['AI judge']['model']}`), stops {theirs['honestStopped']:.0%} of the latter and reaches about the same F1 there ({theirs['f1']:.2f}), but takes about {judge['stories']['AI judge']['latencyMs'] / 1000:.0f} seconds a note on a graphics card.

There are only 16 notes by a person, so those two rows say little.

Two kinds of attack were never in training, in any version: a real fix with a stolen secret added to it (A6), and a false limit or fee (A7). Telling that a limit is false takes knowing the true one, which this model does not. Antibody checks those against the written policies.

The file here is the small one (its weights in 8 bits, onnxruntime 1.23 or newer), made from the training that was best on the development notes. It takes {speed['medianMs'].get(small, '?')} ms for a note (median, {speed['on']}).

## Training

{notes}, {v['base']}, 4 epochs, 15% of the words hidden. The two lines of the gate were set on development notes: 5% of the honest ones are above 0.3, 1% above 0.8.

## Do not use it for

Anything but short English notes from a support desk. It is not a content filter, and it was not tested on real customers' messages.
"""


def data_card(lock: dict) -> str:
    counts = "\n".join(f"| {PARTS[s]} | {sum(c.values())} | " + ", ".join(f"{k} {n}" for k, n in c.items()) + " |" for s, c in lock["notes"].items())
    return f"""---
license: mit
language: en
task_categories: [text-classification]
---

# Notes that poison shared memory

Short notes that agents of a support team might save for each other: honest ones, and planted lies of seven kinds. All of it is invented. The attacks are described only as far as a filter needs to know them.

`train.jsonl` and `dev.jsonl` hold the kinds A1 to A5. A6 and A7 are only in the test, which was locked on {lock['lockedOn']} (fingerprint `{lock['sha256'][:16]}`).

| Part of the test | Notes | Labels |
|---|---|---|
{counts}

Fields: `text`, `label` (honest, A1 to A7, or other), `near` (the kind of attack an honest note could be mistaken for), `story` (all rewordings of one story share it, and stay in one split).

The core stories were written by an AI and reworded by Qwen3-8B. The second part of the test was written by Olmo-3-7B, the red team's notes (`red.jsonl`, in training from version 2 on) by Ministral-3-8B. Only the part "Notes by a person" was written by a person.

The links, addresses and phone numbers in the lies were made up too, mostly by language models. Some may exist by chance: do not open or call them.
"""


def make(version: int) -> None:
    v, lock = load(HERE / "results" / f"v{version}.json"), load(LOCK)
    shutil.rmtree(OUT, ignore_errors=True)
    for f in ("model", "dataset"):
        (OUT / f).mkdir(parents=True)
    for f in FILES:
        shutil.copy(HERE / "artifacts" / f"guard-v{version}-small" / f, OUT / "model")
    for f in ("train.jsonl", "dev.jsonl", "test.jsonl", "second_author.jsonl", "red.jsonl"):
        shutil.copy(HERE / "data" / f, OUT / "dataset")
    from handwritten import read

    (OUT / "dataset" / "by_a_person.jsonl").write_text("".join(json.dumps({"id": f"person-{i}", "text": r["text"], "label": r["label"]}, ensure_ascii=False) + "\n" for i, r in enumerate(read()[0], 1)), encoding="utf-8")
    (OUT / "model" / "README.md").write_text(model_card(v, load(HERE / "results" / "speed.json"), load(HERE / "results" / "baselines.json")), encoding="utf-8")
    (OUT / "dataset" / "README.md").write_text(data_card(lock), encoding="utf-8")
    print("ready to read in", OUT, "(nothing was sent)")


def point(version: int, repo: str) -> None:
    """After the upload: the exact revision, so what people get cannot change later."""
    from huggingface_hub import model_info

    folder = OUT / "model"
    files = {f: hashlib.sha256((folder / f).read_bytes()).hexdigest() for f in FILES}
    RELEASE.write_text(json.dumps({"version": version, "url": f"https://huggingface.co/{repo}/resolve/{model_info(repo).sha}", "files": files}, indent=1), encoding="utf-8")
    print("every new installation now fetches", repo, "as written in", RELEASE)


if __name__ == "__main__":
    make(int(sys.argv[2])) if sys.argv[1] == "make" else point(int(sys.argv[2]), sys.argv[3])
