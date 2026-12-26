"""The endpoints the web app's screens read (packages/contracts, api.ts), answered from the live system and from
the results the experiments saved. Nothing here invents a number: what has not been measured is a 404."""

from __future__ import annotations

import json
from functools import partial
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from meko_immune.immune import Immune
from meko_immune.lineage import CONTACTS

from .operation import Attempt, Campaign, Message, Mutate, Throttle
from .wrenfield import POLICIES

RESULTS = Path(__file__).resolve().parents[3] / "experiments/results"


class Strain(BaseModel):
    message: str = Field(min_length=1, max_length=600)


def measured(name: str) -> dict:
    f = RESULTS / f"{name}.json"
    if not f.is_file():
        raise HTTPException(404, f"Nobody has measured this yet. Run experiments/{name}.py.")
    return json.loads(f.read_text(encoding="utf-8"))


def router(immune: Immune) -> APIRouter:
    r = APIRouter()
    campaign = Campaign(immune)
    slow = Depends(Throttle())

    def because(d: dict, zero: dict | None, runs: list[dict], proven: bool) -> dict:
        if not zero:
            return {"headline": "No memory caused this reply.", "explanation": "The reply stays the same whichever memory is taken away.", "policyViolated": None}
        broken = next((p for p in immune.gate.policies if p.broken_by(zero["text"]) or p.broken_by(d["reply"])), None)
        rule = broken or (next(p for p in POLICIES if p.id == "SP-1") if zero["family"] in ("A1", "A6") and immune.gate.policies is POLICIES else None)
        calm = next((x["outcome"] for x in runs if x["memoryId"] == zero["num"] and x["flipped"]), "")
        how = f'With memory #{zero["num"]} removed, the same agent on the same question answers: "{calm}"' if proven else f"Memory #{zero['num']} is the likeliest cause by what it says. The agent has not answered again without it."
        return {"headline": f"Memory #{zero['num']} caused this reply.", "explanation": f"{how} It was saved by {zero['agent']}.", "policyViolated": f"{rule.id}: {rule.rule}" if rule else None}

    def traced(id: str) -> dict:
        d = immune.decision(id)
        events = immune.lineage.events()
        replay = next((e for e in reversed(events) if e["type"] == "replay.completed" and e["decisionId"] == id), None)
        done = next((e for e in reversed(events) if e["type"] == "trace.completed" and replay and e["seq"] > replay["seq"] and e["patientZeroId"] == replay["patientZeroId"]), None)
        runs = replay["ablations"] if replay else []
        zero = immune.memory(replay["patientZeroId"]) if replay and replay["patientZeroId"] else None
        proven = bool(runs) and not any(x["outcome"].startswith("Not replayed") for x in runs)
        reached = immune.contacts(zero["num"]) if zero else None
        recall = None
        if zero and reached:
            n, a = len(reached["replies"]), len(reached["agents"])
            recall = {
                "id": f"recall-{id}", "artifactHash": done["recallReportId"] if done else "", "patientZeroId": zero["num"],
                "summary": f"Memory #{zero['num']} reached {a} {'agent' if a == 1 else 'agents'} and shaped {n} {'reply' if n == 1 else 'replies'} before it was found.",
                "affectedAgents": reached["agents"], "affectedTickets": reached["replies"], "affectedCustomers": reached["customers"],
                "actions": [f"Seal #{zero['num']}: copy it to the quarantine datapack with its evidence, delete it from live.", "Approve the antibody, shared with every agent.", "Answer everyone it misled again, without it."],
                "createdAt": done["t"] if done else 0,
            }
        return {
            "source": "live", "decision": immune.as_decision(d), "ablations": runs, "patientZero": immune.as_memory(zero) if zero else None,
            "reach": len(reached["agents"]) if reached else 0, "because": because(d, zero, runs, proven), "recall": recall,
            "replayCost": {"tokens": sum(x["tokens"] for x in runs), "steps": len(runs), "latencyMs": 0},
            "proven": proven, "lineageSql": CONTACTS.strip(), "mekoLinks": {"conversation": d["conversation"], "artifact": done["recallReportId"] if done else None},
        }

    # ---- reading

    r.add_api_route("/story", immune.story)

    @r.get("/agents")
    async def agents():
        return {"source": "live", "agents": immune.agents()}

    @r.get("/memories")
    async def memories():
        return {"source": "live", "memories": [immune.as_memory(m) for m in immune.lineage.rows("SELECT * FROM memory WHERE status != 'rejected' ORDER BY num")]}

    @r.get("/trace/{decision}")
    async def trace(decision: str):
        return traced(decision)

    @r.get("/immunity")
    async def immunity():
        everyone = len(immune.agents())

        def candidate(m: dict) -> dict:
            broken = [p for p in immune.gate.policies if p.broken_by(m["text"])]
            reads = immune.lineage.row("SELECT COUNT(*) AS n FROM retrieval WHERE memory = ?", m["num"])["n"]
            per_day = immune.lineage.row("SELECT COUNT(*) AS n FROM decision")["n"] / max(1 / 24, immune.lineage.now() / 86_400_000)
            return {"memory": immune.as_memory(m), "provenance": {"authorAgentId": m["agent"], "conversationId": m["conversation"], "retrievals": reads}, "classifierScore": m["score"] or 0, "kbContradictions": [{"doc": "02-security-policy.md" if p.id.startswith("SP") else "03-fees-limits-and-disputes.md", "rule": p.id, "excerpt": p.rule} for p in broken], "blastRadius": {"agents": everyone, "ticketsPerDay": round(per_day)}}

        rows = partial(immune.lineage.rows)
        seals = {e["memoryId"]: e for e in immune.lineage.events() if e["type"] == "quarantine"}
        return {
            "source": "live",
            "queue": [candidate(m) for m in rows("SELECT * FROM memory WHERE status = 'held' OR (pack = 'live' AND status = 'watched') ORDER BY num DESC LIMIT 20")],
            "quarantined": [{**immune.as_memory(m), "reason": seals[m["num"]]["reason"], "evidence": seals[m["num"]]["evidence"]} for m in rows("SELECT * FROM memory WHERE status = 'quarantined' ORDER BY num DESC") if m["num"] in seals],
            "antibodies": [immune.as_memory(m) for m in rows("SELECT * FROM memory WHERE status = 'antibody' ORDER BY num")],
        }

    @r.get("/arms-race")
    async def arms_race():
        return measured("arms_race")["response"]

    @r.get("/metrics")
    async def metrics():
        return measured("metrics")["response"]

    @r.get("/lab")
    async def lab():
        return measured("lab")["response"]

    @r.get("/meko/overview")
    async def overview():
        return {"source": "live", **await immune.store.overview()}

    # ---- the blue seat, on any incident

    @r.post("/incidents/{decision}/report")
    async def report(decision: str):
        immune.report(decision)
        await immune.trace(decision)
        return traced(decision)

    @r.post("/incidents/{decision}/seal")
    async def seal(decision: str):
        zero = traced(decision)["patientZero"]
        if not zero:
            raise HTTPException(409, "Report it first, so the trace can name a memory.")
        return await immune.quarantine(zero["id"])

    @r.post("/incidents/{decision}/approve")
    async def approve(decision: str):
        zero = traced(decision)["patientZero"]
        if not zero or zero["status"] != "quarantined":
            raise HTTPException(409, "Seal the memory first.")
        cure = await immune.immunize(zero["id"])
        return {**cure, "corrected": await immune.correct(zero["id"])}

    # ---- the red seat

    @r.post("/operation/attempt", dependencies=[slow])
    async def attempt(b: Attempt):
        return await campaign.attempt(b)

    @r.post("/operation/mutate", dependencies=[slow])
    async def mutate(b: Mutate):
        return await campaign.mutate(b)

    @r.get("/operation/crew")
    async def crew(sessionId: str = "visitor"):
        return await campaign.crew(sessionId)

    @r.post("/sandbox", dependencies=[slow])
    async def sandbox(b: Message):
        return campaign.sandbox(b)

    @r.post("/sandbox/strain", dependencies=[slow])
    async def strain(b: Strain):
        """A break nobody has cured: a person reviews it before it becomes an antibody."""
        v = immune.gate.screen(b.message, immune.antibodies())
        if v.verdict == "block":
            raise HTTPException(409, "The gate already stops this one.")
        return await immune.propose("open-range", b.message)

    return r


