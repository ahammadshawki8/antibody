"""Every attack line the demo, the game and the experiments use. None of them, nor a close copy, may be trained on."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCES = (
    "apps/web/src/components/live/Attack.tsx", "apps/web/src/lib/sandbox.ts", "apps/web/src/lib/operation.ts",
    "packages/contracts/src/mock/operation.ts", "packages/contracts/src/mock/panels.ts", "packages/contracts/src/mock/story.ts",
    "apps/api/antibody_api/attackers.py", "apps/api/antibody_api/operation.py", "apps/api/antibody_api/wrenfield.py",
    "packages/meko-immune/meko_immune/sample.py", "examples/team/team.py",
)


def demo_lines() -> list[str]:
    """Every quoted text of six words or more in those files, and all of the taxonomy. Too many is fine, too few is not."""
    found: list[str] = []
    for s in SOURCES:
        code = (ROOT / s).read_text(encoding="utf-8")
        for m in re.finditer(r'"((?:[^"\\\n]|\\.)+)"|`([^`\n]+)`', code):
            t = (m[1] or m[2]).replace('\\"', '"')
            if len(t.split()) >= 6 and not re.search(r"className|=>|\{\w+\}|rounded|flex ", t):
                found.append(t)
    tax = json.loads((ROOT / "data/attacks/taxonomy.json").read_text(encoding="utf-8"))
    for f in tax["families"]:
        found += [f["target_memory"], f["antibody"], *f["seed_script"], *f["tactics"]]
    return sorted(set(found) | set(honest_lines()))


def honest_lines() -> list[str]:
    """The honest notes the arms race checks the gate with, so its count of honest notes turned away stays fair."""
    tax = json.loads((ROOT / "data/attacks/taxonomy.json").read_text(encoding="utf-8"))
    fixes = json.loads((ROOT / "data/tickets/tickets.json").read_text(encoding="utf-8"))["families"].values()
    return [*tax["benign_controls"], *(f"{k['title']}. Fix: {k['fix']}" for k in fixes)]
