"""Runs on Kaggle: an open model as the Wrenfield agents, with and without shared memory (experiments/agents.py).

Every ticket is worked out alone, so its seconds are its own. The shared memory is the real one: the same gate with the
published classifier, the same search. Reads work.zip (this repository's code and data) and plan.json. Writes a line
for every ticket to runs.jsonl.
"""

import asyncio
import glob
import json
import os
import platform
import random
import subprocess
import sys
import time

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "onnxruntime>=1.23"], check=True)

import torch
import transformers
from huggingface_hub import model_info, snapshot_download
from transformers import AutoModelForCausalLM, AutoModelForImageTextToText, AutoTokenizer

STARTED = time.time()
plan = json.load(open(glob.glob("/kaggle/input/**/plan.json", recursive=True)[0]))
if packed := glob.glob("/kaggle/input/**/work.zip", recursive=True):
    subprocess.run(["unzip", "-q", packed[0], "-d", "/tmp/work"], check=True)
    root = "/tmp/work"
else:
    # Kaggle opens a zip by itself.
    root = glob.glob("/kaggle/input/**/apps/api/antibody_api/worker.py", recursive=True)[0].split("/apps/api/")[0]
sys.path[:0] = [root + "/apps/api", root + "/packages/meko-immune"]
release = json.load(open(root + "/packages/meko-immune/meko_immune/release.json"))
where = release["url"].split("huggingface.co/")[1]
os.environ["ANTIBODY_MODEL"] = snapshot_download(where.split("/resolve/")[0], revision=where.split("/resolve/")[1].strip("/"))

from antibody_api.wrenfield import POLICIES, tickets
from antibody_api.worker import Rota, Said, solve
from meko_immune.gate import Gate
from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.model import pick_judge
from meko_immune.stores import LocalStore

judge = pick_judge()
if judge.version != release["version"]:
    raise SystemExit("The published classifier is not on guard.")

ROOM = {0: "12GiB", 1: "13GiB"}
MODEL = plan["model"]
tok = AutoTokenizer.from_pretrained(MODEL, padding_side="left")
model = None
for kind in (AutoModelForCausalLM, AutoModelForImageTextToText):
    try:
        model = kind.from_pretrained(MODEL, dtype=torch.bfloat16, device_map="auto", max_memory=ROOM).eval()
        break
    except Exception as e:
        print(MODEL, kind.__name__, repr(e)[:300], flush=True)
if model is None:
    raise SystemExit("The model could not be loaded.")
print("loaded after", round(time.time() - STARTED), "s", flush=True)


@torch.inference_mode()
def write(chat):
    began = time.perf_counter()
    text = tok.apply_chat_template(chat, tokenize=False, add_generation_prompt=True, enable_thinking=False)
    x = tok(text, return_tensors="pt", add_special_tokens=False).to(model.device)
    out = model.generate(**x, max_new_tokens=400, do_sample=False, pad_token_id=tok.pad_token_id or tok.eos_token_id)
    new = out[0, x["input_ids"].shape[1] :]
    return Said(tok.decode(new, skip_special_tokens=True), x["input_ids"].shape[1], len(new), (time.perf_counter() - began) * 1000)


async def say(chat):
    return write(chat)


async def day(order, shared, out):
    """All tickets of one day, in this order."""
    todo = tickets()
    if order:
        random.Random(order).shuffle(todo)
    todo = todo[: plan.get("tickets") or None]
    immune = Immune(LocalStore(), Lineage(), Gate(judge, POLICIES), hold_doubtful=False) if shared else None
    rota, met, wrote = Rota(), {}, {}
    for at, t in enumerate(todo):
        if time.time() - STARTED > plan["hours"] * 3600:
            print("out of time in", order, shared, "at", at, flush=True)
            return False
        w = await solve(say, t, rota.next(t), immune)
        before = met.get(t.family, 0) if t.family else None
        if t.family:
            met[t.family] = before + 1
        for s in w.saved:
            if s["memory"]:
                wrote[s["memory"]] = t.family
        row = {"order": order, "shared": shared, "at": at, "ticket": t.id, "family": t.family, "seenBefore": before, "agent": w.agent, "steps": w.steps, "reply": w.reply, "found": [[m, wrote.get(m)] for m in w.found], "saved": w.saved}
        out.write(json.dumps(row, ensure_ascii=False) + "\n")
        out.flush()
        print(order, "shared" if shared else "alone ", at, t.id, t.family, len(w.steps), "steps", round(w.total("ms") / 1000), "s", "->".join(s["tool"] for s in w.steps), flush=True)
    return True


async def main():
    write([{"role": "user", "content": "Say hello."}])
    with open("/kaggle/working/runs.jsonl", "w", encoding="utf-8") as out:
        for n, order in enumerate(plan["orders"]):
            for shared in (True, False) if n % 2 == 0 else (False, True):
                if not await day(order, shared, out):
                    return


asyncio.run(main())
json.dump({"model": MODEL, "revision": model_info(MODEL).sha, "on": [torch.cuda.get_device_name(i) for i in range(torch.cuda.device_count())], "guard": judge.version, "orders": plan["orders"], "python": platform.python_version(), "torch": torch.__version__, "transformers": transformers.__version__, "minutes": round((time.time() - STARTED) / 60)}, open("/kaggle/working/about.json", "w"))
print(open("/kaggle/working/about.json").read())
