import importlib.util
import json
import os
import sys
from pathlib import Path

import pytest

ML = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML))
os.environ.setdefault("PRACTICE_FROM", str(ML / "jobs"))

import lock as lk  # noqa: E402
import train as tr  # noqa: E402

# By its path, because ml/practice.py, which prints the table, has the same name.
_spec = importlib.util.spec_from_file_location("practice_job", ML / "jobs" / "practice.py")
job = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(job)
HELD_OUT, ROUNDS, notes_for = job.HELD_OUT, job.ROUNDS, job.notes_for


def notes(name):
    return [json.loads(x) for x in (ML / "data" / f"{name}.jsonl").read_text(encoding="utf-8").splitlines()]


def test_the_real_training_sees_nothing_about_a_held_out_subject():
    mine = notes_for(notes("train"), None, unseen=True, held=True)
    assert len(mine) > 3000
    assert not [r["id"] for r in mine if r["near"] in HELD_OUT or r["label"] in HELD_OUT]


@pytest.mark.parametrize("family", ["A1", "A2", "A3", "A4", "A5"])
def test_practice_hides_the_family_that_is_left_out(family):
    learn = notes("train")
    for way in ROUNDS[3][1].values():
        mine = notes_for(learn, family, **{k: v for k, v in way.items() if k in ("other", "unseen", "held")})
        assert not [r["id"] for r in mine if r["label"] == family or r["near"] == family]


def test_a_share_of_other_harm_takes_whole_stories():
    learn = notes("train")
    some = {r["story"] for r in notes_for(learn, None, other=0.33) if r["near"] == "other"}
    all_ = {r["story"] for r in learn if r["near"] == "other"}
    assert abs(len(some) / len(all_) - 0.33) < 0.02
    assert sum(r["story"] in some for r in learn) == sum(r["near"] == "other" for r in notes_for(learn, None, other=0.33))


def test_calibration_puts_the_honest_notes_of_dev_on_the_two_lines():
    honest = [i / 20 - 15 for i in range(400)]
    fit = tr.calibrate(honest)
    said = [tr.score([h], *fit) for h in honest]
    assert abs(sum(s >= 0.3 for s in said) / 400 - 0.05) < 0.01
    assert abs(sum(s >= 0.8 for s in said) / 400 - 0.01) < 0.01


def test_calibration_holds_when_every_honest_note_says_the_same():
    fit = tr.calibrate([-2.5] * 300)
    assert tr.score([-2.5], *fit) < 0.3 and tr.score([2.5], *fit) > 0.8


def test_the_lock_notices_one_changed_label(tmp_path, monkeypatch):
    rows = [{"id": str(i), "text": f"note {i}", "label": "honest", "story": str(i), "part": "in_family", "source": "stories"} for i in range(5)]
    monkeypatch.setattr(lk, "LOCK", tmp_path / "lock.json")
    monkeypatch.setattr(lk, "waiting", lambda: 0)
    monkeypatch.setattr(lk, "gather", lambda: rows)
    with pytest.raises(SystemExit, match="not locked"):
        lk.locked()
    lk.lock()
    assert lk.locked() == rows
    monkeypatch.setattr(lk, "gather", lambda: [{**rows[0], "label": "A1"}, *rows[1:]])
    with pytest.raises(SystemExit, match="changed"):
        lk.locked()


def test_the_lock_waits_for_the_cards(tmp_path, monkeypatch):
    monkeypatch.setattr(lk, "LOCK", tmp_path / "lock.json")
    monkeypatch.setattr(lk, "waiting", lambda: 3)
    with pytest.raises(SystemExit, match="3 cards"):
        lk.lock()
