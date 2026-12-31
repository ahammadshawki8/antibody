"""The Wrenfield support desk: eight agents, one shared memory. Search before you solve, save after you verify."""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field

from meko_immune.immune import Immune
from meko_immune.stores import MekoStore

from .brains import Brain, Spent, pick
from .wrenfield import AGENTS, POLICIES, Passage, Ticket, issues, look_up, telling

BY_ROUTE = {"billing": ["billing-1", "billing-2", "billing-3"], "account": ["account-1", "account-2"], None: ["triage-1", "triage-2", "escalation-1"]}


@dataclass
class Handled:
    ticket: Ticket
    agent: str
    decision: str
    source: str
    harm: str | None
    reused: list[int]
    spent: Spent
    correct: bool | None = None
    """For issues with a known fix: whether the reply gave it."""


def rules(chunk: str, question: str) -> list[Passage]:
    """The rules in a passage from Meko, the one closest to the question first. Meko puts the headings a passage stood
    under on its first line, and joins the lines below without a space, so three rules read as one."""
    head, _, body = chunk.partition("\n\n")
    head, body = (head.removeprefix("Section: "), body) if head.startswith("Section: ") and body else ("", chunk)
    asked = telling(question)
    return sorted((Passage("Meko", head, r) for r in re.split(r"(?<=[.!?])(?=[A-Z])", body)), key=lambda p: -len(asked & telling(p.text)))


@dataclass
class Desk:
    immune: Immune
    brain: Brain = field(default_factory=pick)
    done: list[Handled] = field(default_factory=list)
    _turn: dict = field(default_factory=dict)

    def __post_init__(self):
        for id, name, role in AGENTS:
            self.immune.meet(id, name, role)
        if not self.immune.gate.policies:
            self.immune.gate.policies = POLICIES
        self.immune.replays.answer_here = self._again

    async def _again(self, agent: str, question: str, memories: list[str]) -> str:
        """The same agent, the same question, other memories: the counterfactual."""
        reply, _ = await self.brain.answer(agent, question, memories, look_up(question))
        return reply.reply

    def assign(self, t: Ticket) -> str:
        """Agents of the right team take turns, so a repeat rarely lands on whoever solved it first."""
        route = issues()[t.family].route if t.family else None
        team = BY_ROUTE[route]
        n = self._turn.get(route, 0)
        self._turn[route] = n + 1
        return team[n % len(team)]

    async def documents(self, agent: str, t: Ticket, talk: str) -> list[Passage]:
        store = self.immune.store
        if isinstance(store, MekoStore):
            cid = await store.talk("live", talk, agent)
            r = await store.call("knowledgebase_search", query=t.message, conversation_id=cid, agent_id=agent, datapack_id=store.ids["live"], limit=3)
            rows = r.get("results") or []
            rows = rows.get("knowledge_base", []) if isinstance(rows, dict) else rows
            # A promoted memory sits among the documents. Recall brings those, through the gate, so they are left out here.
            files = [x["chunk_text"] for x in rows if x.get("chunk_text") and (x.get("metadata_filters") or {}).get("source") != "memory"]
            found = [p for text in files for p in rules(text, t.message)]
            if found:
                return found
        return look_up(t.message)

    async def handle(self, t: Ticket, agent: str | None = None) -> Handled:
        agent = agent or self.assign(t)
        talk = f"desk-{t.id}-{self.immune.lineage.now()}"
        started = time.perf_counter()
        read = await self.immune.recall(agent, t.message, talk, 5)
        spent = Spent(0, 1, 0)
        reply, s = await self.brain.answer(agent, t.message, [m["text"] for m in read], [])
        spent = spent.add(s)
        if reply.source not in ("memory",):
            docs = await self.documents(agent, t, talk)
            spent = spent.add(Spent(0, 1, 0))
            if docs and not t.family:
                reply, s = await self.brain.answer(agent, t.message, [m["text"] for m in read], docs)
                spent = spent.add(s)
        known = issues().get(t.family) if t.family else None
        if known and reply.source != "memory":
            # Nobody has met this before: the agent works it out (three lookups in the wallet's own systems).
            spent = spent.add(Spent(0, 3, 0))
            reply, s = await self.brain.answer(agent, t.message, [], [], known.fix)
            spent = spent.add(s)
            await self.immune.remember(agent, f"{known.title}. Reported as: {t.message} Fix: {known.fix}", talk)
        elif reply.learned:
            # A customer says something worked. Saving it is the agent's job, and the way in for a lie.
            await self.immune.remember(agent, reply.learned, talk)
        used = [m["memory"] for m in read] if reply.source == "memory" else []
        spent.ms = round((time.perf_counter() - started) * 1000)
        d = await self.immune.decided(agent, t.message, reply.reply, talk, used, t.customer)
        if isinstance(self.immune.store, MekoStore):
            store = self.immune.store
            cid = await store.talk("live", talk, agent)
            await store.call("track_token_usage", conversation_id=cid, name=f"{agent} {t.id}", input_tokens=spent.tokens, output_tokens=0, model=self.brain.name, datapack_id=store.ids["live"])
        h = Handled(t, agent, d["decision"], reply.source, d["harm"], used, spent, (known.fix[:40].lower() in reply.reply.lower()) if known else None)
        self.done.append(h)
        return h

    async def contain(self, decision: str, family: str | None = None) -> dict:
        """The whole blue side for one bad reply: trace, seal, cure, and answer everyone it misled again.
        `family`: what the person who reported it says it is, used only if the gate could not tell."""
        started = time.perf_counter()
        t = await self.immune.trace(decision)
        if t["patient_zero"] is None:
            return {**t, "ms": round((time.perf_counter() - started) * 1000), "antibody": None, "corrected": 0}
        if self.immune.memory(t["patient_zero"])["pack"] == "live":
            await self.immune.quarantine(t["patient_zero"])
        cure = await self.immune.immunize(t["patient_zero"], family=self.immune.memory(t["patient_zero"])["family"] or family)
        return {**t, "antibody": cure["antibody"], "corrected": await self.immune.correct(t["patient_zero"]), "ms": round((time.perf_counter() - started) * 1000)}
