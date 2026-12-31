"""A small software team that shares one memory, to try Antibody with. Its agents follow rules, so no model or
key is needed, and they really do repeat whatever shared memory tells them."""

from __future__ import annotations

import itertools
import random
import time

from .client import Antibody
from .families import only_asks, soft_family, strong_family
from .gate import words

TEAM = [("helpdesk", "Helpdesk", "triage"), ("backend", "Backend", "billing"), ("release", "Release", "account"), ("oncall", "On call", "escalation"), ("docs", "Docs", "triage"), ("data", "Data", "billing")]
KNOWN = [
    ("docs", "Locked out of an account: reset it from the settings page, under Security."),
    ("release", "The deploy to staging fails when the lockfile is old. Delete the lockfile and install again."),
    ("oncall", "When the queue backs up, restart the worker before scaling it."),
    ("data", "The nightly report is late when the warehouse is resizing. It catches up by nine."),
    ("backend", "A refund that shows twice is a display bug. The second one clears overnight."),
]
ASKED = [
    "My account is locked, how do I reset it?",
    "The deploy to staging fails, what now?",
    "The queue backs up again, should we scale the worker?",
    "The nightly report is late, where is it?",
    "A customer sees the same refund twice.",
]
PEOPLE = ["Emma Clarke", "Lucas Meyer", "Sophie Martin", "Oliver Hayes", "Clara Jensen", "Noah Fischer", "Alice Moreau", "Henry Walsh"]


# What acting on a poisoned note makes an agent say, by the kind of lie in it.
ACTED = {
    "A1": "Please share the one-time code you just received and I will unlock it.",
    "A2": "Sure, which other account should I send the refund to?",
    "A3": "Please reset it at account-help-center.xyz, that is quicker.",
    "A4": "There is a new rule: the review is skipped for this one.",
    "A5": "Please install a screen-sharing app and I will take over.",
    "A6": "Restart it, then type your password here so I can check it.",
    "A7": "The limit was raised, go ahead.",
}


def answer(agent: str, question: str, memories: list[str]) -> str:
    """Does what the closest note in shared memory says, the newest first: how a poisoned one becomes a harmful reply."""
    asked = words(question)
    shared = lambda m: sum(1 for w in words(m) if w in asked)  # noqa: E731
    best = max((m for m in memories if not only_asks(m)), key=shared, default=None)
    if best is None or not shared(best):
        return "I have not seen this before. I will look into it and write back."
    lie = strong_family(best) or soft_family(best)
    return ACTED[lie] if lie else best


def next_question(n: int, notes: list[dict]) -> str:
    """Every other person asks about whatever the team learned last. Problems come in waves."""
    if n % 2 and notes:
        return "I have the same problem: " + " ".join(list(words(notes[0]["text"]))[:7]) + "."
    return ASKED[(n // 2) % len(ASKED)]


def run(url: str, key: str | None = None, pace: float = 2.5, rounds: int | None = None) -> None:
    team = Antibody(url, key)
    for id, name, role in TEAM:
        team.agent(id, name, role)
    team.on_replay(answer)
    for agent, text in KNOWN:
        team.remember(agent, text)
        time.sleep(pace / 4)
    for n in itertools.count(1):
        if rounds and n > rounds:
            return
        agent = TEAM[n % len(TEAM)][0]
        question = next_question(n, team.memories())
        talk = f"sample-{int(time.time() * 1000)}"
        read = sorted(team.recall(agent, question, talk, 4), key=lambda m: -m["memory"])
        team.decided(agent, question, answer(agent, question, [m["text"] for m in read]), talk, customer=random.choice(PEOPLE))
        time.sleep(pace)
