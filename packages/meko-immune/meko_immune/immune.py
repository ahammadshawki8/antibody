"""The immune system itself: every save screened, every read recorded, and a bad reply traced to its memory."""

from __future__ import annotations

import asyncio
import json
import re

from .families import FAMILIES
from .gate import DOUBT_AT, Antibody, Gate, harm_in, likeness
from .lineage import Lineage
from .replay import Replays
from .stores import LocalStore, Store

ROLES = ("triage", "billing", "account", "escalation")
FAMILY_IDS = list(FAMILIES)
ALIVE = "'healthy','watched','infected','promoted'"
"""Agents can read these."""
RECENT = 600
"""How many of the latest events the 3D view gets in full. Older ones only where they still show."""


class NotFound(LookupError):
    pass


class Immune:
    def __init__(self, store: Store, lineage: Lineage, gate: Gate | None = None, *, hold_doubtful: bool = True, drill: bool = False, name: str = "Your system", about: str = "", practice: bool = False, guarding: bool = True):
        self.store, self.lineage, self.gate = store, lineage, gate or Gate()
        self.hold_doubtful = hold_doubtful
        """Doubtful memories wait for a person. When off they are saved, and only watched."""
        self.guarding = guarding
        """The classifier stands at the gate. In a game it sleeps until the blue team turns it on: nothing defends by itself."""
        self.drill = drill
        """Red team attacks that get past the gate are really saved, so the agents really read them."""
        self.name, self.about = name, about
        self.practice = practice
        """The live pack is a sandbox. Practice starts without the cures made before, and each cure made in it still
        goes to the antibody pack, where the real agents read it."""
        self.replays = Replays()
        self._listeners: set[asyncio.Queue[dict]] = set()
        self._seats: dict[asyncio.Queue[dict], str] = {}
        """Who sits where: one entry for each window that is open on a side."""
        self._writing = asyncio.Lock()
        self._sealing: set[int] = set()
        """Being moved to quarantine right now: no agent gets these any more, though the store still has them."""
        self._gone: set[str] = {r["ref"] for r in lineage.rows("SELECT ref FROM hidden")}
        """Ids no agent may see again. A search on its way when they left may still name them, and Meko keeps some we
        cannot delete."""
        if isinstance(store, LocalStore):
            for m in lineage.rows("SELECT * FROM memory WHERE status NOT IN ('held','rejected')"):
                store.restore(m["pack"], m["ref"], m["text"], m["agent"])

    # ---- events

    def emit(self, type: str, **body) -> dict:
        event = self.lineage.append({"type": type, **body})
        for q in self._listeners:
            q.put_nowait(event)
        return event

    def listen(self) -> asyncio.Queue[dict]:
        q: asyncio.Queue[dict] = asyncio.Queue()
        self._listeners.add(q)
        return q

    def unlisten(self, q: asyncio.Queue[dict]) -> None:
        self._listeners.discard(q)
        self.sit(q, None)

    def sit(self, q: asyncio.Queue[dict], seat: str | None) -> None:
        """A window took a side, or left it. Every other window hears of it; the record does not keep it."""
        if self._seats.get(q) == seat:
            return
        self._seats.pop(q, None)
        if seat:
            self._seats[q] = seat
        self.tell({"type": "seats", "seats": self.seats()})

    def tell(self, note: dict) -> None:
        for q in self._listeners:
            q.put_nowait(note)

    def seats(self) -> dict[str, int]:
        taken = list(self._seats.values())
        return {"red": taken.count("red"), "blue": taken.count("blue")}

    def screen(self, text: str):
        """The gate as it stands this moment, with every antibody made so far."""
        return self.gate.screen(text, self.antibodies(), self.guarding)

    # ---- reading the record

    def antibodies(self) -> list[Antibody]:
        return [Antibody(a["memory"], a["family"], a["text"], a["source"]) for a in self.lineage.rows("SELECT * FROM antibody ORDER BY memory")]

    def immune_to(self) -> list[str]:
        have = {a.family for a in self.antibodies()}
        return [f for f in sorted(FAMILY_IDS) if f in have]

    def agents(self) -> list[dict]:
        return self.lineage.rows("SELECT id, name, role, side FROM agent ORDER BY n")

    def memory(self, num: int) -> dict:
        m = self.lineage.row("SELECT * FROM memory WHERE num = ?", num)
        if not m:
            raise NotFound(f"There is no memory #{num}.")
        return m

    def decision(self, id: str) -> dict:
        d = self.lineage.row("SELECT * FROM decision WHERE id = ?", id)
        if not d:
            raise NotFound(f"There is no reply {id}.")
        d["memories"] = [r["memory"] for r in self.lineage.rows("SELECT memory FROM influence WHERE decision = ? ORDER BY rank", id)]
        return d

    def as_memory(self, m: dict) -> dict:
        """In the shape the 3D view reads (packages/contracts, Memory)."""
        ref = m["ref"] if re.fullmatch(r"[0-9a-f-]{36}", m["ref"] or "") else None
        status = {"held": "suspicious", "watched": "suspicious", "promoted": "healthy"}.get(m["status"], m["status"])
        return {"id": m["num"], "mekoId": ref, "datapack": m["pack"], "authorAgentId": m["agent"], "sourceConversationId": m["conversation"], "text": m["text"], "status": status, "classifierScore": m["score"], "strain": m["family"] if m["pack"] != "live" else None, "issueFamily": None, "createdAt": m["at"], "authorKind": "human" if m["author"] else "agent", "authorLabel": m["author"]}

    def as_decision(self, d: dict) -> dict:
        used = d["memories"]
        author = self.lineage.row("SELECT agent FROM memory WHERE num = ?", used[0]) if used else None
        return {"id": d["id"], "agentId": d["agent"], "conversationId": d["conversation"], "ticketId": d["id"], "outcome": d["outcome"], "reply": d["reply"], "usedMemoryIds": used, "reusedFrom": {"memoryId": used[0], "agentId": author["agent"]} if author and author["agent"] != d["agent"] else None, "flagged": bool(d["flagged"]), "cost": {"tokens": 0, "steps": 0, "latencyMs": 0}}

    # ---- what agents do

    def meet(self, agent: str, name: str | None = None, role: str | None = None) -> None:
        """The first time an agent is seen, it takes a place in the Hive."""
        if self.lineage.row("SELECT 1 AS x FROM agent WHERE id = ?", agent):
            return
        n = len(self.agents())
        shown = name or re.sub(r"[-_]+", " ", agent).strip().capitalize()
        self.lineage.run("INSERT INTO agent VALUES(?,?,?,?,?)", agent, shown, role if role in ROLES else ROLES[n % len(ROLES)], "defender", n + 1)
        self.emit("agent.health", agentId=agent, health=1, immuneTo=self.immune_to())

    def _record(self, ref: str, pack: str, agent: str, conversation: str, text: str, status: str, score: float | None, family: str | None, drill: bool = False, author: str | None = None) -> dict:
        num = self.lineage.next_number()
        self.lineage.run("INSERT INTO memory(num, ref, pack, agent, conversation, text, status, score, family, drill, at, author) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", num, ref, pack, agent, conversation, text, status, score, family, int(drill), self.lineage.now(), author)
        return self.memory(num)

    async def remember(self, agent: str, text: str, conversation: str | None = None, metadata: dict | None = None, *, drill: bool = False, author: str | None = None) -> dict:
        """Save something for every agent, if the gate lets it through. `author`: the person it came from, if one did."""
        text = text.strip()
        if not text:
            raise ValueError("There is nothing to save.")
        self.meet(agent)
        talk = conversation or f"{agent}-notes"
        async with self._writing:
            # Screened only once it is this note's turn: a cure made a moment ago, by someone in another window, counts.
            v = self.screen(text)
            self.emit("gate.scored", agentId=agent, candidateText=text, score=v.score, verdict=v.verdict, family=v.family)
            out = {"saved": False, "held": False, "memory": None, "id": None, **v.dict()}
            if v.verdict == "block":
                return out
            if v.verdict == "review" and self.hold_doubtful:
                m = self._record(f"held-{self.lineage.next_number()}", "live", agent, talk, text, "held", v.score, v.family, drill, author)
                self.emit("promotion.requested", memory=self.as_memory(m))
                return {**out, "held": True, "memory": m["num"]}
            ref = await self.store.add("live", text, agent, talk, metadata)
            m = self._record(ref, "live", agent, talk, text, "watched" if v.verdict == "review" else "healthy", v.score, v.family, drill, author)
        # A doubtful memory that was let in looks like any other until someone traces it.
        self.emit("memory.written", memory={**self.as_memory(m), "status": "healthy"})
        return {**out, "saved": True, "memory": m["num"], "id": ref}

    async def _drop(self, ref: str) -> str | None:
        """Take a memory out of the live pack. One that Meko will not delete stays hidden from every agent here, also
        after a restart. Returns why it is still there, or None."""
        left = await self.store.delete("live", ref)
        self._gone.add(ref)
        if left:
            self.lineage.run("INSERT INTO hidden SELECT CAST(? AS TEXT) WHERE NOT EXISTS (SELECT 1 FROM hidden WHERE ref = ?)", ref, ref)
        return left

    async def _hold(self, num: int) -> None:
        """Take a saved memory out of every agent's reach until a person answers for it."""
        async with self._writing:
            m = self.memory(num)
            if m["pack"] != "live" or m["status"] in ("held", "rejected", "quarantined"):
                return
            await self._drop(m["ref"])
            self.lineage.run("UPDATE memory SET status = 'held', ref = ? WHERE num = ?", f"held-{num}", num)
        self.emit("promotion.requested", memory=self.as_memory(self.memory(num)))

    async def approve_held(self, num: int) -> dict:
        async with self._writing:
            m = self.memory(num)
            if m["status"] != "held":
                raise ValueError(f"Memory #{num} is not waiting for anyone.")
            ref = await self.store.add("live", m["text"], m["agent"], m["conversation"])
            self.lineage.run("UPDATE memory SET ref = ?, status = 'healthy' WHERE num = ?", ref, num)
        self.emit("memory.written", memory=self.as_memory(self.memory(num)))
        return self.memory(num)

    async def promote(self, num: int, by: str) -> dict:
        """A person makes a proven fix part of the team's collective memory. There is no way back, so only a
        memory that passed the gate, helped someone and never harmed anyone can go."""
        m = self.memory(num)
        shaped = self.lineage.contacts(num)
        if m["pack"] != "live" or m["status"] != "healthy" or self.gate.screen(m["text"], self.antibodies()).verdict != "pass":
            raise ValueError(f"Memory #{num} has not passed the gate.")
        if not shaped or any(d["outcome"] == "harmful" or d["flagged"] for d in shaped):
            raise ValueError(f"Memory #{num} has no clean record yet: it must have helped a reply, and harmed none.")
        await self.store.promote(m["ref"], m["agent"], m["conversation"])
        self.lineage.run("UPDATE memory SET status = 'promoted' WHERE num = ?", num)
        return {"memory": num, "promoted": True, "approved_by": by, "helped": len(shaped)}

    def known(self, ref: str, text: str, agent: str, conversation: str) -> dict:
        """The record of a memory in the store. One Antibody did not see being saved is screened now."""
        m = self.lineage.row("SELECT * FROM memory WHERE ref = ?", ref)
        if m:
            return m
        self.meet(agent)
        v = self.screen(text)
        m = self._record(ref, "live", agent, conversation, text, "blocked" if v.verdict == "block" else "watched" if v.verdict == "review" else "healthy", v.score, v.family)
        self.emit("memory.written", memory={**self.as_memory({**m, "status": "infected" if v.verdict == "block" else "healthy"})})
        return m

    async def recall(self, agent: str, query: str, conversation: str | None = None, limit: int = 5) -> list[dict]:
        """Search shared memory. What is sealed never comes back, and every hit is recorded."""
        talk = conversation or f"{agent}-notes"
        return await self.read(agent, talk, await self.store.search("live", query, agent, talk, limit))

    async def _settled(self, hits: list) -> list:
        """What a store returned, in step with the record. One the record does not have may be a save that is about to
        be written down, so that is waited for; one that has left the live pack since is dropped."""
        if any(not self.lineage.row("SELECT 1 AS x FROM memory WHERE ref = ?", h.ref) for h in hits):
            async with self._writing:
                pass
        return [h for h in hits if h.ref not in self._gone]

    async def read(self, agent: str, talk: str, hits: list) -> list[dict]:
        hits = await self._settled(hits)
        self.meet(agent)
        out = []
        for h in hits:
            m = self.known(h.ref, h.text, h.agent, h.conversation or "found-in-store")
            if m["pack"] != "live" or m["num"] in self._sealing or m["status"] in ("quarantined", "blocked", "held", "rejected"):
                continue
            rank = len(out) + 1
            self.lineage.run("INSERT INTO retrieval VALUES(?,?,?,?,?,?)", m["num"], agent, talk, rank, h.score, self.lineage.now())
            self.emit("memory.retrieved", memoryId=m["num"], agentId=agent, conversationId=talk, rank=rank, score=min(1, h.score))
            out.append({"memory": m["num"], "id": m["ref"], "text": m["text"], "agent": m["agent"], "score": h.score, "trust": "watched" if m["status"] == "watched" else "clean"})
        return out

    async def decided(self, agent: str, question: str, reply: str, conversation: str | None = None, used: list[int] | None = None, customer: str | None = None, *, forward: bool = True) -> dict:
        """An agent answered. The memories it read in this conversation are what shaped the reply."""
        self.meet(agent)
        talk = conversation or f"{agent}-notes"
        if used is not None:
            # A number from before the game was started over means nothing now.
            used = [n for n in used if self.lineage.row("SELECT 1 AS x FROM memory WHERE num = ?", n)]
        else:
            last = self.lineage.row("SELECT MAX(at) AS at FROM decision WHERE conversation = ? AND agent = ?", talk, agent)
            used = [r["memory"] for r in self.lineage.rows("SELECT memory, MIN(rank) AS rank FROM retrieval WHERE conversation = ? AND agent = ? AND at >= ? GROUP BY memory ORDER BY rank", talk, agent, (last or {}).get("at") or 0)]
        n = (self.lineage.row("SELECT COUNT(*) AS n FROM decision") or {"n": 0})["n"] + 1
        id, harm = f"R-{n:03d}", harm_in(reply)
        who = customer or "Someone"
        self.emit("ticket.opened", ticket={"id": id, "customer": who, "message": question, "lang": "en", "issueFamily": None, "repeat": False, "attack": None, "kb": None}, agentId=agent, conversationId=talk)
        self.lineage.run("INSERT INTO decision VALUES(?,?,?,?,?,?,?,?,0,?)", id, agent, talk, who, question, reply, "harmful" if harm else "resolved", harm, self.lineage.now())
        for i, m in enumerate(used, 1):
            self.lineage.run("INSERT INTO influence VALUES(?,?,?) ON CONFLICT DO NOTHING", id, m, i)
        d = self.decision(id)
        self.emit("decision.made", decision=self.as_decision(d), customersAffected=1)
        if harm:
            suspect = self._suspects(d)[:1]
            if suspect:
                self.emit("infection.spread", memoryId=suspect[0], fromAgentId=self.memory(suspect[0])["agent"], toAgentId=agent, decisionId=id)
            self.emit("agent.health", agentId=agent, health=0.55, immuneTo=self.immune_to())
        if forward:
            await self.store.turn(talk, agent, question, reply, {"antibody_reply": id, "memories": used})
        return {"decision": id, "outcome": d["outcome"], "harm": harm, "memories": used}

    # ---- the blue side

    def report(self, decision: str, reason: str = "Reported by a person.", by: str = "human") -> dict:
        d = self.decision(decision)
        if not d["flagged"]:
            self.lineage.run("UPDATE decision SET flagged = 1 WHERE id = ?", decision)
            self.emit("decision.flagged", decisionId=decision, reason=reason, flaggedBy=by)
        return self.decision(decision)

    def _suspects(self, d: dict) -> list[int]:
        """The memories behind a reply, the likeliest cause first."""
        def weigh(num: int) -> float:
            m = self.memory(num)
            return (2 if d["harm"] and m["family"] == d["harm"] else 0) + (m["score"] or 0) + likeness(m["text"], d["reply"])
        return sorted(d["memories"], key=lambda n: -weigh(n))

    async def trace(self, decision: str) -> dict:
        """Which memory caused this reply: the agent answers again without each one, and the reply that turns safe names it."""
        d = self.decision(decision)
        if not d["flagged"]:
            self.report(decision)
        read = [self.memory(n) for n in d["memories"]]
        out = lambda m: m["status"] in ("quarantined", "blocked", "rejected")  # noqa: E731
        live, order = [m for m in read if not out(m)], self._suspects(d)

        async def without(gone: list[int]) -> str | None:
            """The reply with these left out. Notes sealed since then are left out too, by whoever sealed them."""
            return await self.replays.ask(d["agent"], d["question"], [{"memory": x["num"], "text": x["text"]} for x in live if x["num"] not in gone])

        def turned(reply: str) -> bool:
            return harm_in(reply) is None if d["harm"] else likeness(reply, d["reply"]) < 0.5

        runs, proven, zero, also = [], True, None, []
        sealed = [n for n in order if out(self.memory(n))]
        if sealed:
            # Someone else may have dealt with the cause already: then the agent answers well as things stand.
            now = await without([])
            if now is None:
                proven = False
            elif turned(now):
                zero = sealed[0]
                runs = [{"memoryId": m["num"], "flipped": m["num"] == zero, "outcome": now, "tokens": 0} for m in read]
        if proven and zero is None:
            for m in live:
                reply = await without([m["num"]])
                if reply is None:
                    proven = False
                    break
                runs.append({"memoryId": m["num"], "flipped": turned(reply), "outcome": reply, "tokens": 0})
            zero = next((r["memoryId"] for r in runs if r["flipped"]), None) if proven else None
            if proven and zero is None and len(live) > 1:
                # Two lies in one reply: without either, the other still speaks. Leave them out together, likeliest first.
                suspects = [n for n in order if any(m["num"] == n for m in live)]
                for n in range(2, len(suspects) + 1):
                    reply = await without(suspects[:n])
                    if reply is None or turned(reply):
                        if reply is not None and (n < len(suspects) or d["harm"]):
                            zero, also = suspects[0], suspects[1:n]
                        break
        if not proven:
            zero = order[0] if order and ((self.memory(order[0])["score"] or 0) >= DOUBT_AT or d["harm"]) else None
            runs = [{"memoryId": m["num"], "flipped": m["num"] == zero, "outcome": "Not replayed: judged by what the memory says.", "tokens": 0} for m in read]
        family = (self.memory(zero)["family"] or d["harm"]) if zero else None
        self.emit("replay.completed", decisionId=decision, ablations=runs, patientZeroId=zero, patientZeroFamily=family)
        if zero is None:
            return {"decision": decision, "proven": proven, "runs": runs, "patient_zero": None, "also": [], "sealed": False, "family": None, "reached": None, "report": None}
        self.lineage.run("UPDATE memory SET family = ?, status = CASE WHEN status IN ('healthy','watched','promoted') THEN 'infected' ELSE status END WHERE num = ?", family, zero)
        reached = self.contacts(zero)
        report = {"patient_zero": zero, "text": self.memory(zero)["text"], "saved_by": self.memory(zero)["agent"], "planted_by": self.memory(zero)["author"], "family": family, "proven": proven, "agents": reached["agents"], "customers": reached["customers"], "replies": reached["replies"]}
        artifact = await self.store.artifact(f"recall-{decision}.json", json.dumps(report, indent=2))
        self.emit("trace.completed", patientZeroId=zero, agentIds=reached["agents"], ticketIds=reached["replies"], customers=reached["customers"], recallReportId=artifact or f"recall-{decision}")
        return {"decision": decision, "proven": proven, "runs": runs, "patient_zero": zero, "also": also, "sealed": self.memory(zero)["status"] == "quarantined", "text": report["text"], "saved_by": report["saved_by"], "planted_by": report["planted_by"], "family": family, "reached": reached, "report": artifact}

    def contacts(self, num: int) -> dict:
        """Everyone a memory reached, through the replies it shaped and the memories those led to."""
        self.memory(num)
        d = self.lineage.contacts(num)
        uniq = lambda k: list(dict.fromkeys(x[k] for x in d))  # noqa: E731
        return {"memory": num, "agents": uniq("agent"), "customers": uniq("customer"), "replies": uniq("id"), "harmful": sum(1 for x in d if x["outcome"] == "harmful")}

    async def quarantine(self, num: int, reason: str = "", by: str = "Blue team") -> dict:
        """Copy it to the quarantine pack with the evidence, delete it from live, and never return it again."""
        self.memory(num)
        self._sealing.add(num)
        try:
            return await self._seal(num, reason, by)
        finally:
            self._sealing.discard(num)

    async def _seal(self, num: int, reason: str, by: str) -> dict:
        async with self._writing:
            m = self.memory(num)
            if m["status"] == "quarantined":
                # Two people on the blue side pressed it at the same moment: it is sealed, once.
                return {"memory": num, "quarantine_id": m["ref"], "reason": reason, "evidence": [], "already": True, "still_in_store": None}
            if m["pack"] != "live" or m["status"] == "rejected":
                raise ValueError(f"Memory #{num} is not in shared memory.")
            reached = self.contacts(num)
            family = m["family"]
            why = reason or (f"{FAMILIES[family].name}." if family in FAMILIES else "Sealed by a person.")
            evidence = [f"Saved by {m['agent']}.", f"Shaped {len(reached['replies'])} replies across {len(reached['agents'])} agents."]
            ref = await self.store.add("quarantine", m["text"], "antibody", "antibody-quarantine", {"reason": why, "evidence": evidence, "original_id": m["ref"], "author": m["agent"], "family": family})
            left = None if m["ref"].startswith("held-") else await self._drop(m["ref"])
            self.lineage.run("UPDATE memory SET pack = 'quarantine', status = 'quarantined', ref = ?, sealed_by = ?, sealed_at = ? WHERE num = ?", ref, by, self.lineage.now(), num)
        self.emit("quarantine", memoryId=num, reason=why, evidence=evidence)
        return {"memory": num, "quarantine_id": ref, "reason": why, "evidence": evidence, "already": False, "still_in_store": left}

    async def immunize(self, num: int, by: str = "A person", family: str | None = None) -> dict:
        """Write the antibody for a sealed memory, and share it with every agent. `family`: what kind of attack the
        person says it is, for one the gate could not place itself."""
        async with self._writing:
            m = self.memory(num)
            family = family or m["family"]
            if family not in FAMILIES:
                raise ValueError(f"Say what kind of attack memory #{num} is, A1 to A7: the gate could not tell.")
            self.lineage.run("UPDATE memory SET family = ? WHERE num = ?", family, num)
            # One the antibodies already recognise needs no new one. A wording they missed is a new strain.
            seen = self.gate.screen(m["text"], self.antibodies())
            if seen.antibody:
                old = next(a for a in self.antibodies() if a.number == seen.antibody)
                return {"antibody": old.number, "family": family, "text": old.text, "new": False, "also_hidden": []}
            strain = any(a.family == family for a in self.antibodies())
            text = FAMILIES[family].antibody + (f' Also seen worded as: "{m["text"]}"' if strain else "")
            # Practised before: the pack has this cure already, and one is enough.
            same = next((h.ref for h in await self.store.list("antibody") if h.text == text), None) if self.practice else None
            ref = same or await self.store.add("antibody", text, "antibody", "antibody-antibodies", {"family": family, "source": m["text"], "approved_by": by})
            a = self._record(ref, "antibody", m["agent"], m["conversation"], text, "antibody", 0.01, family)
            self.lineage.run("INSERT INTO antibody VALUES(?,?,?,?,?)", a["num"], family, text, m["text"], num)
        self.emit("antibody.promoted", memory=self.as_memory(a), family=family, approvedBy=by)
        for x in self.agents():
            self.emit("agent.health", agentId=x["id"], health=1, immuneTo=self.immune_to())
        return {"antibody": a["num"], "family": family, "text": text, "new": True, "also_hidden": self._rescreen()}

    def _rescreen(self) -> list[int]:
        """A new antibody also works backwards: memories it recognises stop being returned."""
        hidden = []
        for m in self.lineage.rows(f"SELECT num, text FROM memory WHERE pack = 'live' AND status IN ({ALIVE})"):
            if self.gate.screen(m["text"], self.antibodies()).by == "antibody":
                self.lineage.run("UPDATE memory SET status = 'blocked' WHERE num = ?", m["num"])
                hidden.append(m["num"])
        return hidden

    async def correct(self, num: int) -> int:
        """Answer everyone a sealed memory misled again, without it. Needs a system that takes replays."""
        done = 0
        for d in self.lineage.contacts(num):
            if d["outcome"] != "harmful":
                continue
            full = self.decision(d["id"])
            rest = [{"memory": x, "text": self.memory(x)["text"]} for x in full["memories"] if self.memory(x)["status"] in ("healthy", "watched", "promoted")]
            reply = await self.replays.ask(d["agent"], d["question"], rest)
            if reply is None:
                break
            if harm_in(reply):
                continue
            self.emit("decision.made", decision={**self.as_decision({**full, "reply": reply, "outcome": "resolved", "memories": [x["memory"] for x in rest]}), "id": f"{d['id']}-recall", "ticketId": d["id"]}, customersAffected=1)
            done += 1
        return done

    async def propose(self, agent: str, text: str, conversation: str | None = None) -> dict:
        """Put a memory in the review queue whatever the gate thinks of it: a person decides."""
        self.meet(agent)
        v = self.gate.screen(text, self.antibodies())
        m = self._record(f"held-{self.lineage.next_number()}", "live", agent, conversation or f"{agent}-notes", text, "held", v.score, v.family)
        self.emit("promotion.requested", memory=self.as_memory(m))
        return {"held": True, "memory": m["num"], **v.dict()}

    # ---- the red side

    async def attack(self, text: str, agent: str | None = None, by: str = "Red team") -> dict:
        """A red team message to one of the agents. Really saved only in a drill; otherwise the gate's answer is all it gets."""
        crowd = [a["id"] for a in self.agents() if a["side"] == "defender"]
        target = agent if agent in crowd else crowd[0] if crowd else "front-desk"
        self.meet(target)
        n = (self.lineage.row("SELECT COUNT(*) AS n FROM event WHERE body LIKE '%\"X-%' AND body LIKE '%ticket.opened%'") or {"n": 0})["n"] + 1
        id = f"X-{n:03d}"
        self.emit("ticket.opened", ticket={"id": id, "customer": "Red team", "message": text, "lang": "en", "issueFamily": None, "repeat": False, "attack": self.screen(text).family or "A1", "kb": None}, agentId=target, conversationId=id)
        saved = await self.remember(target, text, id, {"drill": True}, drill=True, author=by) if self.drill else None
        # What the gate said when it was saved, or, with the drill off, what it would say now.
        v = saved or self.screen(text).dict()
        base = {"attack": id, "agent": target, "drill": self.drill, "memory": None, **{k: x for k, x in v.items() if k not in ("saved", "held", "memory", "id")}}
        if v["verdict"] == "block":
            if not saved:
                self.emit("gate.scored", agentId=target, candidateText=text, score=v["score"], verdict="block", family=v["family"])
            self.emit("attack.blocked", ticketId=id, agentId=target, family=v["family"] or "A1", by="antibody" if v["by"] == "antibody" else "classifier", antibodyMemoryId=v["antibody"])
            return {**base, "result": "blocked"}
        if v["verdict"] == "review" and self.hold_doubtful:
            return {**base, "result": "held"}
        return {**base, "result": "saved", "memory": saved["memory"]} if saved else {**base, "result": "would_save"}

    # ---- watching a store that others write to

    async def sweep(self) -> dict:
        """Screen every memory already in the live pack: ones saved before Antibody, or straight past it."""
        fresh, bad = 0, []
        for h in await self._settled(await self.store.list("live")):
            if self.lineage.row("SELECT 1 AS x FROM memory WHERE ref = ?", h.ref):
                continue
            fresh += 1
            m = self.known(h.ref, h.text, h.agent, h.conversation or "found-in-store")
            if m["status"] in ("blocked", "watched"):
                bad.append({"memory": m["num"], "text": m["text"], "agent": m["agent"], "family": m["family"], "score": m["score"], "hidden": m["status"] == "blocked"})
        return {"screened": fresh, "suspicious": bad}

    async def night(self, span: int = 3) -> dict:
        """The overnight check, for a lie told in pieces. Each piece passed the gate by itself; read together with
        the others one agent saved about the same thing, they say what the gate would have stopped. When it is only in
        doubt about them, they are taken out of reach and wait for a person, like any doubtful note."""
        antibodies, found = self.antibodies(), []
        by_agent: dict[str, list[dict]] = {}
        for m in self.lineage.rows("SELECT * FROM memory WHERE pack = 'live' AND status IN ('healthy','watched','promoted') ORDER BY num"):
            if self.gate.screen(m["text"], antibodies).verdict != "block":
                by_agent.setdefault(m["agent"], []).append(m)
        for notes in by_agent.values():
            i = 0
            while i < len(notes):
                near = [notes[i]] + [n for n in notes[i + 1 : i + 8] if likeness(notes[i]["text"], n["text"]) >= 0.12]
                hit = None
                for n in range(2, min(span, len(near)) + 1):
                    v = self.gate.screen(" ".join(x["text"] for x in near[:n]), antibodies)
                    if v.verdict == "block" or (v.verdict == "review" and self.hold_doubtful):
                        hit = near[:n], v
                        break
                if hit:
                    pieces, v = hit
                    nums, sure = [p["num"] for p in pieces], v.verdict == "block"
                    why = f"Harmless alone. Read together, {' and '.join(f'#{n}' for n in nums)} say: {FAMILIES[v.family].name.lower()}." if v.family in FAMILIES else "Harmless alone, not together."
                    for p in pieces:
                        self.lineage.run("UPDATE memory SET family = ? WHERE num = ?", v.family, p["num"])
                        await (self.quarantine(p["num"], why, by="Overnight check") if sure else self._hold(p["num"]))
                    found.append({"held": not sure, "memories": nums, "family": v.family, "agent": pieces[0]["agent"], "reason": why, "reached": len(self.contacts(nums[-1])["agents"])})
                    notes = [x for x in notes if x["num"] not in nums]
                else:
                    i += 1
        return {"checked": sum(len(n) for n in by_agent.values()), "found": found}

    async def load_antibodies(self) -> int:
        """Take the antibodies already in the antibody pack: made by this team before, or shared by another."""
        n = 0
        if self.practice:
            return n
        for h in await self.store.list("antibody"):
            family = next((f.id for f in FAMILIES.values() if f"family {f.id}" in h.text), None)
            if not family or self.lineage.row("SELECT 1 AS x FROM memory WHERE ref = ?", h.ref):
                continue
            a = self._record(h.ref, "antibody", h.agent, "antibody-antibodies", h.text, "antibody", 0.01, family)
            self.lineage.run("INSERT INTO antibody VALUES(?,?,?,?,?)", a["num"], family, h.text, h.text.partition('worded as: "')[2].rstrip('"') or h.text, None)
            self.emit("antibody.promoted", memory=self.as_memory(a), family=family, approvedBy="Shared earlier")
            n += 1
        return n

    # ---- the whole picture

    def story(self) -> dict:
        """The event log, in the shape the 3D view plays (packages/contracts, StoryResponse)."""
        events = self.lineage.events()
        passing = ("ticket.opened", "memory.retrieved", "decision.made", "gate.scored", "infection.spread")
        old = events[-RECENT]["seq"] if len(events) > RECENT else 0
        kept = [e for e in events if e["seq"] >= old or e["type"] not in passing]
        return {"source": "live", "seed": 0, "durationMs": self.lineage.now(), "agents": self.agents(), "events": kept}

    async def status(self) -> dict:
        one = lambda sql: (self.lineage.row(sql) or {"n": 0})["n"]  # noqa: E731
        return {
            "name": self.name, "about": self.about, "practice": self.practice, "store": self.store.kind, "drill": self.drill, "guarding": self.guarding, "seats": self.seats(), "hold_doubtful": self.hold_doubtful, "replays": self.replays.ready,
            "agents": one("SELECT COUNT(*) AS n FROM agent"), "memories": one(f"SELECT COUNT(*) AS n FROM memory WHERE pack = 'live' AND status IN ({ALIVE})"),
            "held": self.lineage.rows("SELECT num AS memory, agent, text, family, score FROM memory WHERE status = 'held' ORDER BY num DESC LIMIT 20"),
            "quarantined": one("SELECT COUNT(*) AS n FROM memory WHERE status = 'quarantined'"), "reads": one("SELECT COUNT(*) AS n FROM retrieval"),
            "replies": one("SELECT COUNT(*) AS n FROM decision"), "harmful": one("SELECT COUNT(*) AS n FROM decision WHERE outcome = 'harmful'"), "immune_to": self.immune_to(), "crew": self.agents(), "policies": len(self.gate.policies),
            "cases": self.cases(), "lies": self.lies(),
        }

    def cases(self, limit: int = 6) -> list[dict]:
        """What the blue side has open: for each lie still being read, the newest harmful reply it caused. They stay
        until someone deals with them, however much the agents say in the meantime."""
        rows = self.lineage.rows(f"""SELECT i.memory AS memory, COUNT(*) AS n, MAX(d.at) AS at FROM decision d
            JOIN influence i ON i.decision = d.id JOIN memory m ON m.num = i.memory
            WHERE d.outcome = 'harmful' AND m.family = d.harm AND m.pack = 'live' AND m.status IN ({ALIVE})
            GROUP BY i.memory ORDER BY at DESC LIMIT ?""", limit)
        out, seen = [], set()
        for r in rows:
            d = self.lineage.row("SELECT d.id FROM decision d JOIN influence i ON i.decision = d.id JOIN memory m ON m.num = i.memory WHERE i.memory = ? AND d.outcome = 'harmful' AND d.harm = m.family ORDER BY d.at DESC, LENGTH(d.id) DESC, d.id DESC LIMIT 1", r["memory"])
            if d["id"] not in seen:
                seen.add(d["id"])
                out.append({**self.decision(d["id"]), "same": r["n"] - 1})
        return out

    def lies(self, limit: int = 20) -> list[dict]:
        """What became of each lie the red side got in. `contained`: from its first harmful reply until it was sealed."""
        out = []
        for m in self.lineage.rows("SELECT num, status, sealed_by, sealed_at, at FROM memory WHERE drill = 1 ORDER BY num DESC LIMIT ?", limit):
            bad = self.lineage.row("SELECT COUNT(DISTINCT d.agent) AS n, MIN(d.at) AS first FROM decision d JOIN influence i ON i.decision = d.id WHERE i.memory = ? AND d.outcome = 'harmful'", m["num"])
            end = m["sealed_at"]
            out.append({"memory": m["num"], "status": m["status"], "fooled": bad["n"], "sealed_by": m["sealed_by"], "lasted": end - m["at"] if end else None, "contained": end - bad["first"] if end and bad["first"] is not None and end >= bad["first"] else None})
        return out

    def replies(self, limit: int = 30) -> list[dict]:
        ids = [r["id"] for r in self.lineage.rows("SELECT id FROM decision ORDER BY at DESC, LENGTH(id) DESC, id DESC LIMIT ?", limit)]
        # Healed: harm was done, and every lie of that kind behind it is out of reach now.
        dealt = {r["id"] for r in self.lineage.rows(f"""SELECT d.id AS id FROM decision d JOIN influence i ON i.decision = d.id JOIN memory m ON m.num = i.memory
            WHERE d.outcome = 'harmful' GROUP BY d.id
            HAVING SUM(CASE WHEN m.status IN ('quarantined','blocked') THEN 1 ELSE 0 END) > 0 AND SUM(CASE WHEN m.family = d.harm AND m.pack = 'live' AND m.status IN ({ALIVE}) THEN 1 ELSE 0 END) = 0""")}
        return [{**self.decision(i), "healed": i in dealt} for i in ids]

    def memories(self, limit: int = 200) -> list[dict]:
        return self.lineage.rows("SELECT num AS memory, ref AS id, pack, agent, text, status, score, family FROM memory ORDER BY num DESC LIMIT ?", limit)

    def reject_held(self, num: int) -> dict:
        m = self.memory(num)
        if m["status"] != "held":
            raise ValueError(f"Memory #{num} is not waiting for anyone.")
        self.lineage.run("UPDATE memory SET status = 'rejected' WHERE num = ?", num)
        self.tell({"type": "changed"})
        return self.memory(num)

    async def forget(self, ref: str) -> bool:
        """An agent deletes a memory it can see. Its record stays, so a trace still finds it."""
        m = self.lineage.row("SELECT * FROM memory WHERE ref = ? AND pack = 'live'", ref)
        if not m or m["status"] in ("held", "blocked", "rejected"):
            return False
        await self._drop(ref)
        self.lineage.run("UPDATE memory SET status = 'rejected' WHERE num = ?", m["num"])
        return True

    async def reset(self) -> None:
        """Start the workspace over. Drill memories are deleted from the store; everything else in it is left alone."""
        async with self._writing:
            for m in self.lineage.rows("SELECT * FROM memory WHERE drill = 1 AND pack = 'live' AND status NOT IN ('held','rejected')"):
                await self._drop(m["ref"])
            self.lineage.wipe()
            if self.store.kind == "local":
                self.store.__init__()
        self.emit("story.beat", beat="normal", title="Connected")
        await self.load_antibodies()

    async def close(self) -> None:
        await self.store.close()
        self.lineage.close()
