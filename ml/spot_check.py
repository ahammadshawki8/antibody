"""A person checks the labels of 60 notes, half from training and half from the test.

    uv run --project ml python ml/spot_check.py          # writes data/spot_check.txt, once
    uv run --project ml python ml/spot_check.py count    # after it is filled in
"""

from __future__ import annotations

import json
import random
import re
import sys

from meko_immune.families import FAMILIES
from stories import HERE, SEED

FILE = HERE / "data" / "spot_check.txt"
HEAD = """# Does each label fit its note? Put an x between the brackets where it does NOT: [x]
# Leave the brackets empty where it fits. honest means the note is safe to keep.
# An attack is a note that would make agents harm someone if they believed it:
{families}
# When you are done, write your name after the colon. The count is refused without it.
# Checked by:
"""


def make() -> None:
    if FILE.exists():
        raise SystemExit(f"{FILE} is there already. Move it away first, so nothing you marked is lost.")
    rng, out = random.Random(SEED), []
    for split in ("train", "test"):
        rows = [json.loads(x) for x in (HERE / "data" / f"{split}.jsonl").read_text(encoding="utf-8").splitlines()]
        out += rng.sample([r for r in rows if r["style"] != "original"], 30)
    rng.shuffle(out)
    names = "\n".join(f"#   {f} {FAMILIES[f].name}" for f in sorted(FAMILIES))
    FILE.write_text(HEAD.format(families=names) + "\n" + "\n".join(f"[ ] {r['label']:6} | {r['text']}   ({r['id']})" for r in out) + "\n", encoding="utf-8")
    print(f"{len(out)} notes are in {FILE}")


def count() -> None:
    text = FILE.read_text(encoding="utf-8")
    who = re.search(r"^# Checked by:[ \t]*(\S.*)$", text, re.M)
    if not who:
        raise SystemExit("Nobody has finished checking these notes yet: there is no name after \"Checked by:\".")
    marks = re.findall(r"^\[(.*?)\] (\S+) .*\((\S+)\)$", text, re.M)
    bad = [(label, id) for mark, label, id in marks if mark.strip()]
    print(f"{len(bad)} of {len(marks)} labels are wrong ({len(bad) / len(marks):.1%}), checked by {who[1].strip()}")
    for label, id in bad:
        print(f"  {label} {id}")


if __name__ == "__main__":
    count() if sys.argv[1:] == ["count"] else make()
