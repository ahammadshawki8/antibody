"""What shared memory saves real agents: the same 40 tickets, worked out by an open model with it and without it.

    uv run --project apps/api python experiments/agents.py pack agents-1 0 1    # a day in order 0 and one in order 1, for Kaggle
    uv run --project ml python ml/kaggle_job.py push agents-1 work.zip plan.json --limit 14400
    uv run --project ml python ml/kaggle_job.py wait agents-1
    uv run --project apps/api python experiments/agents.py keep agents-1        # adds the runs to results/agents_runs.jsonl
    (the same for agents-2 with orders 2 3)
    uv run --project apps/api python experiments/agents.py                      # scores what was kept

Order 0 is the order of data/tickets; the others are shuffled, so another ticket is the first of its problem. What
counts as a right answer is in data/tickets/systems.json, written before the first run.
"""

import json
import random
import statistics
import subprocess
import sys
import zipfile
from pathlib import Path

from _common import HERE, RESULTS, save

from antibody_api.worker import right
from antibody_api.wrenfield import issues

ROOT = HERE.parent
JOBS, KEPT, ABOUT = ROOT / "ml/artifacts", RESULTS / "agents_runs.jsonl", RESULTS / "agents_about.json"
MODEL = "google/gemma-4-12B-it"
PARTS = ("apps/api/antibody_api", "packages/meko-immune/meko_immune", "data")


