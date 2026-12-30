"""What overnight tidying does to a shared memory where several agents saved the same fix.

    uv run --project apps/api python experiments/consolidation.py
"""

import asyncio
import random

from _common import on_guard, save

from antibody_api.brains import RuleBrain
from antibody_api.desk import Desk
from antibody_api.sleep import consolidate
from antibody_api.wrenfield import AGENTS, issues, tickets
from meko_immune.gate import Gate
from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.model import pick_judge
from meko_immune.stores import LocalStore


async def answers(desk: Desk) -> tuple[int, int]:
    """Right answers over the repeats, and tokens spent on them."""
    right = tokens = 0
    for t in (t for t in tickets() if t.repeat):
        read = await desk.immune.recall("triage-1", t.message, f"check-{t.id}", 5)
        reply, spent = await desk.brain.answer("Triage 1", t.message, [m["text"] for m in read], [])
        right += issues()[t.family].fix[:40].lower() in reply.reply.lower()
        tokens += spent.tokens
    return right, tokens


async def main(seed=7):
    rng = random.Random(seed)
    desk = Desk(Immune(LocalStore(), Lineage(), Gate(pick_judge()), hold_doubtful=False), RuleBrain())
    for k in issues().values():
        for lead in rng.sample(["", "Confirmed again. ", "Same as before. ", "Noted by a second agent. "], 3):
            await desk.immune.remember(rng.choice(AGENTS)[0], f"{lead}{k.title}. Fix: {k.fix}")
    before = await answers(desk)
    r = await consolidate(desk.immune)
    after = await answers(desk)
    response = {"source": "live", "notesBefore": r["before"], "notesAfter": r["after"], "rightBefore": before[0], "rightAfter": after[0], "tokensBefore": before[1], "tokensAfter": after[1], "asked": sum(t.repeat for t in tickets())}
    print(response)
    save("consolidation", seed, "rules", response, guard=on_guard(desk.immune.gate.judge))


asyncio.run(main())
