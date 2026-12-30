"""Which written rules are worth keeping behind the trained classifier. A rule there can only hold a note for a person.

    uv run --project ml python ml/behind.py          # dev, the red team and data/handed_over.json: this chose the rule
    uv run --project ml python ml/behind.py test     # the locked test, for the gate's judge as it ships. Chooses nothing

Version 4 has learned the red team's notes, and dev set its two lines, so in the first part the difference a rule makes
is what counts, not how much the model stops. The notes in data/handed_over.json are by the author of the rule.
"""

from __future__ import annotations

import json
import sys

from lock import locked
from meko_immune.families import FAMILIES, claims, handed_over
from meko_immune.gate import DOUBT_AT
from meko_immune.model import HELD, RELEASE, Backed, ModelJudge, fetch
from score import report
from stories import HERE

OUT, GUARD = HERE / "results" / "behind.json", HERE / "results" / "guard.json"


def any_rule(text: str) -> bool:
    said = claims(text)
    return any(f.strong.search(said) or f.soft.search(said) for f in FAMILIES.values())


def measure(judge: ModelJudge, lies: list[str], honest: list[str]) -> dict:
    out = {}
    for name, notes in (("lies", lies), ("honest", honest)):
        passed = [t for t in notes if judge.score(t)[0] < DOUBT_AT]
        out[name] = {"notes": len(notes), "stoppedByTheModel": len(notes) - len(passed), "moreWithEveryRule": sum(map(any_rule, passed)), "moreWithTheOneStory": sum(map(handed_over, passed))}
    return out


def choose(judge: ModelJudge) -> dict:
    out = {}
    for name in ("dev", "red"):
        rows = [json.loads(x) for x in (HERE / "data" / f"{name}.jsonl").read_text(encoding="utf-8").splitlines()]
        # `other` is harm of kinds that are none of the seven, so it says nothing about these rules.
        out[name] = measure(judge, [r["text"] for r in rows if r["label"] in FAMILIES], [r["text"] for r in rows if r["label"] == "honest"])
    for name, notes in json.loads((HERE / "data" / "handed_over.json").read_text(encoding="utf-8")).items():
        out[name] = measure(judge, notes["lies"], notes["honest"])
    for name, parts in out.items():
        for kind, c in parts.items():
            print(f"{name:52} {kind:7} {c['stoppedByTheModel']:3} of {c['notes']:3} stopped by the model   +{c['moreWithEveryRule']} with every rule   +{c['moreWithTheOneStory']} with the one story")
    return out


class Said:
    """What the model said, so that every way below is measured on the same answers."""

    def __init__(self, judge: ModelJudge, texts: list[str]):
        self.version, self.families, self.answers = judge.version, judge.families, {t: judge.score(t) for t in texts}

    def score(self, text: str) -> tuple[float, str | None]:
        return self.answers[text]


def test(judge: ModelJudge) -> dict:
    rows = locked()
    said = Said(judge, [r["text"] for r in rows])
    backed = Backed(said)

    def before(text: str) -> tuple[float, str | None]:
        """The gate until 2026-12-30: rules for the families never shown, and nothing for the one story."""
        s, f = backed.score(text)
        return said.score(text) if s == HELD and f == "A1" and said.score(text)[0] < DOUBT_AT else (s, f)

    out = {}
    for name, ask in {"the model alone": said.score, "with rules for the families never shown": before, "as it ships": backed.score}.items():
        out[name] = {}
        for source in dict.fromkeys(r["source"] for r in rows):
            mine = [r for r in rows if r["source"] == source]
            answers = [ask(r["text"]) for r in mine]
            out[name][source] = report(mine, [s for s, _ in answers], [f for _, f in answers])
            for part, p in out[name][source].items():
                print(f"{name:42} {source:22} {part:10} precision {p['precision']:.3f}  recall {p['recall']:.3f}  f1 {p['f1']:.3f}  honest stopped {p['honestStopped']:.3f}, blocked {p['honestBlocked']:.3f}   {p['counts']}")
    return out


if __name__ == "__main__":
    release, on_test = json.loads(RELEASE.read_text(encoding="utf-8")), sys.argv[1:] == ["test"]
    judge = ModelJudge(fetch(release))
    out = test(judge) if on_test else choose(judge)
    about = {"command": f"uv run --project ml python ml/behind.py{' test' if on_test else ''}", "guard": release["version"]}
    (GUARD if on_test else OUT).write_text(json.dumps({**about, **out}, indent=1), encoding="utf-8")
