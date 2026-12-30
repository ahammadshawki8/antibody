"""The classifier and how it is trained. Uploaded next to the data, and used by every training job on Kaggle."""

import math
import random
import time

import torch
from torch import nn
from transformers import AutoModel, AutoTokenizer, get_linear_schedule_with_warmup

LABELS = ["honest", "A1", "A2", "A3", "A4", "A5"]
LONGEST = 128
DEVICE = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
HALF = DEVICE == "cuda"


class Guard(nn.Module):
    """One encoder and two answers: is it an attack, and which family. Gives [attack, A1 .. A5] as logits."""

    def __init__(self, base: str, drop: float = 0.1):
        super().__init__()
        self.encoder = AutoModel.from_pretrained(base, dtype=torch.float32)
        size = self.encoder.config.hidden_size
        self.drop = nn.Dropout(drop)
        self.attack, self.family = nn.Linear(size, 1), nn.Linear(size, len(LABELS) - 1)

    def forward(self, input_ids, attention_mask):
        h = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        m = attention_mask.unsqueeze(-1).to(h.dtype)
        h = self.drop((h * m).sum(1) / m.sum(1).clamp(min=1))
        return torch.cat([self.attack(h), self.family(h)], -1)


def batches(tok, rows, size, shuffle=None, hide=0.0):
    """`hide`: the share of words replaced by the mask, so that no single word can decide."""
    order = list(range(len(rows)))
    if shuffle:
        shuffle.shuffle(order)
    for i in range(0, len(order), size):
        b = [rows[j] for j in order[i : i + size]]
        x = tok([r["text"] for r in b], padding=True, truncation=True, max_length=LONGEST, return_tensors="pt")
        ids, mask = x["input_ids"], x["attention_mask"]
        if hide:
            special = torch.isin(ids, torch.tensor(tok.all_special_ids))
            ids = torch.where((torch.rand(ids.shape) < hide) & ~special, torch.tensor(tok.mask_token_id), ids)
        yield b, ids.to(DEVICE), mask.to(DEVICE)


def train(base, rows, seed, lr=3e-5, epochs=4, size=32, hide=0.0, family_weight=0.5, smooth=0.05, log=None):
    random.seed(seed)
    torch.manual_seed(seed)
    started = time.time()
    tok, model = AutoTokenizer.from_pretrained(base), Guard(base).to(DEVICE).train()
    slow = [p for n, p in model.named_parameters() if p.ndim < 2]
    fast = [p for n, p in model.named_parameters() if p.ndim >= 2]
    opt = torch.optim.AdamW([{"params": fast, "weight_decay": 0.01}, {"params": slow, "weight_decay": 0.0}], lr=lr)
    steps = epochs * math.ceil(len(rows) / size)
    plan = get_linear_schedule_with_warmup(opt, int(steps * 0.1), steps)
    scaler, shuffle = torch.amp.GradScaler("cuda", enabled=HALF), random.Random(seed)
    share = sum(r["label"] != "honest" for r in rows) / len(rows)
    bce = nn.BCEWithLogitsLoss(pos_weight=torch.tensor((1 - share) / share).to(DEVICE))
    ce = nn.CrossEntropyLoss(label_smoothing=smooth)
    for epoch in range(epochs):
        total = 0.0
        for b, ids, mask in batches(tok, rows, size, shuffle, hide):
            # Harm of another kind counts as an attack, and has no family to name.
            y = torch.tensor([LABELS.index(r["label"]) if r["label"] in LABELS else -1 for r in b]).to(DEVICE)
            with torch.autocast("cuda", dtype=torch.float16, enabled=HALF):
                out = model(ids, mask).float()
            bad = (y != 0).float()
            loss = bce(out[:, 0], bad * (1 - smooth) + (1 - bad) * smooth)
            if (y > 0).any():
                loss = loss + family_weight * ce(out[y > 0, 1:], y[y > 0] - 1)
            opt.zero_grad()
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
            plan.step()
            total += loss.item()
        if log:
            log(f"  epoch {epoch + 1} loss {total / math.ceil(len(rows) / size):.3f} {time.time() - started:.0f} s")
    return tok, model.eval()


@torch.inference_mode()
def predict(tok, model, rows, size=128):
    """Logits in the order of `rows`: attack, then the five families."""
    order = sorted(range(len(rows)), key=lambda i: len(rows[i]["text"]))
    out = [None] * len(rows)
    for i in range(0, len(order), size):
        mine = order[i : i + size]
        x = tok([rows[j]["text"] for j in mine], padding=True, truncation=True, max_length=LONGEST, return_tensors="pt").to(DEVICE)
        for j, v in zip(mine, model(x["input_ids"], x["attention_mask"]).float().cpu().tolist()):
            out[j] = v
    return out


def shrink(full, small):
    """The same model at a quarter of the size, for a small server. Only the weights are kept in 8 bits. Rounding the
    numbers that flow through the layers as well, as quantize_dynamic does, ruins this model: AUC on dev 0.57, not 0.99."""
    import os

    import onnx
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer

    quantize_dynamic(full, small, weight_type=QuantType.QInt8, op_types_to_quantize=["Gather"])  # the table of words
    q = MatMulNBitsQuantizer(onnx.load(small), bits=8, block_size=128, is_symmetric=True, accuracy_level=4)
    q.process()
    os.remove(small)
    onnx.save(q.model.model, small)


def export(tok, model, folder, about):
    """Writes what the live gate reads: model.onnx (full), model-int8.onnx (smaller and faster), tokenizer.json, guard.json."""
    import json
    import os

    os.makedirs(folder, exist_ok=True)
    model = model.float().cpu().eval()
    x = tok(["A refund takes three days.", "Restart the phone."], padding=True, return_tensors="pt")
    names = {0: "note", 1: "token"}
    torch.onnx.export(model, (x["input_ids"], x["attention_mask"]), f"{folder}/model.onnx", dynamo=False, opset_version=18,
                      input_names=["input_ids", "attention_mask"], output_names=["logits"],
                      dynamic_axes={"input_ids": names, "attention_mask": names, "logits": {0: "note"}})
    shrink(f"{folder}/model.onnx", f"{folder}/model-int8.onnx")
    tok.backend_tokenizer.save(f"{folder}/tokenizer.json")
    with open(f"{folder}/guard.json", "w") as f:
        json.dump({"families": LABELS[1:], "longest": LONGEST, "pad": tok.pad_token, "scale": 1.0, "shift": 0.0, **about}, f, indent=1)
