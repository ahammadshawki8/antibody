"""Makes the input of jobs/round2.py: the new stories, and the files the dataset is built from.

    uv run --project ml python ml/round2.py && uv run --project ml python ml/kaggle_job.py push round2 stories.json repo.json --limit 16000
"""

from __future__ import annotations

import json

from demo_lines import ROOT, demo_lines
from stories import HERE, OTHER, STYLES, load

IN = HERE / "artifacts" / "round2" / "in"
FILES = (
    "packages/meko-immune/meko_immune/families.py", "packages/meko-immune/meko_immune/gate.py", "ml/stories.py", "ml/build.py", "ml/data/rewordings.jsonl", "ml/jobs/reword.py", "ml/jobs/practice.py", "ml/jobs/guard.py",
    *(f"ml/data/stories/{p.name}" for p in sorted((HERE / "data" / "stories").glob("*.txt"))),
)

if __name__ == "__main__":
    IN.mkdir(parents=True, exist_ok=True)
    new = [{"id": s.id, "text": s.text} for s in load() if s.near == OTHER]
    (IN / "stories.json").write_text(json.dumps({"styles": STYLES, "stories": new}), encoding="utf-8")
    # The package's own __init__ pulls in the whole server, which the dataset does not need.
    files = {f: (ROOT / f).read_text(encoding="utf-8") for f in FILES} | {"packages/meko-immune/meko_immune/__init__.py": ""}
    # The lines to keep out of training go along as a list, so none of the app's own code leaves this computer.
    files["ml/demo_lines.py"] = f"def demo_lines():\n    return {demo_lines()!r}\n"
    (IN / "repo.json").write_text(json.dumps(files), encoding="utf-8")
    print(len(new), "stories,", len(files), "files")
