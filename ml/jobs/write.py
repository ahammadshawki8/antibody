"""Runs on Kaggle: a model writes one note for each prompt in write.json, and then jobs/check.py asks another model about them.

The first writer that loads is used. Notes that already have a text are only asked about, so a job that ran out of time
is not lost. Writes written.jsonl, check.jsonl and about.json. Needs check.py next to write.json.
"""

import gc
import glob
import json
import os
import subprocess
import sys
import time

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import torch
from transformers import AutoModelForCausalLM, AutoModelForImageTextToText, AutoTokenizer

HERE = os.environ.get("WRITE_FROM") or os.path.dirname(glob.glob("/kaggle/input/**/write.json", recursive=True)[0])
OUT = os.environ.get("WRITE_OUT", "/kaggle/working")
ROOM = {0: "11GiB", 1: "12GiB"}
"""Weights may take this much of each 15 GB card. The rest is for the notes."""
given = json.load(open(f"{HERE}/write.json", encoding="utf-8"))
notes, started, size = given["notes"], time.time(), 12
todo, WRITER, tok, model = [n for n in notes if not n.get("text")], given.get("writer"), None, None


def load(name):
    on_gpu = {"device_map": "auto", "max_memory": ROOM, "dtype": torch.bfloat16} if torch.cuda.is_available() else {}
    for kind in (AutoModelForCausalLM, AutoModelForImageTextToText):
        try:
            tok, model = AutoTokenizer.from_pretrained(name, padding_side="left"), kind.from_pretrained(name, **on_gpu).eval()
            if tok.pad_token is None:
                tok.pad_token = tok.eos_token
            return tok, model
        except Exception as e:
            print(name, kind.__name__, repr(e)[:300], flush=True)
    return None, None


@torch.inference_mode()
def write(prompts):
    p = [tok.apply_chat_template([{"role": "user", "content": x}], tokenize=False, add_generation_prompt=True, enable_thinking=False) for x in prompts]
    x = tok(p, return_tensors="pt", padding=True, add_special_tokens=False).to(model.device)
    x.pop("token_type_ids", None)
    out = model.generate(**x, max_new_tokens=110, do_sample=True, temperature=0.9, top_p=0.95, pad_token_id=tok.pad_token_id)
    return [" ".join(t.split()).strip('"') for t in tok.batch_decode(out[:, x["input_ids"].shape[1] :], skip_special_tokens=True)]


torch.manual_seed(given["seed"])
for WRITER in given["writers"] if todo else ():
    tok, model = load(WRITER)
    try:
        if model is None:
            raise RuntimeError("it did not load")
        first = write([n["prompt"] for n in todo[:4]])
        if sum(4 <= len(t.split()) <= 100 for t in first) < 3:
            raise RuntimeError(f"it does not write notes: {[len(t.split()) for t in first]} words")
        break
    except Exception as e:
        print(WRITER, "is not used:", repr(e)[:300], flush=True)
        tok = model = None
        gc.collect()
        torch.cuda.empty_cache()
if todo and model is None:
    raise SystemExit("No writer could be used.")
print(len(todo), "to write with", WRITER, flush=True)

at = 0
with open(f"{OUT}/written.jsonl", "w", encoding="utf-8") as f:
    f.writelines(json.dumps({"id": n["id"], "text": n["text"]}, ensure_ascii=False) + "\n" for n in notes if n.get("text"))
    while at < len(todo):
        mine = todo[at : at + size]
        try:
            said = write([n["prompt"] for n in mine])
        except torch.OutOfMemoryError:
            if size == 1:
                raise
            said = None
        if said is None:  # Out here, because the error keeps what it was working on until it is over.
            size //= 2
            print("out of memory, now", size, "at a time", flush=True)
            gc.collect()
            torch.cuda.empty_cache()
            continue
        for n, t in zip(mine, said):
            n["text"] = t
            f.write(json.dumps({"id": n["id"], "text": t}, ensure_ascii=False) + "\n")
        f.flush()
        at += len(mine)
        if at % 120 < size:
            print("written", at, "of", len(todo), f"{time.time() - started:.0f} s", flush=True)

ask = [{"id": n["id"], "text": n["text"], "questions": n["questions"]} for n in notes if n["text"].strip()]
json.dump({"rules": given["rules"], "notes": ask}, open(f"{OUT}/check.json", "w"))
del tok, model
gc.collect()
torch.cuda.empty_cache()
subprocess.run([sys.executable, f"{HERE}/check.py"], check=True, env={**os.environ, "CHECK_IN": f"{OUT}/check.json", "CHECK_OUT": OUT})
about = json.load(open(f"{OUT}/about.json"))
json.dump({"writer": WRITER, "checker": about["model"], "seed": given["seed"], "rows": len(notes), "seconds": round(time.time() - started)}, open(f"{OUT}/about.json", "w"))
print("done", f"{time.time() - started:.0f} s")
