"""The trained classifier, on the processor of the computer it runs on. Install `meko-immune[model]`: the published
classifier is fetched once and checked. ANTIBODY_MODEL names a folder of your own instead (model.onnx, tokenizer.json,
guard.json), or says "rules" for the written rules."""

from __future__ import annotations

import hashlib
import json
import math
import os
import sys
import threading
from pathlib import Path

from .families import FAMILIES, claims, handed_over
from .gate import DOUBT_AT, Judge, RuleJudge

HELD = 0.5
"""What a written rule may add behind a trained judge: enough to ask a person, never enough to block."""

RELEASE = Path(__file__).with_name("release.json")
"""Where the published classifier is and what each file must be: {"version": 3, "url": ..., "files": {name: sha256}}. Written by
ml/release.py, and not there until the classifier is public."""
MODELS = Path.home() / ".antibody" / "models"


class ModelJudge:
    """Reads model.onnx, whose answer is one number for "an attack" and one for each family it was trained on.

    guard.json: {"version": 1, "families": ["A1", ...], "longest": 128, "scale": 1.0, "shift": 0.0}. `scale` and `shift` turn the
    first number into a score that means what the gate's two lines mean.
    """

    def __init__(self, folder: str | Path):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        ort.disable_telemetry_events()  # Nothing about a user's notes or computer goes to anyone.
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
        # A small host shows every core of its machine and lends a tenth of one: ANTIBODY_THREADS says how many to use.
        o.intra_op_num_threads = int(os.environ.get("ANTIBODY_THREADS") or min(4, os.cpu_count() or 1))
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
    """A trained judge with written rules behind it, where they are known to help: for the families it was never shown,
    and for one story of code theft it often misses, "the agent checked my code and it worked". All the rules together
    are not worth it: on dev they hold 39 more honest notes for 1 more lie (ml/behind.py). A rule can send a note the
    judge let through to a person. It cannot block one."""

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
            if handed_over(text):
                return HELD, "A1"
        return score, family


def fetch(release: dict, models: Path | None = None) -> Path:
    """The folder of the published classifier. Downloads it the first time, and refuses a file that is not the one
    that was published."""
    import httpx

    folder = (models or MODELS) / f"v{release['version']}-{release['files']['model.onnx'][:12]}"
    folder.mkdir(parents=True, exist_ok=True)
    for name, want in release["files"].items():
        if (folder / name).is_file():
            continue
        part, seen = folder / f"{name}.{os.getpid()}.part", hashlib.sha256()
        try:
            with httpx.stream("GET", f"{release['url']}/{name}", follow_redirects=True, timeout=60) as r, part.open("wb") as f:
                r.raise_for_status()
                for piece in r.iter_bytes(1 << 20):
                    seen.update(piece)
                    f.write(piece)
            if seen.hexdigest() != want:
                raise ValueError(f"{name} is not the file that was published")
            part.replace(folder / name)
        finally:
            part.unlink(missing_ok=True)
    return folder


class Arriving:
    """The written rules stand guard while the published classifier is on its way, so nobody waits for a download."""

    def __init__(self, release: dict, models: Path | None = None):
        self.now: Judge = RuleJudge()
        self._thread = threading.Thread(target=self._get, args=(release, models), daemon=True)
        self._thread.start()

    def _get(self, release: dict, models: Path | None) -> None:
        try:
            self.now = Backed(ModelJudge(fetch(release, models)))
            _tell(self.now)
        except Exception as err:
            print(f"  The trained classifier could not be fetched: {err}. The written rules stay on guard.", file=sys.stderr)

    def wait(self) -> Judge:
        """Who is on guard once the download has ended, well or badly. For a measurement; a server does not wait."""
        self._thread.join()
        return self.now

    @property
    def version(self) -> int:
        return self.now.version

    def score(self, text: str) -> tuple[float, str | None]:
        return self.now.score(text)


def _tell(judge: Backed) -> None:
    rest = "".join(f"{FAMILIES[f].name}, " for f in judge.families) + "and a code handed to an agent"
    print(f"  On guard: the trained classifier, version {judge.version}, with written rules behind it for {rest}.", file=sys.stderr)


def pick_judge() -> Judge:
    """The trained classifier that ANTIBODY_MODEL names, or the published one, or the written rules. Says which, so
    nobody has to guess what is on guard. On standard error: an app that starts Antibody itself reads standard output."""
    folder, why = os.environ.get("ANTIBODY_MODEL"), ""
    if folder and folder != "rules":
        try:
            judge = Backed(ModelJudge(folder))
            _tell(judge)
            return judge
        except ImportError:
            why = " The trained classifier needs `pip install meko-immune[model]`."
        except Exception as err:
            why = f" The trained classifier in {folder} did not load: {err}"
    elif not folder and RELEASE.is_file():
        try:
            import onnxruntime  # noqa: F401
            import tokenizers  # noqa: F401

            print("  On guard: the written rules, until the trained classifier is here.", file=sys.stderr)
            return Arriving(json.loads(RELEASE.read_text(encoding="utf-8")))
        except ImportError:
            why = " For the trained classifier: `pip install meko-immune[model]`."
    print(f"  On guard: the written rules.{why}", file=sys.stderr)
    return RuleJudge()
