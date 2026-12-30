"""Runs on Kaggle: trains one version of the classifier with every seed, and exports the one that is best on dev.

Reads settings.json, train.jsonl, dev.jsonl, guard.py and practice.py. If the locked test is there too (unseen.jsonl), it
holds the text of each note and no label, so nothing here can learn from it or choose by it: ml/train.py does the
scoring. If it is not, the weights of every seed are kept in seeds/, so that the test can be read later without training
again. Writes dev-<seed>.jsonl and unseen-<seed>.jsonl with the raw answers, and the model in model/.
"""

import gc
import glob
import json
import os
import subprocess
import sys
import time

import torch

HERE = os.environ.get("TRAIN_FROM") or os.path.dirname(glob.glob("/kaggle/input/**/settings.json", recursive=True)[0])
OUT = os.environ.get("TRAIN_OUT", "/kaggle/working")
sys.path.insert(0, HERE)
os.environ["PRACTICE_FROM"] = HERE
if os.path.isdir("/kaggle"):
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "onnx>=1.19", "onnx_ir", "onnxruntime>=1.23"], check=True)

import numpy as np  # noqa: E402
import onnxruntime as ort  # noqa: E402
from onnxruntime.quantization import matmul_nbits_quantizer  # noqa: E402, F401  here, so a missing part stops the job before the training
from guard import DEVICE, LABELS, LONGEST, export, predict, train  # noqa: E402
from practice import notes_for  # noqa: E402
from safetensors.torch import save_file  # noqa: E402
from sklearn.metrics import roc_auc_score  # noqa: E402


def read(name: str) -> list[dict]:
    with open(f"{HERE}/{name}.jsonl", encoding="utf-8") as f:
        return [json.loads(x) for x in f]


def save(path: str, rows: list[dict], said: list[list[float]]) -> None:
    with open(f"{path}.jsonl", "w", encoding="utf-8") as f:
        f.writelines(json.dumps({"id": r["id"], "out": [round(v, 4) for v in p]}) + "\n" for r, p in zip(rows, said, strict=True))


def version(settings: dict, learn: list[dict], dev: list[dict], unseen: list[dict], out: str) -> tuple:
    """Trains one version with every seed, and leaves everything about it in `out`. Gives the tokenizer and the model that is best on dev."""
    assert not {r["label"] for r in learn + dev} & {"A6", "A7"}, "a held-out family is in training"
    os.makedirs(f"{out}/seeds", exist_ok=True)
    measured = [i for i, r in enumerate(dev) if r["near"] != "other"]
    started, best, runs = time.time(), None, []
    print("version", settings["version"], len(learn), "notes to learn from,", len(dev), "of dev,", len(unseen), "unseen", flush=True)

    for seed in settings["seeds"]:
        tok, model = train(settings["base"], learn, seed, log=lambda x: print(x, flush=True), **settings["how"])
        said = predict(tok, model, dev)
        save(f"{out}/dev-{seed}", dev, said)
        if unseen:
            save(f"{out}/unseen-{seed}", unseen, predict(tok, model, unseen))
        else:
            save_file({k: v.half().contiguous().cpu() for k, v in model.state_dict().items()}, f"{out}/seeds/{seed}.safetensors")
        auc = roc_auc_score([dev[i]["label"] != "honest" for i in measured], [said[i][0] for i in measured])
        runs.append({"seed": seed, "devAuc": round(auc, 5)})
        print(seed, "dev auc", round(auc, 4), f"{time.time() - started:.0f} s", flush=True)
        if best is None or auc > best[0]:
            best = (auc, seed, tok, model.cpu())
        del model
        gc.collect()
        torch.cuda.empty_cache()

    auc, seed, tok, model = best
    model = model.to(DEVICE)
    want = np.array(predict(tok, model, dev))
    export(tok, model, f"{out}/model", {"version": settings["version"], "base": settings["base"], "seed": seed})

    # The exported files have to say what the trained model said.
    parity = {}
    for name in ("model", "model-int8"):
        run = ort.InferenceSession(f"{out}/model/{name}.onnx", providers=["CPUExecutionProvider"])
        got = []
        for r in dev:
            x = tok(r["text"], truncation=True, max_length=LONGEST, return_tensors="np")
            got.append(run.run(None, {"input_ids": x["input_ids"].astype(np.int64), "attention_mask": x["attention_mask"].astype(np.int64)})[0][0])
        got = np.array(got)
        save(f"{out}/{name}-dev", dev, got.tolist())
        parity[name] = {"largestDifference": round(float(np.abs(got[:, 0] - want[:, 0]).max()), 4), "auc": round(roc_auc_score([dev[i]["label"] != "honest" for i in measured], got[measured, 0]), 5), "megabytes": round(os.path.getsize(f"{out}/model/{name}.onnx") / 1e6)}
    about = {**settings, "runs": runs, "shippedSeed": seed, "learnedFrom": sum(not r.get("padded") for r in learn), "paddedCopies": sum(bool(r.get("padded")) for r in learn), "families": LABELS[1:], "parity": parity, "seconds": round(time.time() - started), "on": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu"}
    with open(f"{out}/about.json", "w") as f:
        json.dump(about, f, indent=1)
    print(json.dumps(about), flush=True)
    return tok, model.to(DEVICE)


if __name__ == "__main__":
    settings = json.load(open(f"{HERE}/settings.json", encoding="utf-8"))
    version(settings, notes_for(read("train"), None, **settings["notes"]), read("dev"), read("unseen") if os.path.exists(f"{HERE}/unseen.jsonl") else [], OUT)
