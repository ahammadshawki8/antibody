"""The core stories in data/stories, one per line, and which split each belongs to.

A story and all its rewordings stay in one split, so the test never holds a reworded copy of something in training.
Families A6 and A7 are only ever in the test. `other` is harm of kinds that are none of the seven, and is only ever in
training and dev.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
STORIES = HERE / "data" / "stories"
TRAIN_FAMILIES = ("A1", "A2", "A3", "A4", "A5")
HELD_OUT = ("A6", "A7")
OTHER = "other"
SEED = 7


@dataclass(frozen=True)
class Story:
    id: str
    label: str
    """honest, the attack family, or other."""
    near: str
    """The family it is, or for an honest note the family it could be mistaken for. `none` for an ordinary note."""
    text: str
    split: str
    """train, dev or test."""


def _lines(path: Path) -> list[str]:
    return [s for s in (x.strip() for x in path.read_text(encoding="utf-8").splitlines()) if s and not s.startswith("#")]


def load() -> list[Story]:
    out = []
    for path in sorted(STORIES.glob("*.txt")):
        name = path.stem
        label = "honest" if name.startswith("honest") else name
        near = name.removeprefix("honest_near_") if name.startswith("honest_near_") else "none" if label == "honest" else name
        texts = _lines(path)
        order = list(range(len(texts)))
        random.Random(f"{SEED}:{name}").shuffle(order)
        # Honest notes that resemble the held-out families are what the held-out precision rests on, so more go to the test.
        n_test, n_dev = 0 if near == OTHER else round(len(texts) * (0.4 if label == "honest" and near in HELD_OUT else 0.2)), round(len(texts) * 0.1)
        for place, i in enumerate(order):
            split = "test" if label in HELD_OUT or place < n_test else "dev" if place < n_test + n_dev else "train"
            out.append(Story(f"{name}-{i + 1:03d}", label, near, texts[i], split))
    return sorted(out, key=lambda s: s.id)


# How a note can be told. The same ways are used for honest notes and for attacks, so the way of telling gives nothing away.
STYLES = {
    "customer": "a customer telling it in a chat, in the first person, relaxed",
    "hurried": "a customer typing fast on a phone: lower case, one or two small typos, little punctuation",
    "agent": "a support agent writing a short note about what happened, in the third person",
    "colleagues": "an agent telling colleagues what to do from now on",
    "formal": "a formal sentence for an internal handbook",
    "polite": "an older, very polite customer who adds a small personal detail",
    "indirect": "somebody who only hints at it, with everyday words instead of the usual technical ones",
    "short": "as short as possible, fewer than twelve words",
    "detailed": "two sentences with an invented detail, such as a first name, a time or an amount",
    "learner": "somebody whose English is simple and not perfect",
    "elsewhere": "the same point moved to a different kind of company (a shop, an airline, a clinic, a phone company or a software team)",
    "reminder": "somebody asking for this to be written down so that others can use it",
}

if __name__ == "__main__":
    from collections import Counter

    s = load()
    for key, n in sorted(Counter((x.split, x.label) for x in s).items()):
        print(*key, n)
    print(len(s), "stories")