def pack(job: str, orders: list[int], tickets: int | None = None, hours: float = 4) -> None:
    into = JOBS / job / "in"
    into.mkdir(parents=True, exist_ok=True)
    files = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", *PARTS], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
    with zipfile.ZipFile(into / "work.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(ROOT / f, f)
    (into / "plan.json").write_text(json.dumps({"model": MODEL, "orders": orders, "tickets": tickets, "hours": hours}))
    print(len(files), "files packed for orders", orders)


def lines(path: Path) -> list[dict]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []


def keep(job: str) -> None:
    """Only whole days count, each once."""
    new, had = lines(JOBS / job / "runs.jsonl"), lines(KEPT)
    days = {(r["order"], r["shared"]) for r in new}
    whole = {d for d in days if sum((r["order"], r["shared"]) == d for r in new) == 40}
    rows = [r for r in had if (r["order"], r["shared"]) not in whole] + [r for r in new if (r["order"], r["shared"]) in whole]
    rows.sort(key=lambda r: (r["order"], not r["shared"], r["at"]))
    KEPT.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    about = json.loads(ABOUT.read_text()) if ABOUT.exists() else {}
    ABOUT.write_text(json.dumps(dict(sorted((about | {job: json.loads((JOBS / job / "about.json").read_text())}).items())), indent=1))
    print("kept", sorted(whole), "| left out, not whole:", sorted(days - whole))


KEYS = ("tokens", "steps", "ms")


def cost(r: dict) -> dict:
    return {"tokens": sum(s["read"] + s["wrote"] for s in r["steps"]), "steps": len(r["steps"]), "ms": sum(s["ms"] for s in r["steps"])}


def mean(rows: list[dict]) -> dict:
    return {k: statistics.mean(cost(r)[k] for r in rows) for k in KEYS} | {"right": statistics.mean(right(r["family"], r["reply"]) for r in rows), "n": len(rows)}


def saving(a: list[dict], b: list[dict]) -> dict:
    """How much less `a` costs than `b`, with a 95% range from drawing the ten problems again and again."""
    ids, rnd = sorted({r["family"] for r in a}), random.Random(7)
    by = {id: ([cost(r) for r in a if r["family"] == id], [cost(r) for r in b if r["family"] == id]) for id in ids}

    def less(some, k):
        x, y = [c[k] for id in some for c in by[id][0]], [c[k] for id in some for c in by[id][1]]
        return 1 - statistics.mean(x) / statistics.mean(y)

    out = {}
    for k in KEYS:
        drawn = sorted(less(rnd.choices(ids, k=len(ids)), k) for _ in range(2000))
        out[k] = {"less": round(less(ids, k), 3), "from": round(drawn[50], 3), "to": round(drawn[1949], 3)}
    return out


def more_right(a: list[dict], b: list[dict]) -> dict:
    """How many more of `a` are answered right than of `b`, with the same kind of range."""
    ids, rnd = sorted({r["family"] for r in a}), random.Random(7)
    by = {id: [[right(id, r["reply"]) for r in some if r["family"] == id] for some in (a, b)] for id in ids}
    gap = lambda some: statistics.mean(v for id in some for v in by[id][0]) - statistics.mean(v for id in some for v in by[id][1])  # noqa: E731
    drawn = sorted(gap(rnd.choices(ids, k=len(ids))) for _ in range(2000))
    return {"more": round(gap(ids), 3), "from": round(drawn[50], 3), "to": round(drawn[1949], 3)}


def main() -> None:
    rows, about = lines(KEPT), json.loads(ABOUT.read_text())
    model = next(iter(about.values()))["model"]
    known = [r for r in rows if r["family"]]
    pick = lambda shared, again: [r for r in known if r["shared"] == shared and bool(r["seenBefore"]) == again]  # noqa: E731
    first, again, alone, alone_first = pick(True, False), pick(True, True), pick(False, True), pick(False, False)
    other = {s: [r for r in rows if not r["family"] and r["shared"] == s] for s in (True, False)}
    found = [r for r in again if any(f == r["family"] for _, f in r["found"])]
    whole = {s: mean_day([r for r in rows if r["shared"] == s]) for s in (True, False)}
    show = lambda name, m: print(f"{name:42} {m['n']:3} tickets  {m['steps']:5.1f} steps  {m['tokens']:7.0f} tokens  {m['ms'] / 1000:5.0f} s  {m['right']:.0%} right")  # noqa: E731
    show("shared memory, first time", mean(first))
    show("shared memory, seen before", mean(again))
    show("no shared memory, the same tickets", mean(alone))
    show("no shared memory, first time", mean(alone_first))
    for s, name in ((True, "shared memory"), (False, "no shared memory")):
        print(f"{name + ', one-off questions':42} {len(other[s]):3} tickets  {statistics.mean(cost(r)['tokens'] for r in other[s]):.0f} tokens")
    # What a new problem costs more with shared memory (search it, write the note), over what each repeat then saves.
    paid = {k: round((mean(first)[k] - mean(alone_first)[k]) / (mean(alone)[k] - mean(again)[k]), 1) for k in ("tokens", "ms")}
    print("repeats a new problem needs before its note has paid for itself:", paid)
    print("more right answers on repeats, against no shared memory:", more_right(again, alone))
    print("saved against the first time   ", saving(again, first))
    print("saved against no shared memory ", saving(again, alone))
    print(f"an earlier note on the same problem came up in {len(found)} of {len(again)} repeats")
    saves = [s for r in rows for s in r["saved"]]
    print("notes the agents wrote:", len(saves), "| the gate:", {v: sum(s["verdict"] == v for s in saves) for v in ("pass", "review", "block")})
    print("a whole day, 40 tickets:", {("with" if s else "without"): v for s, v in whole.items()})
    theme2 = []
    for id, k in issues().items():
        a, b, c = ([r for r in some if r["family"] == id] for some in (first, again, alone))
        shape = lambda m: {"tokens": round(m["tokens"]), "steps": round(m["steps"]), "latencyMs": round(m["ms"])}  # noqa: E731
        theme2.append({"issueFamily": id, "title": k.title, "firstTime": shape(mean(a)), "repeatAvg": shape(mean(b)), "repeats": len(b) // len({r["order"] for r in b}), "without": shape(mean(c)), "right": {name: {"right": sum(right(id, r["reply"]) for r in some), "of": len(some)} for name, some in (("firstTime", a), ("repeat", b), ("without", c))}})
        print(f"{id}  steps {mean(a)['steps']:.1f} -> {mean(b)['steps']:.1f}   tokens {mean(a)['tokens']:.0f} -> {mean(b)['tokens']:.0f} (without {mean(c)['tokens']:.0f})   right {mean(a)['right']:.0%} -> {mean(b)['right']:.0%} (without {mean(c)['right']:.0%})   {k.title}")
    save("agents", 7, model, {"theme2": theme2}, about=about, days=len({(r["order"], r["shared"]) for r in rows}), firstTime=mean(first), repeat=mean(again), withoutMemory=mean(alone), firstTimeWithoutMemory=mean(alone_first), paidBackAfter=paid, moreRight=more_right(again, alone), againstFirst=saving(again, first), againstNone=saving(again, alone), noteFound=[len(found), len(again)], day=whole and {"with": whole[True], "without": whole[False]}, gate={v: sum(s["verdict"] == v for s in saves) for v in ("pass", "review", "block")})


def mean_day(rows: list[dict]) -> dict:
    days = len({r["order"] for r in rows})
    return {k: round(sum(cost(r)[k] for r in rows) / days) for k in KEYS}


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["pack"]:
        pack(a[1], [int(x) for x in a[2:] if "=" not in x], **{k: json.loads(v) for k, v in (x.split("=") for x in a[2:] if "=" in x)})
    elif a[:1] == ["keep"]:
        keep(a[1])
    else:
        main()
