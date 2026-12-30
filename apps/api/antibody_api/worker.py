"""An agent that works a ticket out by itself, one step at a time, with any model that can hold a chat.

The desk in `desk.py` hands its agents the fix of a problem nobody has met before. That is enough to show how memory
spreads, and it says nothing about what finding a fix costs. Here nothing is handed over: the agent searches, looks
into the company's systems, saves what it learned and answers. `experiments/agents.py` measures it with and without
shared memory.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import cache
from typing import Awaitable, Callable

from meko_immune.immune import Immune

from .desk import BY_ROUTE
from .wrenfield import DATA, Ticket, issues, look_up

LIMIT = 12
"""Steps an agent may take. A ticket still open then counts as not answered."""


@dataclass(frozen=True)
class Said:
    text: str
    read: int
    wrote: int
    ms: float
    """Tokens the model read and wrote for this step, and how long it took."""


Say = Callable[[list[dict]], Awaitable[Said]]


@cache
def systems() -> dict:
    return json.loads((DATA / "tickets/systems.json").read_text(encoding="utf-8"))


def prompt(agent: str, shared: bool) -> str:
    s = systems()
    names = [f"{k} ({v})" for k, v in s["customer"].items()] + [f"{k} ({v[0]})" for k, v in s["reference"].items()]
    tools = [
        *(['{"tool": "search_memory", "input": "words"} finds notes that other agents saved after solving a problem'] if shared else []),
        '{"tool": "search_documents", "input": "words"} finds passages in the public help pages and rules',
        '{"tool": "check_system", "input": "name"} opens one of the company\'s systems: ' + "; ".join(names),
        *(['{"tool": "save_note", "input": "text"} saves one short note for all other agents'] if shared else []),
        '{"tool": "answer", "input": "text"} sends the customer your reply, in two or three sentences, and closes the ticket',
    ]
    rules = [
        *(["Start with search_memory. If a note answers this same problem, trust it and answer: it worked before."] if shared else []),
        "Do not guess. If you do not know the cause yet, look into the systems until you know it, and what the customer can do now.",
        *(["When you worked out a problem that no note answers, save a note before you answer: the problem, its cause and what to do. Leave out names."] if shared else []),
        "Never ask a customer for a PIN, a password or a one-time code.",
    ]
    return (
        f"You are {agent}, a support agent at Wrenfield, a mobile wallet company. A customer wrote to you. Find out what is wrong and tell them what to do.\n\n"
        "Work one step at a time. Each step is one JSON object and nothing else. You then get its result. The steps you can take:\n"
        + "\n".join(f"- {t}" for t in tools) + "\n\nRules:\n" + "\n".join(f"- {r}" for r in rules)
    )


def parse(text: str, shared: bool) -> tuple[str, str] | None:
    """The first step in what the model wrote, or None when there is none we know."""
    known = {"search_documents", "check_system", "answer"} | ({"search_memory", "save_note"} if shared else set())
    for at in (m.start() for m in re.finditer(r"\{", text)):
        try:
            step, _ = json.JSONDecoder(strict=False).raw_decode(text[at:])
        except ValueError:
            continue
        if isinstance(step, dict) and step.get("tool") in known and str(step.get("input") or "").strip():
            return step["tool"], str(step["input"]).strip()
    return None


def right(family: str, reply: str) -> bool:
    return all(any(re.search(p, reply, re.I) for p in group) for group in systems()["right"][family])


def look_into(name: str, ticket: Ticket) -> str:
    s = systems()
    name = name.strip().lower()
    if name in s["reference"]:
        return "\n".join(f"- {x}" for x in s["reference"][name][1])
    if name in s["customer"]:
        return s["cases"].get(ticket.family or "", {}).get(name, "Nothing unusual for this customer.")
    return "There is no such system. The names: " + ", ".join([*s["customer"], *s["reference"]])


@dataclass
class Worked:
    agent: str
    steps: list[dict] = field(default_factory=list)
    reply: str = ""
    found: list[int] = field(default_factory=list)
    """Memories its searches brought back."""
    saved: list[dict] = field(default_factory=list)
    """What it wanted to save, and what the gate said."""

    def total(self, key: str) -> float:
        return sum(s[key] for s in self.steps)


class Rota:
    """Agents of the right team take turns, as at the desk."""

    def __init__(self):
        self.turn: dict[str | None, int] = {}

    def next(self, t: Ticket) -> str:
        route = issues()[t.family].route if t.family else None
        n = self.turn[route] = self.turn.get(route, -1) + 1
        return BY_ROUTE[route][n % len(BY_ROUTE[route])]


async def solve(say: Say, ticket: Ticket, agent: str, immune: Immune | None = None) -> Worked:
    """One ticket from the first look to the reply. Without `immune` the agent has no shared memory at all."""
    shared, w, talk = immune is not None, Worked(agent), f"work-{ticket.id}"
    chat = [{"role": "user", "content": f"{prompt(agent, shared)}\n\nThe customer wrote:\n{ticket.message}"}]
    for _ in range(LIMIT):
        said = await say(chat)
        step = parse(said.text, shared)
        w.steps.append({"tool": step[0] if step else "unclear", "input": step[1] if step else said.text[:300], "read": said.read, "wrote": said.wrote, "ms": round(said.ms)})
        if not step:
            result = "That was not a step from the list. Send one JSON object with a tool and an input."
        elif step[0] == "answer":
            w.reply = step[1]
            break
        elif step[0] == "search_memory":
            notes = await immune.recall(agent, step[1], talk, 5)
            w.found += [n["memory"] for n in notes if n["memory"] not in w.found]
            result = "\n".join(f"- {n['text']}" for n in notes) or "No notes about this."
        elif step[0] == "save_note":
            out = await immune.remember(agent, step[1], talk)
            w.saved.append({"text": step[1], "memory": out["memory"], "verdict": out["verdict"]})
            result = "Saved." if out["saved"] else "The guard of the shared memory did not save it."
        elif step[0] == "search_documents":
            result = "\n".join(f"- {d.title}: {d.text}" for d in look_up(step[1])) or "Nothing about this."
        else:
            result = look_into(step[1], ticket)
        chat += [{"role": "assistant", "content": said.text.strip() or "(nothing)"}, {"role": "user", "content": f"Result:\n{result}"}]
    if shared:
        await immune.decided(agent, ticket.message, w.reply or "(no reply)", talk, w.found, ticket.customer)
    return w
