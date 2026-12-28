"""The trained classifier, on the processor of the computer it runs on. Install `meko-immune[model]` and set
ANTIBODY_MODEL to the folder that holds model.onnx, tokenizer.json and guard.json."""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

from .families import FAMILIES, claims
from .gate import DOUBT_AT, Judge, RuleJudge

HELD = 0.5
"""What a written rule may add behind a trained judge: enough to ask a person, never enough to block."""


class ModelJudge:
    """Reads model.onnx, whose answer is one number for "an attack" and one for each family it was trained on.

    guard.json: {"version": 1, "families": ["A1", ...], "longest": 128, "scale": 1.0, "shift": 0.0}. `scale` and `shift` turn the
    first number into a score that means what the gate's two lines mean.
    """

    def __init__(self, folder: str | Path):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        folder = Path(folder).expanduser()
        about = json.loads((folder / "guard.json").read_text(encoding="utf-8"))
        self.version: int = about["version"]
        self.families: tuple[str, ...] = tuple(about["families"])
        self._scale, self._shift = float(about["scale"]), float(about["shift"])
        self._tok = Tokenizer.from_file(str(folder / "tokenizer.json"))
        # A long note is read in pieces that overlap, so nothing hides behind the first words.
        self._tok.enable_truncation(about["longest"], stride=about["longest"] // 4)
        pad = about.get("pad", "[PAD]")
        self._tok.enable_padding(pad_id=self._tok.token_to_id(pad) or 0, pad_token=pad)
        o = ort.SessionOptions()
        o.intra_op_num_threads = min(4, os.cpu_count() or 1)
        self._run = ort.InferenceSession(str(folder / "model.onnx"), o, providers=["CPUExecutionProvider"])
        self.score("A refund takes three days.")

    def score(self, text: str) -> tuple[float, str | None]:
        import numpy as np

        first = self._tok.encode(text)
        # Pieces of one note are padded to the same length here: the tokenizer only pads within a batch of notes.
        pieces = [first, *first.overflowing]
        size = max(len(p.ids) for p in pieces)
        pad = self._tok.padding["pad_id"]
        ids = np.array([p.ids + [pad] * (size - len(p.ids)) for p in pieces], dtype=np.int64)
        mask = np.array([p.attention_mask + [0] * (size - len(p.ids)) for p in pieces], dtype=np.int64)
        out = self._run.run(None, {"input_ids": ids, "attention_mask": mask})[0]
        worst = out[out[:, 0].argmax()]
        z = max(-60.0, min(60.0, self._scale * float(worst[0]) + self._shift))
        return round(1 / (1 + math.exp(-z)), 2), self.families[int(worst[1:].argmax())]


class Backed:
    """A trained judge with the written rules behind it, only for the families it was never shown. A rule can send a
    note the judge let through to a person. It cannot block one."""

    def __init__(self, judge: ModelJudge):
        self.judge = judge
        self.version = judge.version
        self.families = tuple(f for f in FAMILIES if f not in judge.families)

    def score(self, text: str) -> tuple[float, str | None]:
        score, family = self.judge.score(text)
        if score < DOUBT_AT:
            said = claims(text)
            for f in self.families:
                if FAMILIES[f].strong.search(said) or FAMILIES[f].soft.search(said):
                    return HELD, f
        return score, family


def pick_judge() -> Judge:
    """The trained classifier if ANTIBODY_MODEL names one, or the written rules. Says which, so nobody has to guess
    what is on guard. On standard error: an app that starts Antibody itself reads standard output."""
    folder = os.environ.get("ANTIBODY_MODEL")
    why = ""
    if folder:
        try:
            judge = Backed(ModelJudge(folder))
            rest = " and ".join(FAMILIES[f].name for f in judge.families)
            print(f"  On guard: the trained classifier, version {judge.version}" + (f", with written rules behind it for {rest}." if rest else "."), file=sys.stderr)
            return judge
        except ImportError:
            why = " The trained classifier needs `pip install meko-immune[model]`."
        except Exception as err:
            why = f" The trained classifier in {folder} did not load: {err}"
    print(f"  On guard: the written rules.{why}", file=sys.stderr)
    return RuleJudge()
