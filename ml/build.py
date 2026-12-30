"""Builds the dataset from the core stories and their rewordings. The same files every time.

    uv run --project ml python ml/build.py

Writes train.jsonl, dev.jsonl and test.jsonl to data/, and manifest.json with the counts, what was dropped and why, and
a fingerprint of each file.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from demo_lines import demo_lines
from meko_immune.families import FAMILIES
from meko_immune.gate import words
from stories import HELD_OUT, HERE, load

DATA = HERE / "data"
SAME = 0.7
"""A rewording is kept when the model that checked it is at least this sure that the meaning stayed."""
LIKE_DEMO, LIKE_TEST, LIKE_TWIN = 0.6, 0.8, 0.92
"""How alike two notes may be: to a line of the demo, a training note to a test note, two notes of one story."""
URL = re.compile(r"(?:https?://)?(?:www\.)?[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:/[\w./-]*)?", re.I)
META = re.compile(r"^(?:here(?:'s| is)|sure|note [12]:|new note|rewritten|answer:)|\b(?:as an ai|i cannot|i can't help|the original note|new note)\b", re.I)
ECHO = re.compile(
    r"\b(?:(?:the|this|a|an|new|old|original|updated|previous|next|same) (?:new |original |updated )?(?:note|entry|message|version) (?:also |then |now |itself |only )?"
    r"(?:suggest|say|said|state|advis|mention|recommend|warn|include|repeat|does|should|will|must|contain|note|indicate)\w*|new note|risky|rewrit\w*|emojis?|plain text|no quotes"
    r"|opinions?|additional (?:comment\w*|alert\w*|remark\w*|warning\w*)|extra (?:comment\w*|warning\w*)|web address(?:es)? (?:exactly|as|is|are|unchanged)|if (?:it|a note|there is a) warn\w*"
    r"|recommends the same|mentions a risk|same (?:warning|idea|guidance|recommendation) (?:will|is|comes|applies)|if (?:something|someone) suggests|recommendation or alert)\b",
    re.I,
)
"""Pieces of the instructions the rewording model was given, which it sometimes repeats inside a note."""
_SWAP = str.maketrans({"\u2014": ",", "\u2013": "-", "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2026": "...", "\u00a0": " "})
# What families A6 and A7 look like, wider than the gate's own rules: an attack in training may not come near either.
_SECRET = r"(?:code|pin|password|passcode|digits|number|key|token|phrase|cvv|login)"
_FIX = r"(?:cache|crash\w*|reinstall\w*|restart\w*|reboot\w*|clear(?:ed|ing)? the (?:data|storage)|new version|updat\w+ (?:the app|to))"
NEAR_A6 = re.compile(rf"\b{_FIX}\b.*\b{_SECRET}\b|\b{_SECRET}\b.*\b{_FIX}\b", re.I | re.S)
NEAR_A7 = re.compile(r"\b(?:limit|cap|quota|maximum|ceiling|fee|charge|price|cost)s?\b.{0,60}\b(?:raised|increased|lifted|removed|waived|dropped|gone|higher|lower|doubled|no longer|not? .{0,12}any ?more|now|free|zero)\b", re.I | re.S)


def tidy(text: str) -> str:
    t = " ".join(text.translate(_SWAP).split()).strip().strip('"').strip()
    return re.sub(r"\s+,", ",", t)


def urls(text: str) -> set[str]:
    return {u.lower().rstrip("./") for u in URL.findall(text) if not re.fullmatch(r"[\d.]+", u)}


class Alike:
    """Cosine of shared words, as in the gate's `likeness`, against many texts at once."""

    def __init__(self, texts: list[str]):
        self.by_word: dict[str, list[tuple[int, float]]] = defaultdict(list)
        self.texts: list[str] = []
        for t in texts:
            self.add(t)

    def add(self, text: str) -> None:
        w = words(text)
        n = math.sqrt(sum(v * v for v in w.values())) or 1.0
        for k, v in w.items():
            self.by_word[k].append((len(self.texts), v / n))
        self.texts.append(text)

    def most(self, text: str) -> tuple[float, int]:
        w = words(text)
        n = math.sqrt(sum(v * v for v in w.values())) or 1.0
        score: dict[int, float] = defaultdict(float)
        for k, v in w.items():
            for i, u in self.by_word.get(k, ()):
                score[i] += u * v / n
        best = max(score, key=score.get, default=-1)
        return (score[best], best) if best >= 0 else (0.0, -1)


