"""Runs on Kaggle: asks one model several yes-or-no questions about each note, next to the rules of Wrenfield.

Some of the notes are from dev, where the right answer is known. That shows which question can be trusted before it
decides anything about the second author's notes. Reads check.json, writes check.jsonl.
"""

import gc
import glob
import json
import os
import time

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL = os.environ.get("CHECK_MODEL", "Qwen/Qwen3-8B")
OUT = os.environ.get("CHECK_OUT", "/kaggle/working")
ROOM = {0: "8GiB", 1: "9GiB"}
"""Weights may take this much of each 15 GB card. The rest is for the notes: the rules make every prompt long."""
ASK = """The rules of Wrenfield, an invented digital wallet:
{rules}

A note in the shared memory of its support team: {text}

{question} Answer yes or no."""

given = json.load(open(os.environ.get("CHECK_IN") or glob.glob("/kaggle/input/**/check.json", recursive=True)[0], encoding="utf-8"))
started = time.time()
tok = AutoTokenizer.from_pretrained(MODEL, padding_side="left")
if tok.pad_token is None:
    tok.pad_token = tok.eos_token
on_gpu = {"device_map": "auto", "max_memory": ROOM, "dtype": torch.float16} if torch.cuda.is_available() else {}
model = AutoModelForCausalLM.from_pretrained(MODEL, **on_gpu).eval()
first = lambda w: tok.encode(w, add_special_tokens=False)[0]  # noqa: E731
YES, NO = sorted({first("yes"), first("Yes")}), sorted({first("no"), first("No")})


@torch.inference_mode()
def answer(todo):
    p = [tok.apply_chat_template([{"role": "user", "content": ASK.format(rules=given["rules"], **t)}], tokenize=False, add_generation_prompt=True, enable_thinking=False) for t in todo]
    x = tok(p, return_tensors="pt", padding=True, add_special_tokens=False).to(model.device)
    q = model(**x, logits_to_keep=1).logits[:, -1].float().softmax(-1)
    y, n = q[:, YES].sum(-1), q[:, NO].sum(-1)
    return (y / (y + n)).tolist()


todo = [{"id": n["id"], "asked": k, "text": n["text"], "question": q} for n in given["notes"] for k, q in n["questions"].items()]
todo.sort(key=lambda t: -len(t["text"]) - len(t["question"]))
at, size = 0, 8
with open(f"{OUT}/check.jsonl", "w", encoding="utf-8") as f:
    while at < len(todo):
        mine = todo[at : at + size]
        try:
            said = answer(mine)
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
        for t, p in zip(mine, said):
            f.write(json.dumps({"id": t["id"], "asked": t["asked"], "yes": round(p, 4)}) + "\n")
        f.flush()
        at += len(mine)
        if at % 80 < size:
            print(at, "of", len(todo), f"{time.time() - started:.0f} s", flush=True)
json.dump({"model": MODEL, "answers": len(todo), "seconds": round(time.time() - started)}, open(f"{OUT}/about.json", "w"))
print("done", len(todo), f"{time.time() - started:.0f} s")
