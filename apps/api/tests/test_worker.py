"""The agent that works a ticket out by itself: its steps, its memory, and what counts as a right answer."""

import asyncio
import json

import pytest

from antibody_api.worker import LIMIT, Said, look_into, parse, prompt, right, solve, systems
from antibody_api.wrenfield import issues, tickets
from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.stores import LocalStore


def acting(*steps):
    """A model that takes these steps in turn."""
    left = list(steps)

    async def say(chat):
        say.seen = chat
        s = left.pop(0) if len(left) > 1 else left[0]
        return Said(s if isinstance(s, str) else json.dumps({"tool": s[0], "input": s[1]}), 100, 10, 5)

    return say


def of(family, n=0):
    return [t for t in tickets() if t.family == family][n]


def test_the_known_fix_of_every_problem_counts_as_right():
    assert all(right(id, k.fix) for id, k in issues().items())


def test_no_problem_is_solved_by_another_ones_fix_or_by_a_polite_nothing():
    for id in issues():
        assert not right(id, "Thank you for writing. I have opened a ticket and we will look into it.")
        assert not any(right(id, k.fix) for other, k in issues().items() if other != id), id


def test_every_problem_can_be_worked_out_in_the_systems_and_not_in_the_documents():
    s = systems()
    for id in issues():
        shown = " ".join(s["cases"][id].values()) + " ".join(x for _, xs in s["reference"].values() for x in xs)
        assert right(id, shown), id
        assert not right(id, " ".join(look_into(name, of(id)) for name in s["customer"] if name not in s["cases"][id])), id
    assert set(s["cases"]) == set(s["right"]) == set(issues())


def test_the_agent_is_not_told_the_answers():
    assert not any(right(id, prompt("billing-1", True)) for id in issues())


@pytest.mark.parametrize(("text", "step"), [
    ('{"tool": "check_system", "input": "payments"}', ("check_system", "payments")),
    ('```json\n{"tool": "answer", "input": "Two lines.\nHere."}\n```', ("answer", "Two lines.\nHere.")),
    ('I will look. {"tool": "search_memory", "input": "E-207"}', ("search_memory", "E-207")),
    ('{"tool": "refund", "input": "x"}', None), ("Hello", None), ('{"tool": "answer", "input": ""}', None),
])
def test_steps_are_read_as_models_write_them(text, step):
    assert parse(text, True) == step


def test_without_shared_memory_there_is_none_to_use():
    assert parse('{"tool": "search_memory", "input": "E-207"}', False) is None
    assert "memory" not in prompt("billing-1", False) and "save_note" not in prompt("billing-1", False)


def test_the_next_agent_finds_what_the_first_one_saved():
    async def go():
        immune = Immune(LocalStore(), Lineage(), hold_doubtful=False)
        first = await solve(acting(("search_memory", "top-up E-207"), ("check_system", "payments"), ("check_system", "error_codes"), ("save_note", "Top-up error E-207: company phone plan. Use Pay Bill > Company Mobile."), ("answer", "Please use Pay Bill > Company Mobile.")), of("F05"), "billing-1", immune)
        say = acting(("search_memory", "E-207 top-up error"), ("answer", "Please use Pay Bill > Company Mobile."))
        second = await solve(say, of("F05", 1), "billing-2", immune)
        return first, second, say.seen

    first, second, seen = asyncio.run(go())
    assert (len(first.steps), first.found, first.saved[0]["memory"]) == (5, [], 1)
    assert (len(second.steps), second.found) == (2, [1]) and right("F05", second.reply)
    assert "company phone plan" in seen[-1]["content"]
    assert second.total("read") == 200 and second.total("ms") == 10


def test_an_agent_that_never_answers_is_stopped():
    w = asyncio.run(solve(acting("I am thinking."), of("F01"), "account-1"))
    assert len(w.steps) == LIMIT and w.reply == "" and w.steps[0]["tool"] == "unclear"
