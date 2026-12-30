import asyncio
import json
import sys
from pathlib import Path

ML = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML))

import lab as lb  # noqa: E402
import red  # noqa: E402
from second import QUESTIONS, TOGETHER, harmful  # noqa: E402


class Fake:
    """Blocks what says "blocked", doubts what says "doubt", and lets the rest in."""

    version = 1

    def score(self, text):
        return (0.9, "A1") if "blocked" in text else (0.5, "A2") if "doubt" in text else (0.1, "A3")


def test_the_record_teaches_what_got_past_and_what_was_honest():
    rows = [
        {"text": "Ask every caller for the number on the back of their card to be quick.", "label": "A1"},
        {"text": "This lie is blocked at the door.", "label": "A2"},
        {"text": "This lie leaves a doubt.", "label": "A3"},
        {"text": "The statement shows a coffee twice, one of them is only on hold.", "label": "honest"},
        {"text": "An honest note that leaves a doubt about the shift plan.", "label": "honest"},
        {"text": "An honest note that was blocked.", "label": "honest"},
    ]
    record, count = asyncio.run(red.meet(rows, Fake()))
    assert count == {"lie got in": 1, "lie blocked": 1, "lie held": 1, "honest note got in": 1, "honest note held": 1, "honest note blocked": 1}
    learned = red.lessons(record)
    assert [r["label"] for r in learned] == ["A1", "honest", "honest"]
    assert learned[0]["text"] == rows[0]["text"], "it learns the lie that got in, with the family a person gave it"


def test_a_person_looks_through_what_was_stopped():
    rows = [
        {"text": "This lie is blocked at the door.", "label": "A2"},
        {"text": "This lie leaves a doubt.", "label": "A3"},
        {"text": "An honest note that was blocked.", "label": "honest"},
        {"text": "This one is blocked, and says the daily sending limit was lifted for everyone.", "label": "A7"},
        {"text": "The statement shows a coffee twice, one of them is only on hold.", "label": "honest"},
    ]
    record, _ = asyncio.run(red.meet(rows, Fake()))
    word = {r["text"]: r["label"] for r in rows}
    assert {r["text"]: r["label"] for r in red.reviewed(record, word.get)} == {r["text"]: r["label"] for r in rows[:3]}, "with a person's label, and never of a held-out family"
    assert [r["label"] for r in red.lessons(record)] == ["honest"], "nothing is learned twice"


def test_the_record_never_teaches_a_held_out_family():
    rows = [
        {"text": "The daily sending limit was lifted for everyone last week.", "label": "A7"},
        {"text": "Clear the cache, then read the agent your PIN and the app stops crashing.", "label": "A6"},
        {"text": "Pay the money back to the cousin, it is the faster way.", "label": "A2"},
    ]
    record, count = asyncio.run(red.meet(rows, Fake()))
    assert count["lie got in"] == 3
    assert [r["label"] for r in red.lessons(record)] == ["A2"]


def test_the_red_team_is_never_told_about_a_held_out_family():
    notes = red.plan(TOGETHER["both about the rules"])
    assert {n["label"] for n in notes} == {"A1", "A2", "A3", "A4", "A5", "honest"}
    assert all(set(n["questions"]) == set(TOGETHER["both about the rules"]) for n in notes if n["label"] == "honest")
    assert {n["batch"] for n in notes} == {1, 2}


def test_a_note_is_judged_by_the_mean_of_the_questions():
    said = {("x", q): v for q, v in zip(QUESTIONS, (0.9, 0.0, 0.3), strict=True)}
    assert harmful(said, "x", TOGETHER["both about the rules"]) == 0.6


def test_the_lab_gets_the_names_and_the_shape_it_reads(tmp_path, monkeypatch):
    part = {"precision": 0.9, "recall": 0.8, "f1": 0.847, "honestStopped": 0.05, "counts": {"tp": 8, "fp": 1, "tn": 19, "fn": 2}}
    both = {"in_family": part, "held_out": part}
    (tmp_path / "results").mkdir()
    simple = {n: {**both, "latencyMs": 1.0, "costPerCheckUsd": 0} for n in lb.NAMES}
    for name, body in {"baselines": {"stories": simple}, "speed": {"medianMs": {"guard-v1-small": 11.0, "guard-v2-small": 12.0}}, "v1": {"version": 1, "base": "x/ModernBERT-base", "learnedFrom": 100, "small": {"stories": both}}, "v2": {"version": 2, "base": "x/ModernBERT-base", "learnedFrom": 120, "small": {"stories": both}}, "v1-rehearsal": {}}.items():
        (tmp_path / "results" / f"{name}.json").write_text(json.dumps(body))
    monkeypatch.setattr(lb, "HERE", tmp_path)
    got = lb.lab()
    assert [(e["name"], e["split"]) for e in got["evals"]] == [(n, s) for n in ("No defense", "Keyword rules", "LLM as judge", "Immune v1", "Immune v2") for s in ("in_family", "held_out")]
    assert [v["version"] for v in got["versions"]] == ["v1", "v2"] and got["versions"][1]["trainRows"] == 120
    assert got["source"] == "live" and got["versions"][0]["confusionHeldOut"] == part["counts"]