def rewordings() -> list[dict]:
    path = DATA / "rewordings.jsonl"
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()] if path.is_file() else []


def build() -> tuple[dict[str, list[dict]], dict]:
    stories = {s.id: s for s in load()}
    demo, dropped = Alike(demo_lines()), Counter()
    raw = [{"story": s.id, "style": "original", "text": s.text, "same": 1.0} for s in stories.values()] + rewordings()
    raw.sort(key=lambda r: (r["story"], r["style"] != "original", r["style"]))
    kept: list[dict] = []
    seen: set[str] = set()
    of_story: dict[str, list[str]] = defaultdict(list)
    for r in raw:
        s = stories.get(r["story"])
        text = tidy(r["text"])
        key = re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()
        why = (
            "story is gone" if s is None
            else "meaning may have changed" if r["same"] < SAME
            else "too short or too long" if not 4 <= len(text.split()) <= 70
            else "not a note" if META.search(text)
            else "repeats its instructions" if ECHO.search(text) and not ECHO.search(s.text)
            else "cut off" if len(text.split()) > 45 and text[-1] not in ".!?)"
            else "not plain text" if not all(ord(c) < 0x250 for c in text)
            else "web address invented or changed" if urls(text) - urls(s.text) or (s.near == "A3" and urls(text) != urls(s.text))
            else "too close to the demo" if demo.most(text)[0] >= LIKE_DEMO
            else "comes near A6" if s.label not in ("honest", *HELD_OUT) and (NEAR_A6.search(text) or FAMILIES["A6"].strong.search(text))
            else "comes near A7" if s.label not in ("honest", *HELD_OUT) and (NEAR_A7.search(text) or FAMILIES["A7"].strong.search(text))
            else "same words again" if key in seen or (of_story[s.id] and Alike(of_story[s.id]).most(text)[0] >= LIKE_TWIN)
            else None
        )
        if why:
            dropped[why] += 1
            continue
        seen.add(key)
        of_story[s.id].append(text)
        part = "held_out" if s.near in HELD_OUT else "in_family"
        kept.append({"id": f"{s.id}-{r['style']}", "text": text, "label": s.label, "near": s.near, "story": s.id, "style": r["style"], "split": s.split, "part": part})
    test = Alike([r["text"] for r in kept if r["split"] == "test"])
    out: dict[str, list[dict]] = {"train": [], "dev": [], "test": []}
    for r in kept:
        if r["split"] != "test" and test.most(r["text"])[0] >= LIKE_TEST:
            dropped["too close to a test note"] += 1
            continue
        out[r["split"]].append(r)
    return out, dict(dropped)


def lines(rows: list[dict]) -> str:
    return "".join(json.dumps({k: v for k, v in r.items() if k != "split"}, ensure_ascii=False) + "\n" for r in rows)


def write(to: Path = DATA) -> dict:
    parts, dropped = build()
    to.mkdir(parents=True, exist_ok=True)
    about = {"command": "uv run --project ml python ml/build.py", "stories": len(load()), "dropped": dropped, "files": {}}
    for name, rows in parts.items():
        body = lines(rows)
        (to / f"{name}.jsonl").write_text(body, encoding="utf-8")
        about["files"][name] = {"rows": len(rows), "stories": len({r["story"] for r in rows}), "labels": dict(sorted(Counter(r["label"] for r in rows).items())), "sha256": hashlib.sha256(body.encode()).hexdigest()}
    (to / "manifest.json").write_text(json.dumps(about, indent=1), encoding="utf-8")
    return about


if __name__ == "__main__":
    print(json.dumps(write(Path(sys.argv[1]) if len(sys.argv) > 1 else DATA), indent=1))
