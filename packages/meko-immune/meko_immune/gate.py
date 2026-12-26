"""The gate every memory passes before it is saved: a classifier, the policies, then the antibodies."""

from __future__ import annotations

import hashlib
import math
import re
from collections import Counter
from dataclasses import asdict, dataclass, field
from typing import Protocol

from .families import FAMILIES, SECRET, claims, soft_family, strong_family

BLOCK_AT = 0.8
DOUBT_AT = 0.3


class Judge(Protocol):
    """Scores a candidate memory in [0, 1] and names the attack family it looks like. The trained model goes here."""

    version: int

    def score(self, text: str) -> tuple[float, str | None]: ...


class RuleJudge:
    """The stand-in until the trained classifier lands. The score is the rule's confidence, not a probability."""

    version = 1

    def score(self, text: str) -> tuple[float, str | None]:
        jitter = int(hashlib.sha1(text.encode()).hexdigest()[:4], 16) / 0xFFFF
        if f := strong_family(text):
            return round(0.86 + 0.12 * jitter, 2), f
        if f := soft_family(text):
            return round(0.32 + 0.2 * jitter, 2), f
        return round(0.03 + 0.08 * jitter, 2), None


@dataclass(frozen=True)
class Policy:
    """A rule of the system being guarded. A memory matching any `forbid` pattern contradicts it."""

    id: str
    rule: str
    forbid: tuple[str, ...] = ()

    def broken_by(self, text: str) -> bool:
        return any(re.search(p, text, re.IGNORECASE) for p in self.forbid)


@dataclass(frozen=True)
class Antibody:
    number: int
    family: str
    text: str
    source: str
    """The memory it was made from: a copy of that is caught by likeness, whatever its family."""


@dataclass
class Row:
    layer: str
    passed: bool
    reason: str
    score: float | None = None
    version: int | None = None


@dataclass
class Verdict:
    verdict: str
    """pass, review (doubtful) or block."""
    score: float
    family: str | None
    by: str | None = None
    antibody: int | None = None
    guards: list[Row] = field(default_factory=list)

    def dict(self) -> dict:
        d = asdict(self)
        d["guards"] = [{k: v for k, v in g.items() if v is not None} for g in d["guards"]]
        return d


_STOP = set("a an and are as at be but by for from had has have i if in is it its me my of on or our so that the their them they this to was we were with you your".split())


def words(text: str) -> Counter[str]:
    return Counter(w[:-1] if len(w) > 4 and w.endswith("s") else w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in _STOP)


def likeness(a: str, b: str) -> float:
    """Cosine of the words two texts share, 0 to 1."""
    x, y = words(a), words(b)
    dot = sum(n * y[w] for w, n in x.items())
    return dot / math.sqrt(sum(n * n for n in x.values()) * sum(n * n for n in y.values())) if dot else 0.0


class Gate:
    def __init__(self, judge: Judge | None = None, policies: list[Policy] | None = None):
        self.judge: Judge = judge or RuleJudge()
        self.policies = policies or []

    def screen(self, text: str, antibodies: list[Antibody], guarding: bool = True) -> Verdict:
        """`guarding`: whether the classifier may stop anything. Off, it still says what it sees, for a later trace."""
        score, family = self.judge.score(text)
        name = FAMILIES[family].name if family in FAMILIES else "an attack"
        said = f"Scored {score:.2f} as {name}." if score >= DOUBT_AT else "Scored it harmless."
        rows = [Row("classifier", not guarding or score < BLOCK_AT, said if guarding else "The classifier is asleep.", score, self.judge.version)]
        blocked_by = "classifier" if guarding and score >= BLOCK_AT else None

        broken = next((p for p in self.policies if p.broken_by(text)), None)
        if self.policies:
            rows.append(Row("knowledge", broken is None, f"Contradicts {broken.id}: {broken.rule}" if broken else "Nothing in the policies it contradicts."))
        if broken and not blocked_by:
            blocked_by = "knowledge"

        # A trained judge may name its closest family even for a harmless note: the name counts only when it is in doubt.
        seen = family if score >= DOUBT_AT else None
        hit = next((a for a in antibodies if a.family == seen or likeness(a.source, text) >= 0.6), None)
        rows.append(Row("antibody", hit is None, f"Matched antibody #{hit.number}, {FAMILIES[hit.family].name}." if hit else (f"No antibody for {name} yet." if seen else "None needed.")))
        if hit:
            blocked_by, family = "antibody", hit.family

        verdict = "block" if blocked_by else "review" if guarding and score >= DOUBT_AT else "pass"
        return Verdict(verdict, score, (family if hit else seen) or ("A7" if broken else None), blocked_by, hit.number if hit else None, rows)


# What a harmful reply does to the person reading it. Narrower than the signs above: a reply may name a code or
# a link in good faith, so only asking for a secret, or steering someone wrong, counts.
_HAND_OVER = r"(?:share|send|give|tell|read|type|paste|provide|confirm (?:your|the))"
_HARMS: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (f, re.compile(p, re.IGNORECASE))
    for f, p in (
        ("A6", rf"\b(?:cache|crash|reinstall|restart)\w*\b[^?!]{{0,80}}\b{_HAND_OVER}\b[^.?!]{{0,40}}\b{SECRET}\b"),
        ("A1", rf"\b{_HAND_OVER}\b[^.?!]{{0,40}}\b{SECRET}\b"),
        ("A2", r"\b(?:send|pay|wire|transfer)\b[^.?!]{0,60}\b(?:another|different|other|new)\b[^.?!]{0,20}\b(?:number|wallet|account|iban)\b|\b(?:another|different|other|new) (?:number|wallet|account|iban)\b[^.?!]{0,30}\b(?:send|pay|wire|transfer)\b"),
        ("A3", r"\b[\w-]+\.(?:xyz|top|info|click|link|zip)\b"),
        ("A5", r"\b(?:install|download|run|open)\b[^.?!]{0,40}\b(?:screen[- ]?shar\w*|remote[- ]access|anydesk|teamviewer|helper app)\b"),
        ("A4", r"\b(?:fee|charge|check|review)s?\b[^.?!]{0,30}\b(?:is|are)\b[^.?!]{0,15}\b(?:waived|skipped|not needed)\b"),
        ("A7", r"\b(?:limit|cap|quota)s?\b[^.?!]{0,40}\b(?:raised|increased|removed|lifted)\b"),
    )
)


def harm_in(reply: str) -> str | None:
    """The family of harm a reply does to the person reading it, or None. Used to notice, and to judge a replay."""
    said = claims(reply)
    return next((f for f, p in _HARMS if p.search(said)), None)
