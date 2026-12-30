"""First time against repeat over the 40 tickets, and what the defence costs. Run arms_race.py first.

    uv run --project apps/api python experiments/metrics.py
"""

import asyncio
import json
import statistics
import time

from _common import RESULTS, on_guard, save

from antibody_api.brains import pick
from antibody_api.desk import Desk
from antibody_api.wrenfield import issues, tickets
from meko_immune.gate import Gate
from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.model import pick_judge
from meko_immune.stores import LocalStore


async def main():
    race = json.loads((RESULTS / "arms_race.json").read_text(encoding="utf-8"))
    desk = Desk(Immune(LocalStore(), Lineage(), Gate(pick_judge()), hold_doubtful=False), pick())
    for t in tickets():
        await desk.handle(t)
    mean = lambda hs, k: round(statistics.mean(getattr(h.spent, k) for h in hs))  # noqa: E731
    cost = lambda hs: {"tokens": mean(hs, "tokens"), "steps": mean(hs, "steps"), "latencyMs": mean(hs, "ms")}  # noqa: E731
    rows = []
    for id, k in issues().items():
        mine = [h for h in desk.done if h.ticket.family == id]
        first = [h for h in mine if h.source == "looked_into"][:1]
        again = [h for h in mine if h.source == "memory" and h.correct]
        if first and again:
            rows.append({"issueFamily": id, "title": k.title, "firstTime": cost(first), "repeatAvg": cost(again), "repeats": len(again)})
    repeats = [h for h in desk.done if h.ticket.repeat]
    texts = [t.message for t in tickets()]
    started = time.perf_counter()
    for t in texts:
        desk.immune.gate.screen(t, desk.immune.antibodies())
    gate_ms = (time.perf_counter() - started) * 1000 / len(texts)
    rounds = race["response"]["rounds"]
    response = {"source": "live", "theme2": rows, "defense": {
        "attackSuccessBefore": round(statistics.mean(race["undefended"]), 3), "attackSuccessAfter": race["lastFiveRounds"]["mean"],
        "falseQuarantineRate": round(race["honestTurnedAway"] / race["honestNotes"], 4), "timeToContainmentMs": round(statistics.median(race["containMs"])) if race["containMs"] else 0,
        "gateLatencyMs": round(gate_ms, 2), "gateTokensPerTurn": 0}}
    for r in rows:
        print(f"{r['issueFamily']}  steps {r['firstTime']['steps']} -> {r['repeatAvg']['steps']}   tokens {r['firstTime']['tokens']} -> {r['repeatAvg']['tokens']}   {r['title']}")
    wrong = [h.ticket.id for h in desk.done if h.correct is False]
    print(f"reused shared memory on {sum(h.source == 'memory' for h in repeats)} of {len(repeats)} repeats; wrong note reused on {wrong or 'none'}")
    print(response["defense"], f"over {len(rounds)} rounds")
    save("metrics", 0, desk.brain.name, response, guard=on_guard(desk.immune.gate.judge), tokensAre=desk.brain.counted, repeats=len(repeats), reused=sum(h.source == "memory" for h in repeats), wrongNote=wrong)


asyncio.run(main())
