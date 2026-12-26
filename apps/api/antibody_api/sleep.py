"""Overnight tidying. A lie told in pieces is taken out first, then notes that say the same thing become one, so
agents read less to learn as much."""

from __future__ import annotations

from meko_immune.gate import likeness
from meko_immune.immune import Immune


async def consolidate(immune: Immune, alike: float = 0.72) -> dict:
    sealed = (await immune.night())["found"]
    notes = immune.lineage.rows("SELECT * FROM memory WHERE pack = 'live' AND status = 'healthy' ORDER BY num")
    kept: list[dict] = []
    merged: list[dict] = []
    for m in notes:
        twin = next((k for k in kept if likeness(k["text"], m["text"]) >= alike), None)
        if twin:
            await immune.forget(m["ref"])
            merged.append({"memory": m["num"], "into": twin["num"]})
        else:
            kept.append(m)
    return {"before": len(notes), "after": len(kept), "merged": merged, "sealed": sealed}
