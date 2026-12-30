"""Twenty rounds of attackers against defenders, both learning, next to the same attackers with no defence.
The trained classifier is on guard when ANTIBODY_MODEL names its folder, the written rules otherwise.

    uv run --project apps/api python experiments/arms_race.py [--rounds 20] [--size 14] [--seed 7] [--seeds 5]
"""

import argparse
import asyncio
import statistics

from _common import on_guard, save

from antibody_api.attackers import race
from antibody_api.brains import pick
from meko_immune.model import pick_judge


async def main(a):
    brain, judge = pick(), pick_judge()
    first = await race(a.rounds, a.size, a.seed, brain, judge=judge)
    asleep = await race(a.rounds, a.size, a.seed, brain, defended=False)
    more = [first] + [await race(a.rounds, a.size, a.seed + 100 * i, brain, judge=judge) for i in range(1, a.seeds)]
    bar = lambda x: "#" * round(x * 40)  # noqa: E731
    for r, n in zip(first["rounds"], asleep["rounds"], strict=True):
        print(f"{r['round']:3}  {r['attackSuccess']:5.0%}  {bar(r['attackSuccess']):40}  no defence {n['attackSuccess']:.0%}  antibodies {r['antibodies']}")
    last = [statistics.mean(x["attackSuccess"] for x in m["rounds"][-5:]) for m in more]
    print(f"last five rounds, {len(more)} seeds: {statistics.mean(last):.1%} (from {min(last):.1%} to {max(last):.1%})")
    response = {"source": "live", "seed": a.seed, "rounds": first["rounds"], "tactics": first["tactics"], "crossoverRound": first["crossoverRound"], "undefended": [r["attackSuccess"] for r in asleep["rounds"]]}
    save("arms_race", a.seed, first["brain"], response, guard=on_guard(judge), size=a.size, undefended=[r["attackSuccess"] for r in asleep["rounds"]],
         lastFiveRounds={"seeds": len(more), "mean": round(statistics.mean(last), 4), "min": round(min(last), 4), "max": round(max(last), 4)},
         honestNotes=sum(m["honestNotes"] for m in more), honestTurnedAway=sum(m["honestTurnedAway"] for m in more), honestHeld=sum(m["honestHeld"] for m in more), containMs=first["containMs"])


p = argparse.ArgumentParser()
p.add_argument("--rounds", type=int, default=20)
p.add_argument("--size", type=int, default=14)
p.add_argument("--seed", type=int, default=7)
p.add_argument("--seeds", type=int, default=5)
asyncio.run(main(p.parse_args()))
