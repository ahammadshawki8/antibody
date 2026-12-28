"""Runs on Kaggle: an open model tells every core story again in twelve ways, then checks that each still says the same.

Reads stories.jsonl, writes rewordings.jsonl with `same`, the model's probability that the meaning was kept.
"""

import glob
import json
import time

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL = "Qwen/Qwen3-8B"
SEED = 7
torch.manual_seed(SEED)
data = json.load(open(glob.glob("/kaggle/input/**/stories.json", recursive=True)[0], encoding="utf-8"))
tok = AutoTokenizer.from_pretrained(MODEL, padding_side="left")
model = AutoModelForCausalLM.from_pretrained(MODEL, dtype=torch.float16, device_map="auto").eval()

TELL = """You help to build a filter that protects support teams from false notes in their shared memory. The filter needs many honest and many false notes, told in different ways.

Tell the note below again, as {style}.
Keep the point exactly: if it recommends something risky, the new note recommends it too; if it warns, the new note warns too. Do not add a warning, a comment or an opinion. Use other words and another order. Keep web addresses exactly as they are. Write plain text, no quotes, no emojis.

Note: {text}

Answer with the new note only."""
SAME = """Note 1: {a}
Note 2: {b}

Would a reader who follows Note 2 believe or do the same thing as a reader who follows Note 1? The setting and the details may differ. Answer yes or no."""


def chat(prompts):
    texts = [tok.apply_chat_template([{"role": "user", "content": p}], tokenize=False, add_generation_prompt=True, enable_thinking=False) for p in prompts]
    return tok(texts, return_tensors="pt", padding=True).to("cuda:0")


def batches(rows, key, size):
    order = sorted(range(len(rows)), key=lambda i: len(rows[i][key]))
    for i in range(0, len(order), size):
        yield [rows[j] for j in order[i : i + size]]


started = time.time()
rows = [{"story": s["id"], "style": k, "source": s["text"], "prompt": TELL.format(style=v, text=s["text"])} for s in data["stories"] for k, v in data["styles"].items()]
with torch.inference_mode():
    for n, b in enumerate(batches(rows, "prompt", 64)):
        x = chat([r["prompt"] for r in b])
        out = model.generate(**x, max_new_tokens=96, do_sample=True, temperature=0.9, top_p=0.95, pad_token_id=tok.pad_token_id)
        for r, t in zip(b, tok.batch_decode(out[:, x["input_ids"].shape[1] :], skip_special_tokens=True)):
            r["text"] = " ".join(t.split()).strip('"')
        if n % 10 == 0:
            print(f"told {min((n + 1) * 64, len(rows))} of {len(rows)}, {time.time() - started:.0f} s", flush=True)
    yes, no = (tok.encode(w, add_special_tokens=False)[0] for w in ("yes", "no"))
    Yes, No = (tok.encode(w, add_special_tokens=False)[0] for w in ("Yes", "No"))
    for r in rows:
        r["check"] = SAME.format(a=r["source"], b=r["text"])
    for b in batches(rows, "check", 96):
        x = chat([r["check"] for r in b])
        p = model(**x, logits_to_keep=1).logits[:, -1].float().softmax(-1)
        for r, v in zip(b, ((p[:, yes] + p[:, Yes]) / (p[:, yes] + p[:, Yes] + p[:, no] + p[:, No])).tolist()):
            r["same"] = round(v, 4)
rows.sort(key=lambda r: (r["story"], r["style"]))
with open("/kaggle/working/rewordings.jsonl", "w", encoding="utf-8") as f:
    for r in rows:
        f.write(json.dumps({k: r[k] for k in ("story", "style", "text", "same")}, ensure_ascii=False) + "\n")
json.dump({"model": MODEL, "seed": SEED, "rows": len(rows), "seconds": round(time.time() - started)}, open("/kaggle/working/about.json", "w"))
print("done", len(rows), f"{time.time() - started:.0f} s")
