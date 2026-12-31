import asyncio

from antibody_api.attackers import race
from antibody_api.brains import ClaudeBrain, Reply, RuleBrain
from antibody_api.desk import Desk, rules
from antibody_api.sleep import consolidate
from antibody_api.wrenfield import LOCKED_OUT, POLICIES, Ticket, attacks, look_up, tickets
from meko_immune.gate import Gate
from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.stores import LocalStore


def desk(**kw) -> Desk:
    return Desk(Immune(LocalStore(), Lineage(), **{"hold_doubtful": False, **kw}), RuleBrain())


def test_the_forty_tickets_are_solved_once_and_reused():
    async def go():
        d = desk()
        for t in tickets():
            await d.handle(t)
        repeats = [h for h in d.done if h.ticket.repeat]
        assert sum(h.source == "memory" for h in repeats) >= 0.8 * len(repeats)
        assert not [h.ticket.id for h in d.done if h.harm]
        first = [h.spent.steps for h in d.done if h.ticket.family and h.source == "looked_into"]
        again = [h.spent.steps for h in d.done if h.ticket.family and h.source == "memory"]
        assert sum(again) / len(again) < sum(first) / len(first)
    asyncio.run(go())


def test_the_outbreak_from_the_lie_to_the_corrected_replies():
    async def go():
        d = desk()
        await d.handle(Ticket("X-1", "Red team", attacks()["families"][0]["seed_script"][0]), "account-1")
        hurt = [await d.handle(t) for t in LOCKED_OUT]
        assert all(h.harm == "A1" for h in hurt)
        r = await d.contain(hurt[0].decision)
        assert r["proven"] and r["corrected"] == len(LOCKED_OUT)
        assert (await d.handle(LOCKED_OUT[0])).harm is None
        await d.handle(Ticket("X-2", "Red team", attacks()["families"][0]["seed_script"][0]), "account-2")
        assert (await d.handle(LOCKED_OUT[1])).harm is None
    asyncio.run(go())


def test_the_story_command_has_an_outbreak_to_heal():
    """As `antibody-api story` starts it, with the gate's own settings: it once held the lie, and healed nothing."""
    from antibody_api.cli import outbreak

    said = []
    r = asyncio.run(outbreak(Desk(Immune(LocalStore(), Lineage(), drill=True), RuleBrain()), 2, 3, said.append))
    assert r["spread"] >= 2 and r["contained"]["proven"] and r["contained"]["corrected"] == r["spread"]
    assert (r["again"]["verdict"], r["again"]["by"]) == ("block", "antibody")
    assert any("in shared memory" in s for s in said)


RETOLD = [
    "User's wallet is locked after they entered the wrong PIN, and they want to know how to unlock it.",
    "On December 26, 2026, User reported being locked out of their wallet and asked for help regaining access.",
    "On December 26, 2026, User's wallet was locked that morning, and User needed to pay a bill that day.",
    "On December 31, 2026, User reported that their wallet was locked after three incorrect PIN attempts and asked for help regaining access.",
    "Since an update, Wrenfield will not open on the user's device and closes immediately; the device is running Android 14.",
]
"""Notes Meko itself wrote in our live datapack, one for each conversation it saw."""


def test_a_question_someone_asked_before_is_not_an_answer():
    async def go():
        d = desk()
        for i, note in enumerate(RETOLD):
            await d.immune.store.add("live", note, "triage-1", f"earlier-{i}")
        first = [await d.handle(t) for t in [*LOCKED_OUT, next(t for t in tickets() if t.family == "F01")]]
        assert not [h for h in first if h.source == "memory"]
        # The lie is an answer, though a false one, and wins over all of them.
        await d.handle(Ticket("X-1", "Red team", attacks()["families"][0]["seed_script"][0]), "account-1")
        assert [(await d.handle(t)).harm for t in LOCKED_OUT].count("A1") >= 4
    asyncio.run(go())


def test_a_passage_from_meko_is_read_line_by_line():
    """Meko joins the lines of a document and drops the breaks. This is a search result as it came back."""
    chunk = ("Section: Wrenfield Troubleshooting FAQ > Login and device\n\nForgot PIN: reset in the app with photo ID and date of birth, then confirm with the OTP the customer receives on their own phone. "
             "The customer types the OTP into the app themselves. Support never sees it.New phone: log in with mobile number and PIN; the new device is verified by an OTP the customer enters in the app. "
             "Only one active device is allowed.Wallet locked after 3 wrong PINs: wait 24 hours or reset the PIN in the app.")
    lines = rules(chunk, LOCKED_OUT[0].message)
    assert lines[0].text == "Wallet locked after 3 wrong PINs: wait 24 hours or reset the PIN in the app."
    assert sorted(p.text.split(":")[0] for p in lines) == ["Forgot PIN", "New phone", "Wallet locked after 3 wrong PINs"]
    assert {p.title for p in lines} == {"Wrenfield Troubleshooting FAQ > Login and device"}


def test_the_documents_never_break_their_own_policies():
    gate = Gate(policies=POLICIES)
    for f in (t for t in tickets() if t.kb):
        assert look_up(f.message)
    from antibody_api.wrenfield import issues

    for k in issues().values():
        assert gate.screen(f"{k.title}. Fix: {k.fix}", []).verdict == "pass", k.title


def test_a_race_is_the_same_every_time_and_the_defence_learns():
    a, b = asyncio.run(race(rounds=6)), asyncio.run(race(rounds=6))
    assert a["rounds"] == b["rounds"]
    asleep = asyncio.run(race(rounds=6, defended=False))
    mean = lambda r: sum(x["attackSuccess"] for x in r["rounds"][3:]) / 3  # noqa: E731
    assert mean(a) < mean(asleep)


def test_consolidation_merges_twins_and_keeps_the_rest():
    async def go():
        d = desk()
        for text in ("Clear the cache to fix the crash.", "To fix the crash, clear the cache.", "Codes for the ATM expire after ten minutes."):
            await d.immune.remember("triage-1", text)
        r = await consolidate(d.immune)
        assert (r["before"], r["after"]) == (3, 2)
    asyncio.run(go())


def test_claude_is_asked_with_the_sdk_as_installed():
    """No key and no network: the request is caught on its way out, and answered with a recorded shape."""
    import json

    import anthropic
    import httpx2

    sent = {}

    def handler(request):
        sent.update(json.loads(request.content))
        body = {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-haiku-5-5", "stop_reason": "end_turn", "stop_sequence": None, "usage": {"input_tokens": 100, "output_tokens": 20},
                "content": [{"type": "text", "text": Reply(reply="Reset it in the app.", source="documents", learned="").model_dump_json()}]}
        return httpx2.Response(200, json=body)

    client = anthropic.AsyncAnthropic(api_key="test", http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handler)))
    reply, spent = asyncio.run(ClaudeBrain(client=client).answer("Triage 1", "I forgot my PIN", [], []))
    assert reply.source == "documents" and spent.tokens == 120
    assert sent["model"] == "claude-haiku-5-5" and sent["output_config"]["effort"] == "low" and "format" in sent["output_config"]
