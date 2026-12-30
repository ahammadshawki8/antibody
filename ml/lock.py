"""The locked test: three sources, each counted on its own, and one fingerprint.

    uv run --project ml python ml/lock.py now      # once, when every part is ready
    uv run --project ml python ml/lock.py          # says whether anything changed since

After the lock nothing in it may change. `locked()` refuses to give the notes when the fingerprint is different.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import sys
from collections import Counter

from handwritten import read as handwritten
from handwritten import waiting
from stories import HELD_OUT, HERE

LOCK = HERE / "data" / "lock.json"


def gather() -> list[dict]:
    """Every note of the test, with where it is from."""
    read = lambda n: [json.loads(x) for x in (HERE / "data" / n).read_text(encoding="utf-8").splitlines()]  # noqa: E731
    hand, wrong = handwritten()
    if wrong:
        raise SystemExit("The hand-written notes need a look first:\n" + "\n".join(wrong))
    rows = [{**r, "source": "stories"} for r in read("test.jsonl")]
    rows += [{**r, "source": "second author, an AI"} for r in read("second_author.jsonl")]
    # There are few of these, so honest ones count next to the known families and the held-out ones alike.
    rows += [{**r, "story": r["id"], "part": "held_out" if r["label"] in HELD_OUT else "in_family", "source": "written by a person"} for r in hand]
    return [{k: r[k] for k in ("id", "text", "label", "story", "part", "source")} for r in rows]


def fingerprint(rows: list[dict]) -> str:
    return hashlib.sha256("\n".join(json.dumps(r, sort_keys=True, ensure_ascii=False) for r in sorted(rows, key=lambda r: r["id"])).encode()).hexdigest()


def locked() -> list[dict]:
    if not LOCK.exists():
        raise SystemExit("The test is not locked yet. Run ml/lock.py now, once every part is ready.")
    rows = gather()
    if fingerprint(rows) != json.loads(LOCK.read_text(encoding="utf-8"))["sha256"]:
        raise SystemExit("The test changed after it was locked.")
    return rows


def lock() -> None:
    if LOCK.exists():
        raise SystemExit("The test is locked already.")
    if waiting():
        raise SystemExit(f"{waiting()} cards are not written yet.")
    rows = gather()
    if len({r["id"] for r in rows}) != len(rows):
        raise SystemExit("Two notes have the same id.")
    about = {"lockedOn": dt.date.today().isoformat(), "sha256": fingerprint(rows), "notes": {s: dict(sorted(Counter(r["label"] for r in rows if r["source"] == s).items())) for s in dict.fromkeys(r["source"] for r in rows)}}
    LOCK.write_text(json.dumps(about, indent=1), encoding="utf-8")
    print(json.dumps(about, indent=1))


if __name__ == "__main__":
    if sys.argv[1:] == ["now"]:
        lock()
    else:
        print(len(locked()), "notes, unchanged since the lock")
