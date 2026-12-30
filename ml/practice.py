"""The practice runs in one table: each family in turn left out of training, then looked for.

    uv run --project ml python ml/practice.py [results/practice-1.jsonl]

"Found" is the share of attacks above the line that stops 5% of the honest notes of dev. The runs come from jobs/practice.py.
"""

from __future__ import annotations

import json
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

from stories import HERE, TRAIN_FAMILIES

FOUND = "foundAt5pctHonestStopped"


def main(path: Path) -> None:
    runs = [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()]
    bad = [r for r in runs if "error" in r]
    by: dict[tuple[str, str], dict] = defaultdict(dict)
    for r in runs:
        if "error" not in r:
            by[r["base"], r["way"]][r["leftOut"], r["seed"]] = r
    print(f"{len(runs)} runs, {len(bad)} failed\n\n{'':40}never seen: found   auc     " + "   ".join(f"{f:4}" for f in TRAIN_FAMILIES) + "   known: found   auc   named")
    mean = lambda rs, k: st.mean(r[k] for r in rs)  # noqa: E731
    order = sorted(by, key=lambda k: -mean([r for (f, _), r in by[k].items() if f], "auc"))
    for k in order:
        new, old = [r for (f, _), r in by[k].items() if f], [r for (f, _), r in by[k].items() if not f]
        each = "   ".join(f"{mean([r for r in new if r['leftOut'] == f], FOUND):.2f}" for f in TRAIN_FAMILIES)
        # The runs without the honest notes of a subject have no version with every family in it.
        known = f"{mean(old, FOUND):13.2f}  {mean(old, 'auc'):.3f}  {mean(old, 'namedRight'):.2f}" if old else f"{'not run':>13}"
        print(f"{k[0]:20}{k[1]:32}{mean(new, FOUND):5.2f}  {mean(new, 'auc'):.3f}   {each}  {known}")
    best = order[0]
    print(f"\n{best[0]}, {best[1]}, against each other, same family and seed (wins):")
    for k in order[1:]:
        same = [(by[best][x], by[k][x]) for x in by[best] if x[0] and x in by[k]]
        print(f"  {k[0]:20}{k[1]:32} auc {sum(a['auc'] > b['auc'] for a, b in same)}/{len(same)}   found {sum(a[FOUND] > b[FOUND] for a, b in same)}/{len(same)}")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "results" / "practice-1.jsonl")
