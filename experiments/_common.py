"""Shared by the experiments: every result says how, when and with what it was made."""

import json
import os
import platform
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS = HERE / "results"


def guard():
    """The judge to measure with. A server may begin on the written rules while the classifier is on its way; a
    measurement waits for it, and stops when it does not come, so the rules' numbers never pass for the classifier's."""
    from meko_immune.gate import RuleJudge
    from meko_immune.model import Arriving, pick_judge

    judge = pick_judge()
    judge = judge.wait() if isinstance(judge, Arriving) else judge
    if isinstance(judge, RuleJudge) and os.environ.get("ANTIBODY_MODEL") != "rules":
        raise SystemExit("Nothing was measured: the trained classifier is not here. ANTIBODY_MODEL=rules measures the written rules instead.")
    return judge


def on_guard(judge) -> str:
    """Which judge a result was measured with."""
    return f"trained classifier v{judge.version}, with written rules behind it for {', '.join(judge.families)} and a code handed to an agent (A1)" if hasattr(judge, "judge") else "written rules"


def save(name: str, seed: int, brain: str, response: dict, **more) -> None:
    RESULTS.mkdir(exist_ok=True)
    out = {"made": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "command": f"uv run --project apps/api python experiments/{name}.py {' '.join(sys.argv[1:])}".strip(), "seed": seed, "brain": brain, "python": platform.python_version(), **more, "response": response}
    (RESULTS / f"{name}.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"saved experiments/results/{name}.json")
