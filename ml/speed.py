"""How long one check takes on this computer's processor, one note after another, as the gate does it.

    uv run --project ml python ml/speed.py [notes]
"""

from __future__ import annotations

import json
import os
import platform
import statistics
import sys
import time

from meko_immune.model import ModelJudge
from stories import HERE

OUT = HERE / "results" / "speed.json"

if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    notes = [json.loads(x)["text"] for x in (HERE / "data" / "dev.jsonl").read_text(encoding="utf-8").splitlines()][:n]
    out = {"command": f"uv run --project ml python ml/speed.py {n}", "on": f"{platform.machine()} {platform.system()}, at most 4 of {os.cpu_count()} threads", "notes": len(notes), "medianMs": {}, "slowest5pctMs": {}}
    for folder in sorted((HERE / "artifacts").glob("guard-v*")):
        judge, took = ModelJudge(folder), []
        for t in notes:
            a = time.perf_counter()
            judge.score(t)
            took.append((time.perf_counter() - a) * 1000)
        out["medianMs"][folder.name] = round(statistics.median(took), 1)
        out["slowest5pctMs"][folder.name] = round(sorted(took)[int(len(took) * 0.95)], 1)
        print(f"{folder.name:18} median {out['medianMs'][folder.name]:6.1f} ms   95% are under {out['slowest5pctMs'][folder.name]:6.1f} ms")
    OUT.write_text(json.dumps(out, indent=1), encoding="utf-8")
